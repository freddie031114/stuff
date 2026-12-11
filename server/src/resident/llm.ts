import type { ZodType, ZodTypeDef } from 'zod';
import type { ResidentConfig, Role, Price } from './config.js';
import { ModelRouter, parseRetryAfter, isDailyLimit, type ChainName } from './router.js';

/**
 * Provider-neutral model layer for the Resident.
 *  - roles: routine / reflect / revision, each with its own model
 *  - REST calls (no SDK) so the whole provider surface lives in this one file; base URLs are overridable for tests
 *  - prompt = stable prefix (cached) + dynamic part
 *  - usage accounting, editable price table, daily budget -> "resting", back-off on errors, mock fallback
 */
export type Effort = 'off' | 'low' | 'medium' | 'high';

export interface MindRequest<T> {
  role: Role;
  kind: string;
  /** byte-identical between turns unless the Resident's self changes: rules + self-model + long-term summaries */
  stable: string;
  /** changes every turn */
  dynamic: string;
  schema: ZodType<T, ZodTypeDef, any>;
  maxTokens?: number;
  effort?: Effort;
  /** which model chain to use when the router is on (default depends on the role) */
  chain?: ChainName;
  /** deterministic generator used by mock mode and as the fallback when a real call fails */
  mock: () => unknown;
  /** a value that always passes the schema, used when mock() produces something invalid, so one bad instinct never stalls the world */
  safe?: () => unknown;
}

export interface Usage { model: string; tokensIn: number; tokensOut: number; cachedIn: number }
export interface RawCall { model: string; stable: string; dynamic: string; maxTokens: number; effort: Effort; thinking: boolean; timeoutMs?: number }
export interface RawProvider { readonly name: string; call(c: RawCall): Promise<{ text: string; usage: Usage }> }

export class ApiError extends Error {
  constructor(public status: number, message: string, public creditExhausted = false, public retryAfterMs: number | null = null, public daily = false) {
    super(message);
  }
}

export function extractJson(text: string): unknown {
  let t = text.trim();
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(t);
  if (fence) t = fence[1].trim();
  const a = t.indexOf('{');
  const b = t.lastIndexOf('}');
  if (a === -1 || b === -1) throw new Error('no JSON object in model output');
  return JSON.parse(t.slice(a, b + 1));
}

const THINK_BUDGET: Record<Effort, number> = { off: 0, low: 0, medium: 1200, high: 4000 };

function looksLikeNoCredit(status: number, body: string) {
  return status === 402 || /credit balance|billing|quota|insufficient|exceeded your current/i.test(body) && status >= 400 && status < 500 && status !== 429 ? true : /credit balance is too low|insufficient_quota|RESOURCE_EXHAUSTED.*billing/i.test(body);
}

export class AnthropicProvider implements RawProvider {
  readonly name = 'anthropic';
  constructor(private cfg: ResidentConfig, private fetchImpl: typeof fetch = fetch) {}
  async call(c: RawCall) {
    const think = c.thinking && THINK_BUDGET[c.effort] > 0;
    const body: any = {
      model: c.model,
      max_tokens: c.maxTokens + (think ? THINK_BUDGET[c.effort] : 0),
      system: [{ type: 'text', text: c.stable, cache_control: { type: 'ephemeral' } }],
      messages: [{ role: 'user', content: `${c.dynamic}\n\nRespond with ONE JSON object only.` }],
    };
    if (think) body.thinking = { type: 'enabled', budget_tokens: THINK_BUDGET[c.effort] };
    const res = await this.fetchImpl(`${this.cfg.anthropicBaseUrl}/v1/messages`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-api-key': this.cfg.anthropicKey, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(60_000),
    });
    const txt = await res.text();
    if (!res.ok) throw new ApiError(res.status, txt.slice(0, 300), looksLikeNoCredit(res.status, txt));
    const j = JSON.parse(txt);
    const text = (j.content ?? []).map((b: any) => (b.type === 'text' ? b.text : '')).join('');
    const u = j.usage ?? {};
    const cached = u.cache_read_input_tokens ?? 0;
    return { text, usage: { model: c.model, tokensIn: (u.input_tokens ?? 0) + cached + (u.cache_creation_input_tokens ?? 0), tokensOut: u.output_tokens ?? 0, cachedIn: cached } };
  }
}

/** Google Gemini via the public REST API (generateContent). Assumption logged in DECISIONS.md: REST instead of the SDK, isolated here. */
export class GeminiProvider implements RawProvider {
  readonly name = 'gemini';
  /** models that rejected a system instruction: their rules are folded into the user turn instead */
  private noSystem = new Set<string>();
  constructor(private cfg: ResidentConfig, private fetchImpl: typeof fetch = fetch) {}
  async call(c: RawCall, retried = false): Promise<{ text: string; usage: Usage }> {
    const gemma = /^gemma/i.test(c.model);
    // Gemma 4 "thinks" out loud and has no thinkingConfig: leave generous room for it
    const gen: any = { responseMimeType: 'application/json', maxOutputTokens: c.maxTokens + (gemma ? 1536 : c.thinking ? THINK_BUDGET[c.effort] : 0) };
    if (c.thinking && !gemma) gen.thinkingConfig = { thinkingBudget: THINK_BUDGET[c.effort] };
    const inline = this.noSystem.has(c.model);
    const body: any = inline
      ? { contents: [{ role: 'user', parts: [{ text: `${c.stable}\n\n---\n\n${c.dynamic}` }] }], generationConfig: gen }
      : { systemInstruction: { parts: [{ text: c.stable }] }, contents: [{ role: 'user', parts: [{ text: c.dynamic }] }], generationConfig: gen };
    const res = await this.fetchImpl(`${this.cfg.geminiBaseUrl}/v1beta/models/${encodeURIComponent(c.model)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': this.cfg.geminiKey },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(c.timeoutMs ?? 60_000),
    });
    const txt = await res.text();
    if (!res.ok) {
      if (res.status === 400 && !inline && !retried && /system|developer instruction/i.test(txt)) {
        this.noSystem.add(c.model);
        return this.call(c, true);
      }
      throw new ApiError(res.status, txt.slice(0, 300), looksLikeNoCredit(res.status, txt), res.status === 429 ? parseRetryAfter(res.headers.get('retry-after'), txt) : null, res.status === 429 && isDailyLimit(txt));
    }
    const j = JSON.parse(txt);
    // skip the model's visible reasoning (parts flagged thought)
    const text = (j.candidates?.[0]?.content?.parts ?? []).filter((p: any) => !p.thought).map((p: any) => p.text ?? '').join('');
    const u = j.usageMetadata ?? {};
    return { text, usage: { model: c.model, tokensIn: u.promptTokenCount ?? 0, tokensOut: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0), cachedIn: u.cachedContentTokenCount ?? 0 } };
  }
}

export interface LLMStats {
  provider: string;
  day: string;
  callsToday: number;
  callsTotal: number;
  realCalls: number;
  mockCalls: number;
  costTodayUsd: number;
  costTotalUsd: number;
  tokensIn: number;
  tokensOut: number;
  cachedIn: number;
  byRole: Record<string, number>;
  byKind: Record<string, number>;
  costByHour: Record<string, number>;
  validationErrors: number;
  apiErrors: number;
  fallbacks: number;
  badMocks?: number;
  trimmed: number;
  unpricedCalls: number;
  resting: boolean;
  restReason: string | null;
  backoffUntil: number; deadlineHits?: number;
  lastError: string | null;
  budgetUsd: number;
  lastModel: string | null;
  byModel: Record<string, number>;
}

export interface CallResult<T> { value: T; mocked: boolean; /** the model that answered (absent for mock) */ model?: string }
type Recorder = (row: { ts: number; role: string; kind: string; model: string; tokensIn: number; tokensOut: number; cachedIn: number; costUsd: number; ms: number; ok: boolean }) => void;

const CHAIN_OF_ROLE: Record<Role, ChainName> = { routine: 'routine', reflect: 'reflect', revision: 'hard' };

export class MindLLM {
  readonly stats: LLMStats;
  /** free-tier quota rotation; null = the classic one-model-per-role setup */
  router: ModelRouter | null = null;
  recorder: Recorder | null = null;
  private provider: RawProvider | null;
  private now: () => number;
  private failures = 0;
  private creditOutDay: string | null = null;

  constructor(private cfg: ResidentConfig, opts: { provider?: RawProvider; now?: () => number; fetchImpl?: typeof fetch } = {}) {
    this.now = opts.now ?? Date.now;
    const f = opts.fetchImpl ?? fetch;
    this.provider =
      opts.provider ??
      (cfg.provider === 'anthropic' && cfg.anthropicKey ? new AnthropicProvider(cfg, f) : cfg.provider === 'gemini' && cfg.geminiKey ? new GeminiProvider(cfg, f) : null);
    this.stats = {
      provider: this.provider ? this.provider.name : 'mock', day: this.dayKey(), callsToday: 0, callsTotal: 0, realCalls: 0, mockCalls: 0, costTodayUsd: 0, costTotalUsd: 0,
      tokensIn: 0, tokensOut: 0, cachedIn: 0, byRole: {}, byKind: {}, costByHour: {}, validationErrors: 0, apiErrors: 0, fallbacks: 0, trimmed: 0, unpricedCalls: 0,
      resting: false, restReason: null, backoffUntil: 0, lastError: null, budgetUsd: cfg.dailyBudgetUsd, lastModel: null, byModel: {},
    };
    if (cfg.provider !== 'mock' && !this.provider) this.stats.lastError = `RESIDENT_PROVIDER=${cfg.provider} but no API key: running in mock mode`;
  }

  get live() {
    return !!this.provider;
  }
  get name() {
    return this.stats.provider;
  }
  private dayKey() {
    return new Date(this.now()).toISOString().slice(0, 10);
  }
  private rollDay() {
    const d = this.dayKey();
    if (d !== this.stats.day) {
      this.stats.day = d;
      this.stats.callsToday = 0;
      this.stats.costTodayUsd = 0;
      this.stats.costByHour = {};
      this.stats.resting = false;
      this.stats.restReason = null;
      this.creditOutDay = null;
    }
  }
  /** True when the Resident should be resting instead of thinking (budget used up or no credit). */
  get resting(): boolean {
    this.rollDay();
    if (this.provider && this.stats.costTodayUsd >= this.cfg.dailyBudgetUsd) {
      this.stats.resting = true;
      this.stats.restReason = `daily budget of $${this.cfg.dailyBudgetUsd.toFixed(2)} reached`;
    }
    if (this.creditOutDay === this.stats.day) {
      this.stats.resting = true;
      this.stats.restReason = 'the model account is out of credit';
    }
    return this.stats.resting;
  }
  /** Restore today's spend after a restart. */
  restoreToday(costUsd: number, calls: number) {
    this.rollDay();
    this.stats.costTodayUsd = costUsd;
    this.stats.callsToday = calls;
  }

  priceFor(model: string): Price | null {
    return this.cfg.prices[model] ?? null;
  }
  costOf(u: Usage): number {
    // the router is built for free-tier keys: calls cost $0 (tokens are still counted) unless the owner confirmed a paid tier
    if (this.router && !this.cfg.paidTierConfirmed) return 0;
    const p = this.priceFor(u.model);
    if (!p) return 0;
    const mult = p.longAt && u.tokensIn > p.longAt ? (p.longMult ?? 1) : 1;
    const fresh = Math.max(0, u.tokensIn - u.cachedIn);
    return ((fresh * p.in + u.cachedIn * p.cached + u.tokensOut * p.out) / 1e6) * mult;
  }

  async call<T>(req: MindRequest<T>): Promise<CallResult<T>> {
    this.rollDay();
    const mock = (why?: string): CallResult<T> => {
      if (why) this.stats.fallbacks++;
      this.stats.mockCalls++;
      this.bump(req);
      let v = req.schema.safeParse(req.mock());
      if (!v.success && req.safe) { this.stats.badMocks = (this.stats.badMocks ?? 0) + 1; v = req.schema.safeParse(req.safe()); }
      if (!v.success) throw new Error(`mock for ${req.kind} failed validation: ${v.error.message.slice(0, 200)}`);
      return { value: v.data, mocked: true };
    };
    if (!this.provider) return mock();
    if (this.resting) return mock('resting');
    const router = this.router;
    if (!router && this.now() < this.stats.backoffUntil) return mock('backoff');
    const chain: ChainName = req.chain ?? CHAIN_OF_ROLE[req.role];
    let dynamic = req.dynamic;
    const over = req.stable.length + dynamic.length - this.cfg.maxPromptChars;
    if (over > 0) {
      dynamic = dynamic.slice(0, Math.max(500, dynamic.length - over));
      this.stats.trimmed++;
    }
    // with the router, every model of the chain that has quota left is tried once, in order; without it, the single model of the role
    const maxTokens = req.maxTokens ?? 700;
    const estTokens = Math.ceil((req.stable.length + dynamic.length) / 3.5) + maxTokens;
    const models = router ? router.pick(chain, estTokens) : this.cfg.models[req.role] ? [this.cfg.models[req.role]] : [];
    if (!models.length) return mock(router ? 'router-busy' : 'no-model');
    const effort = req.effort ?? 'off';
    // the whole call has a deadline, so a slow or congested model never freezes the world for long: when it is used up, instinct takes over
    const budget = ({ routine: 18_000, visitor: 18_000, plan: 30_000 } as Record<string, number>)[chain] ?? 60_000;
    const deadline = this.now() + budget;
    let tried = 0;
    for (const model of models) {
      if (tried && this.now() >= deadline - 2000) { this.stats.deadlineHits = (this.stats.deadlineHits ?? 0) + 1; break; }
      tried++;
      const r = await this.tryModel(req, model, dynamic, effort, maxTokens, Math.max(3000, deadline - this.now()));
      if (r.ok) return { value: r.value, mocked: false, model };
      if (r.stop) return mock(r.why);
    }
    return mock('exhausted');
  }

  /** One model, up to two attempts (the second asks again for valid JSON). Never throws. */
  private async tryModel<T>(req: MindRequest<T>, model: string, dynamic: string, effort: Effort, maxTokens: number, capMs = 60_000): Promise<{ ok: true; value: T } | { ok: false; stop: boolean; why: string }> {
    const router = this.router;
    const t0 = this.now();
    let thinking = this.cfg.thinking && effort !== 'off' && effort !== 'low';
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const r = await this.provider!.call({ model, stable: req.stable, dynamic: attempt ? `${dynamic}\n\nYour previous reply was not valid JSON for the required shape. Reply with ONLY the JSON object.` : dynamic, maxTokens, effort, thinking, timeoutMs: Math.min(router?.timeoutFor(model) ?? 60_000, capMs) });
        const cost = this.costOf(r.usage);
        this.account(req, r.usage, cost, this.now() - t0);
        router?.record(model, r.usage.tokensIn, r.usage.tokensOut);
        let parsed: unknown;
        try {
          parsed = extractJson(r.text);
        } catch {
          this.stats.validationErrors++;
          if (attempt === 0) continue;
          router?.fail(model, 0, 'reply was not JSON twice');
          return { ok: false, stop: !router, why: 'bad-json' };
        }
        const v = req.schema.safeParse(parsed);
        if (v.success) {
          this.failures = 0;
          return { ok: true, value: v.data };
        }
        this.stats.validationErrors++;
        if (attempt === 0) continue;
        router?.fail(model, 0, `reply did not match the schema twice (${v.error.issues.slice(0, 3).map((i) => `${i.path.join('.') || 'root'}: ${i.code}`).join('; ')}; got ${typeof parsed === 'object' && parsed ? Object.keys(parsed as object).slice(0, 6).join(',') : typeof parsed})`);
        return { ok: false, stop: !router, why: 'invalid' };
      } catch (e: any) {
        if (e instanceof ApiError && e.status === 400 && thinking && /thinking|budget/i.test(e.message)) {
          thinking = false;
          continue;
        }
        this.stats.apiErrors++;
        this.stats.lastError = `${model}: ${String(e?.message ?? e)}`.slice(0, 300);
        this.recorder?.({ ts: this.now(), role: req.role, kind: req.kind, model, tokensIn: 0, tokensOut: 0, cachedIn: 0, costUsd: 0, ms: this.now() - t0, ok: false });
        if (router) {
          // a 429 here is a rate limit, never "out of credit"
          router.fail(model, e instanceof ApiError ? e.status : 0, String(e?.message ?? e), e instanceof ApiError ? e.retryAfterMs : null, e instanceof ApiError && e.daily);
          return { ok: false, stop: false, why: 'api-error' };
        }
        if (e instanceof ApiError && e.creditExhausted) this.creditOutDay = this.stats.day;
        else {
          this.failures++;
          this.stats.backoffUntil = this.now() + Math.min(15 * 60_000, 30_000 * 2 ** Math.min(5, this.failures - 1));
        }
        return { ok: false, stop: true, why: 'api-error' };
      }
    }
    return { ok: false, stop: !router, why: 'exhausted' };
  }

  private bump(req: MindRequest<any>) {
    this.stats.callsTotal++;
    this.stats.callsToday++;
    this.stats.byRole[req.role] = (this.stats.byRole[req.role] ?? 0) + 1;
    this.stats.byKind[req.kind] = (this.stats.byKind[req.kind] ?? 0) + 1;
  }
  private account(req: MindRequest<any>, u: Usage, cost: number, ms: number) {
    this.bump(req);
    this.stats.realCalls++;
    this.stats.tokensIn += u.tokensIn;
    this.stats.tokensOut += u.tokensOut;
    this.stats.cachedIn += u.cachedIn;
    this.stats.costTodayUsd += cost;
    this.stats.costTotalUsd += cost;
    if (!this.priceFor(u.model) && !(this.router && !this.cfg.paidTierConfirmed)) this.stats.unpricedCalls++;
    this.stats.lastModel = u.model;
    this.stats.byModel[u.model] = (this.stats.byModel[u.model] ?? 0) + 1;
    const hour = new Date(this.now()).toISOString().slice(0, 13);
    this.stats.costByHour[hour] = (this.stats.costByHour[hour] ?? 0) + cost;
    this.recorder?.({ ts: this.now(), role: req.role, kind: req.kind, model: u.model, tokensIn: u.tokensIn, tokensOut: u.tokensOut, cachedIn: u.cachedIn, costUsd: cost, ms, ok: true });
  }
}
