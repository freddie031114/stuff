import type Database from 'better-sqlite3';

/**
 * Multi-model router with free-tier quota rotation.
 *
 *  chains:   a named job (routine / reflect / hard / visitor) maps to an ordered list of models; the first one that is allowed right now is used
 *  quotas:   per model requests/day, requests/minute and tokens/minute; we only ever use `headroom` (default 95%) of each
 *  state:    day/minute counters, cooldowns and breaker state live in SQLite so a restart never forgets how much quota is left
 *  errors:   429 -> cooldown (Retry-After / retryDelay, or until the Pacific midnight reset for daily limits); other failures trip a circuit breaker
 *  nothing here ever loops: one call tries each allowed model at most once, then the caller falls back to its mock behaviour
 */
export type ChainName = 'routine' | 'plan' | 'reflect' | 'hard' | 'visitor';
export interface Quota { rpd: number; rpm: number; tpm: number }
export interface RouterPlan {
  chains: Record<ChainName, string[]>;
  quotas: Record<string, Quota>;
  /** fraction of every limit we allow ourselves to use */
  headroom: number;
  /** consecutive failures before a model is skipped for a while */
  breakerFailures: number;
  breakerMs: number;
  /** per-model request timeout in ms (default 60 s); slow "thinking" models get less so a stall never freezes the world */
  timeouts: Record<string, number>;
}

/** Limits from the owner's plan (free tier). The real numbers are learned from 429 responses and can be overridden with RESIDENT_MODEL_TIERS_JSON. */
export const FREE_PLAN: RouterPlan = {
  chains: {
    // "@0.5" = may use at most half of that model's daily quota, spread evenly over the day (so a flaky tier 1 cannot burn tier 2)
    routine: ['gemini-3.5-flash-lite@0.95', 'gemma-4-26b-a4b-it', 'gemma-4-31b-it'], // measured: a real turn prompt takes Gemma 26B ~16 s and trips its 15k tokens/minute limit; flash-lite answers in ~0.5 s, so it leads and Gemma takes the overflow
    // a deliberate multi-step planning turn every so often: tier 2, and if that is busy the world-loop models do it instead (never the scarce tier 3)
    plan: ['gemini-3.5-flash-lite', 'gemma-4-31b-it', 'gemma-4-26b-a4b-it'],
    reflect: ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-4-hydrogen'],
    hard: ['gemini-3.8-flash', 'gemini-4-hydrogen', 'gemini-3.5-flash-lite'],
    visitor: ['gemini-3.5-flash-lite', 'gemini-3.8-flash'],
  },
  quotas: {
    'gemma-4-26b-a4b-it': { rpd: 14_400, rpm: 30, tpm: 15_000 },
    'gemma-4-31b-it': { rpd: 14_400, rpm: 30, tpm: 15_000 },
    'gemini-3.5-flash-lite': { rpd: 500, rpm: 15, tpm: 250_000 },
    'gemini-3.8-flash': { rpd: 20, rpm: 5, tpm: 250_000 },
    'gemini-4-hydrogen': { rpd: 20, rpm: 5, tpm: 250_000 },
  },
  headroom: 0.95,
  breakerFailures: 3,
  breakerMs: 2 * 60_000,
  timeouts: { 'gemma-4-26b-a4b-it': 17_000, 'gemma-4-31b-it': 20_000 },
};

export function parsePlan(raw: string | undefined, base: RouterPlan = FREE_PLAN): RouterPlan {
  const plan: RouterPlan = { ...base, chains: { ...base.chains }, quotas: { ...base.quotas } };
  if (!raw) return plan;
  try {
    const j = JSON.parse(raw);
    for (const k of Object.keys(j.chains ?? {})) if (k in plan.chains && Array.isArray(j.chains[k])) plan.chains[k as ChainName] = j.chains[k].filter((m: unknown) => typeof m === 'string' && m);
    for (const [m, q] of Object.entries<any>(j.quotas ?? {})) plan.quotas[m] = { rpd: Number(q.rpd) || 0, rpm: Number(q.rpm) || 0, tpm: Number(q.tpm) || 0 };
    if (Number(j.headroom) > 0 && Number(j.headroom) <= 1) plan.headroom = Number(j.headroom);
    if (Number(j.breakerFailures) > 0) plan.breakerFailures = Number(j.breakerFailures);
    if (Number(j.breakerMs) > 0) plan.breakerMs = Number(j.breakerMs);
    if (j.timeouts && typeof j.timeouts === 'object') plan.timeouts = { ...plan.timeouts, ...j.timeouts };
  } catch {
    /* keep the defaults */
  }
  return plan;
}

const PACIFIC = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Los_Angeles', year: 'numeric', month: '2-digit', day: '2-digit' });
/** The quota day: Google resets daily limits at midnight Pacific time (handles daylight saving). */
export function pacificDay(ts: number): string {
  return PACIFIC.format(new Date(ts));
}
/** Epoch ms of the next Pacific midnight after ts. */
export function nextPacificMidnight(ts: number): number {
  const today = pacificDay(ts);
  // the next midnight is at most 25 hours away; walk forward in 15-minute steps until the Pacific date changes, then refine to the minute
  let t = ts;
  while (pacificDay(t) === today) t += 15 * 60_000;
  t -= 15 * 60_000;
  while (pacificDay(t) === today) t += 60_000;
  return t;
}

export interface BrainStatus {
  model: string;
  callsToday: number;
  dayLimit: number;
  quotaLeft: number | null;
  tokensToday: number;
  callsThisMinute: number;
  tokensThisMinute: number;
  minuteLimit: number;
  tokenMinuteLimit: number;
  cooldownUntil: number;
  breakerUntil: number;
  /** ready | cooldown | breaker | quota-day | quota-minute */
  state: string;
  failures: number;
  rateLimitedToday: number;
  errorsToday: number;
  lastError: string | null;
  lastErrorAt: number;
  recentErrors: Array<{ ts: number; status: number; message: string }>;
}

/** "model@0.5" -> the model and the share of its daily quota this chain may use (default 1) */
export function splitEntry(entry: string): { model: string; share: number } {
  const [model, sh] = entry.split('@');
  const share = sh === undefined ? 1 : Number(sh);
  return { model, share: Number.isFinite(share) && share > 0 && share <= 1 ? share : 1 };
}

export class RateLimited extends Error {
  constructor(public retryAfterMs: number | null, public daily = false, message = 'rate limited') {
    super(message);
  }
}

export class ModelRouter {
  private now: () => number;
  constructor(private db: Database.Database, public plan: RouterPlan, now: () => number = Date.now) {
    this.now = now;
    db.exec(`
CREATE TABLE IF NOT EXISTS router_day (model TEXT, day TEXT, calls INTEGER DEFAULT 0, tok_in INTEGER DEFAULT 0, tok_out INTEGER DEFAULT 0, errors INTEGER DEFAULT 0, limited INTEGER DEFAULT 0, PRIMARY KEY(model, day));
CREATE TABLE IF NOT EXISTS router_min (model TEXT, minute INTEGER, calls INTEGER DEFAULT 0, tokens INTEGER DEFAULT 0, PRIMARY KEY(model, minute));
CREATE TABLE IF NOT EXISTS router_state (model TEXT PRIMARY KEY, cooldown_until INTEGER DEFAULT 0, breaker_until INTEGER DEFAULT 0, failures INTEGER DEFAULT 0, last_error TEXT, last_error_at INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS router_errors (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, model TEXT, status INTEGER, message TEXT);
`);
  }

  get models(): string[] {
    return [...new Set(Object.values(this.plan.chains).flat().map((e) => splitEntry(e).model))];
  }
  chain(name: ChainName): string[] {
    return (this.plan.chains[name] ?? []).map((e) => splitEntry(e).model);
  }
  timeoutFor(model: string): number | undefined {
    return this.plan.timeouts[model];
  }

  private quota(model: string): Quota {
    return this.plan.quotas[model] ?? { rpd: 0, rpm: 0, tpm: 0 };
  }
  private cap(limit: number): number {
    return limit > 0 ? Math.max(1, Math.floor(limit * this.plan.headroom)) : Infinity;
  }
  private minute(): number {
    return Math.floor(this.now() / 60_000);
  }
  private dayRow(model: string) {
    return (this.db.prepare('SELECT * FROM router_day WHERE model=? AND day=?').get(model, pacificDay(this.now())) as any) ?? { calls: 0, tok_in: 0, tok_out: 0, errors: 0, limited: 0 };
  }
  private minuteRow(model: string) {
    const r = this.db.prepare('SELECT COALESCE(SUM(calls),0) c, COALESCE(SUM(tokens),0) t FROM router_min WHERE model=? AND minute>=?').get(model, this.minute() - 0) as any;
    return { calls: r.c as number, tokens: r.t as number };
  }
  private stateRow(model: string) {
    return (this.db.prepare('SELECT * FROM router_state WHERE model=?').get(model) as any) ?? { cooldown_until: 0, breaker_until: 0, failures: 0, last_error: null, last_error_at: 0 };
  }

  /** Why this model cannot be used right now for a call of about `estTokens` tokens, or null if it can. */
  blocked(model: string, estTokens = 0, share = 1): string | null {
    const now = this.now();
    const s = this.stateRow(model);
    if (s.cooldown_until > now) return 'cooldown';
    if (s.breaker_until > now) return 'breaker';
    const q = this.quota(model);
    const used = this.dayRow(model).calls;
    if (used + 1 > this.cap(q.rpd)) return 'quota-day';
    if (share < 1 && q.rpd > 0) {
      // paced share: the allowance grows evenly through the Pacific day, with a small burst
      const elapsed = Math.min(1, Math.max(0.02, 1 - (nextPacificMidnight(now) - now) / 86_400_000));
      if (used + 1 > Math.floor(share * this.cap(q.rpd) * elapsed) + 3) return 'paced';
    }
    const m = this.minuteRow(model);
    if (m.calls + 1 > this.cap(q.rpm)) return 'quota-minute';
    if (m.tokens + estTokens > this.cap(q.tpm)) return 'quota-tokens';
    return null;
  }

  /** The models of a chain that may be tried right now, in order. */
  pick(chain: ChainName, estTokens = 0): string[] {
    return (this.plan.chains[chain] ?? []).map(splitEntry).filter((e) => this.blocked(e.model, estTokens, e.share) === null).map((e) => e.model);
  }

  /** Count a finished call (successful or not-rate-limited) against the model's quotas. */
  record(model: string, tokensIn: number, tokensOut: number) {
    const day = pacificDay(this.now());
    this.db.prepare('INSERT INTO router_day(model,day,calls,tok_in,tok_out) VALUES(?,?,1,?,?) ON CONFLICT(model,day) DO UPDATE SET calls=calls+1, tok_in=tok_in+excluded.tok_in, tok_out=tok_out+excluded.tok_out').run(model, day, tokensIn, tokensOut);
    this.db.prepare('INSERT INTO router_min(model,minute,calls,tokens) VALUES(?,?,1,?) ON CONFLICT(model,minute) DO UPDATE SET calls=calls+1, tokens=tokens+excluded.tokens').run(model, this.minute(), tokensIn + tokensOut);
    this.db.prepare('DELETE FROM router_min WHERE minute < ?').run(this.minute() - 10);
    this.db.prepare('INSERT INTO router_state(model,failures) VALUES(?,0) ON CONFLICT(model) DO UPDATE SET failures=0, breaker_until=0').run(model);
  }

  /**
   * A call failed. 429: honour Retry-After (or wait until the Pacific midnight reset for a daily limit) and do NOT count it as a breaker failure.
   * Anything else counts towards the circuit breaker; after `breakerFailures` in a row the model is skipped for a growing while.
   */
  fail(model: string, status: number, message: string, retryAfterMs: number | null = null, daily = false) {
    const now = this.now();
    const day = pacificDay(now);
    this.db.prepare('INSERT INTO router_day(model,day,errors,limited) VALUES(?,?,1,?) ON CONFLICT(model,day) DO UPDATE SET errors=errors+1, limited=limited+?').run(model, day, status === 429 ? 1 : 0, status === 429 ? 1 : 0);
    const msg = message.replace(/\s+/g, ' ').slice(0, 160);
    this.db.prepare('INSERT INTO router_errors(ts,model,status,message) VALUES(?,?,?,?)').run(now, model, status, msg);
    this.db.prepare('DELETE FROM router_errors WHERE id <= (SELECT MAX(id) FROM router_errors) - 200').run();
    const s = this.stateRow(model);
    let cooldown = s.cooldown_until as number;
    let breaker = s.breaker_until as number;
    let failures = s.failures as number;
    if (status === 429) {
      cooldown = daily ? nextPacificMidnight(now) : now + Math.min(60 * 60_000, Math.max(1000, retryAfterMs ?? 60_000));
    } else {
      failures += 1;
      if (failures >= this.plan.breakerFailures) breaker = now + Math.min(60 * 60_000, this.plan.breakerMs * 2 ** Math.min(4, failures - this.plan.breakerFailures));
      else if (status === 503 || status === 500 || status === 0) cooldown = Math.max(cooldown, now + 5_000 * failures);
    }
    this.db.prepare('INSERT OR REPLACE INTO router_state(model,cooldown_until,breaker_until,failures,last_error,last_error_at) VALUES(?,?,?,?,?,?)').run(model, cooldown, breaker, failures, `${status} ${msg}`, now);
  }

  statusFor(model: string): BrainStatus {
    const now = this.now();
    const q = this.quota(model);
    const d = this.dayRow(model);
    const m = this.minuteRow(model);
    const s = this.stateRow(model);
    const why = this.blocked(model, 0);
    const errs = (this.db.prepare('SELECT ts,status,message FROM router_errors WHERE model=? ORDER BY id DESC LIMIT 5').all(model) as any[]).map((e) => ({ ts: e.ts, status: e.status, message: e.message }));
    return {
      model,
      callsToday: d.calls,
      dayLimit: q.rpd,
      quotaLeft: q.rpd > 0 ? Math.max(0, Math.floor(q.rpd * this.plan.headroom) - d.calls) : null,
      tokensToday: d.tok_in + d.tok_out,
      callsThisMinute: m.calls,
      tokensThisMinute: m.tokens,
      minuteLimit: q.rpm,
      tokenMinuteLimit: q.tpm,
      cooldownUntil: s.cooldown_until > now ? s.cooldown_until : 0,
      breakerUntil: s.breaker_until > now ? s.breaker_until : 0,
      state: why ?? 'ready',
      failures: s.failures,
      rateLimitedToday: d.limited,
      errorsToday: d.errors,
      lastError: s.last_error,
      lastErrorAt: s.last_error_at,
      recentErrors: errs,
    };
  }

  status(): { day: string; resetsAt: number; headroom: number; chains: Record<string, string[]>; models: BrainStatus[] } {
    const now = this.now();
    return { day: pacificDay(now), resetsAt: nextPacificMidnight(now), headroom: this.plan.headroom, chains: this.plan.chains, models: this.models.map((m) => this.statusFor(m)) };
  }
}

/** Seconds/ms a 429 asks us to wait: the Retry-After header, or "retryDelay": "12s" / "retry in 12.3s" in the body. */
export function parseRetryAfter(header: string | null | undefined, body: string): number | null {
  if (header) {
    const n = Number(header);
    if (Number.isFinite(n)) return Math.round(n * 1000);
    const d = Date.parse(header);
    if (Number.isFinite(d)) return Math.max(0, d - Date.now());
  }
  const m = /"retryDelay"\s*:\s*"([\d.]+)s"/.exec(body) ?? /retry in ([\d.]+)\s*s/i.exec(body);
  return m ? Math.round(Number(m[1]) * 1000) : null;
}
/** True when a 429 body says a per-day quota is used up (so waiting a minute would be pointless). */
export function isDailyLimit(body: string): boolean {
  return /PerDay|per day|daily/i.test(body) && !/PerMinute/i.test(body);
}
