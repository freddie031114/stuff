import type { ZodType, ZodTypeDef } from 'zod';
import type { Rng } from '../util/rng.js';

export type LLMKind = 'decide' | 'converse' | 'reflect' | 'plan' | 'diary' | 'newspaper' | 'summarise' | 'newcomer' | 'goal';

export interface LLMRequest<T = unknown> {
  kind: LLMKind;
  system: string;
  prompt: string;
  /** structured context, consumed by the mock; real providers use system+prompt */
  context: any;
  schema: ZodType<T, ZodTypeDef, any>;
  /** use the "smart" model (reflection / newspaper) */
  smart?: boolean;
  maxTokens?: number;
  charId?: string;
}

export interface LLMUsage {
  tokensIn: number;
  tokensOut: number;
  model: string;
}

export interface LLMRawResult {
  value: unknown;
  usage?: LLMUsage;
}

export interface LLMProvider {
  readonly name: string;
  complete(req: LLMRequest, rng: Rng): Promise<LLMRawResult>;
}

export interface LLMStats {
  provider: string;
  callsTotal: number;
  callsToday: number;
  mockCalls: number;
  realCalls: number;
  byKind: Record<string, number>;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  validationErrors: number;
  apiErrors: number;
  fallbacks: number;
  capHit: boolean;
  dailyCap: number;
  lastError: string | null;
  day: string;
  backoffUntil: number;
}

export interface LLMServiceOptions {
  primary: LLMProvider;
  mock: LLMProvider;
  dailyCap: number;
  priceIn: number;
  priceOut: number;
  maxConcurrent?: number;
  now?: () => number;
}

const dayKey = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/**
 * Wraps a provider with: Zod validation + one repair retry, daily call cap, cost tracking,
 * back-off on API errors/rate limits, and graceful fallback to the mock for that turn.
 */
export class LLMService {
  readonly stats: LLMStats;
  private active = 0;
  private waiters: Array<() => void> = [];
  private now: () => number;
  private maxConcurrent: number;
  /** optional audit trail for REAL calls only (the world wires this to the llm_calls table) */
  recorder: ((row: { kind: string; model: string; tokensIn: number; tokensOut: number; ms: number; ok: boolean }) => void) | null = null;

  constructor(private opts: LLMServiceOptions) {
    this.now = opts.now ?? Date.now;
    this.maxConcurrent = opts.maxConcurrent ?? 4;
    this.stats = {
      provider: opts.primary.name,
      callsTotal: 0,
      callsToday: 0,
      mockCalls: 0,
      realCalls: 0,
      byKind: {},
      tokensIn: 0,
      tokensOut: 0,
      costUsd: 0,
      validationErrors: 0,
      apiErrors: 0,
      fallbacks: 0,
      capHit: false,
      dailyCap: opts.dailyCap,
      lastError: null,
      day: dayKey(this.now()),
      backoffUntil: 0,
    };
  }

  get isMock(): boolean {
    return this.opts.primary.name === 'mock';
  }

  private rollDay() {
    const d = dayKey(this.now());
    if (d !== this.stats.day) {
      this.stats.day = d;
      this.stats.callsToday = 0;
      this.stats.capHit = false;
    }
  }

  private async acquire() {
    if (this.active < this.maxConcurrent) {
      this.active++;
      return;
    }
    await new Promise<void>((r) => this.waiters.push(r));
    this.active++;
  }
  private release() {
    this.active--;
    this.waiters.shift()?.();
  }

  private count(kind: string, mocked: boolean) {
    this.stats.callsTotal++;
    this.stats.byKind[kind] = (this.stats.byKind[kind] ?? 0) + 1;
    if (mocked) this.stats.mockCalls++;
    else {
      this.stats.realCalls++;
      this.stats.callsToday++;
    }
  }

  async call<T>(req: LLMRequest<T>, rng: Rng): Promise<T> {
    this.rollDay();
    const usePrimary = !this.isMock && !this.stats.capHit && this.now() >= this.stats.backoffUntil;
    if (!this.isMock && this.stats.callsToday >= this.opts.dailyCap) this.stats.capHit = true;

    if (usePrimary && !this.stats.capHit) {
      try {
        await this.acquire();
        try {
          let t0 = this.now();
          const first = await this.opts.primary.complete(req, rng);
          this.account(first, req.kind, this.now() - t0);
          const parsed = req.schema.safeParse(first.value);
          if (parsed.success) return parsed.data;
          this.stats.validationErrors++;
          // one repair attempt
          const repair: LLMRequest<T> = {
            ...req,
            prompt: `${req.prompt}\n\nYour previous reply was invalid JSON for the required schema (${parsed.error.issues
              .slice(0, 3)
              .map((i) => `${i.path.join('.')}: ${i.message}`)
              .join('; ')}). Reply again with ONLY a corrected JSON object.`,
          };
          t0 = this.now();
          const second = await this.opts.primary.complete(repair, rng);
          this.account(second, req.kind, this.now() - t0);
          const parsed2 = req.schema.safeParse(second.value);
          if (parsed2.success) return parsed2.data;
          this.stats.validationErrors++;
          this.stats.lastError = 'validation failed twice';
        } finally {
          this.release();
        }
      } catch (e: any) {
        this.stats.apiErrors++;
        this.stats.lastError = String(e?.message ?? e).slice(0, 200);
        const status = e?.status ?? 0;
        const wait = status === 429 || status >= 500 ? 60_000 : 15_000;
        this.stats.backoffUntil = this.now() + wait;
      }
      this.stats.fallbacks++;
    } else if (!this.isMock) {
      this.stats.fallbacks++;
    }

    // mock path (default, or fallback for this turn)
    const raw = await this.opts.mock.complete(req, rng);
    this.count(req.kind, true);
    const parsed = req.schema.safeParse(raw.value);
    if (!parsed.success) {
      this.stats.validationErrors++;
      this.stats.lastError = `mock produced invalid ${req.kind}: ${parsed.error.issues[0]?.path.join('.')} ${parsed.error.issues[0]?.message}`;
      throw new Error(this.stats.lastError);
    }
    return parsed.data;
  }

  private account(r: { usage?: { tokensIn: number; tokensOut: number; model?: string } }, kind: string, ms = 0) {
    this.count(kind, false);
    try {
      this.recorder?.({ kind, model: r.usage?.model ?? '', tokensIn: r.usage?.tokensIn ?? 0, tokensOut: r.usage?.tokensOut ?? 0, ms, ok: true });
    } catch {
      /* auditing must never break a call */
    }
    if (r.usage) {
      this.stats.tokensIn += r.usage.tokensIn;
      this.stats.tokensOut += r.usage.tokensOut;
      this.stats.costUsd = (this.stats.tokensIn * this.opts.priceIn + this.stats.tokensOut * this.opts.priceOut) / 1_000_000;
    }
  }
}
