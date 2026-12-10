import type { ZodType, ZodTypeDef } from 'zod';
import type { ResidentConfig, Role, Price } from './config.js';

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
  /** deterministic generator used by mock mode and as the fallback when a real call fails */
  mock: () => unknown;
}

export interface Usage { model: string; tokensIn: number; tokensOut: number; cachedIn: number }
export interface RawCall { model: string; stable: string; dynamic: string; maxTokens: number; effort: Effort; thinking: boolean }
export interface RawProvider { readonly name: string; call(c: RawCall): Promise<{ text: string; usage: Usage }> }

export class ApiError extends Error {
  constructor(public status: number, message: string, public creditExhausted = false) {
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
  constructor(private cfg: ResidentConfig, private fetchImpl: typeof fetch = fetch) {}
  async call(c: RawCall) {
    const gen: any = { responseMimeType: 'application/json', maxOutputTokens: c.maxTokens + (c.thinking ? THINK_BUDGET[c.effort] : 0) };
    if (c.thinking) gen.thinkingConfig = { thinkingBudget: THINK_BUDGET[c.effort] };
    const res = await this.fetchImpl(`${this.cfg.geminiBaseUrl}/v1beta/models/${encodeURIComponent(c.model)}:generateContent`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': this.cfg.geminiKey },
      body: JSON.stringify({ systemInstruction: { parts: [{ text: c.stable }] }, contents: [{ role: 'user', parts: [{ text: c.dynamic }] }], generationConfig: gen }),
      signal: AbortSignal.timeout(60_000),
    });
    const txt = await res.text();
    if (!res.ok) throw new ApiError(res.status, txt.slice(0, 300), looksLikeNoCredit(res.status, txt));
    const j = JSON.parse(txt);
    const text = (j.candidates?.[0]?.content?.parts ?? []).map((p: any) => p.text ?? '').join('');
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
  trimmed: number;
  unpricedCalls: number;
  resting: boolean;
  restReason: string | null;
  backoffUntil: number;
  lastError: string | null;
  budgetUsd: number;
}

export interface CallResult<T> { value: T; mocked: boolean }
type Recorder = (row: { ts: number; role: string; kind: string; model: string; tokensIn: number; tokensOut: number; cachedIn: number; costUsd: number; ms: number; ok: boolean }) => void;

export class MindLLM {
  readonly stats: LLMStats;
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
      resting: false, restReason: null, backoffUntil: 0, lastError: null, budgetUsd: cfg.dailyBudgetUsd,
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
      const v = req.schema.safeParse(req.mock());
      if (!v.success) throw new Error(`mock for ${req.kind} failed validation: ${v.error.message.slice(0, 200)}`);
      return { value: v.data, mocked: true };
    };
    if (!this.provider) return mock();
    if (this.resting) return mock('resting');
    if (this.now() < this.stats.backoffUntil) return mock('backoff');
    const model = this.cfg.models[req.role];
    if (!model) return mock('no-model');
    let dynamic = req.dynamic;
    const over = req.stable.length + dynamic.length - this.cfg.maxPromptChars;
    if (over > 0) {
      dynamic = dynamic.slice(0, Math.max(500, dynamic.length - over));
      this.stats.trimmed++;
    }
    const effort = req.effort ?? 'off';
    const t0 = this.now();
    let thinking = this.cfg.thinking && effort !== 'off' && effort !== 'low';
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const r = await this.provider.call({ model, stable: req.stable, dynamic: attempt ? `${dynamic}\n\nYour previous reply was not valid JSON for the required shape. Reply with ONLY the JSON object.` : dynamic, maxTokens: req.maxTokens ?? 700, effort, thinking });
        const cost = this.costOf(r.usage);
        this.account(req, r.usage, cost, this.now() - t0);
        let parsed: unknown;
        try {
          parsed = extractJson(r.text);
        } catch (e: any) {
          this.stats.validationErrors++;
          if (attempt === 0) continue;
          return mock('bad-json');
        }
        const v = req.schema.safeParse(parsed);
        if (v.success) {
          this.failures = 0;
          return { value: v.data, mocked: false };
        }
        this.stats.validationErrors++;
        if (attempt === 0) continue;
        return mock('invalid');
      } catch (e: any) {
        if (e instanceof ApiError && e.status === 400 && thinking && /thinking|budget/i.test(e.message)) {
          thinking = false;
          continue;
        }
        this.stats.apiErrors++;
        this.stats.lastError = String(e?.message ?? e).slice(0, 300);
        if (e instanceof ApiError && e.creditExhausted) this.creditOutDay = this.stats.day;
        else {
          this.failures++;
          this.stats.backoffUntil = this.now() + Math.min(15 * 60_000, 30_000 * 2 ** Math.min(5, this.failures - 1));
        }
        this.recorder?.({ ts: this.now(), role: req.role, kind: req.kind, model, tokensIn: 0, tokensOut: 0, cachedIn: 0, costUsd: 0, ms: this.now() - t0, ok: false });
        return mock('api-error');
      }
    }
    return mock('exhausted');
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
    if (!this.priceFor(u.model)) this.stats.unpricedCalls++;
    const hour = new Date(this.now()).toISOString().slice(0, 13);
    this.stats.costByHour[hour] = (this.stats.costByHour[hour] ?? 0) + cost;
    this.recorder?.({ ts: this.now(), role: req.role, kind: req.kind, model: u.model, tokensIn: u.tokensIn, tokensOut: u.tokensOut, cachedIn: u.cachedIn, costUsd: cost, ms, ok: true });
  }
}
