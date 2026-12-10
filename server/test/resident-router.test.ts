import { describe, it, expect } from 'vitest';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import Database from 'better-sqlite3';
import { z } from 'zod';
import { loadResidentConfig } from '../src/resident/config';
import { MindLLM, ApiError, GeminiProvider, type RawProvider, type RawCall } from '../src/resident/llm';
import { ModelRouter, parsePlan, parseRetryAfter, isDailyLimit, pacificDay, nextPacificMidnight, FREE_PLAN, type RouterPlan } from '../src/resident/router';
import { Resident } from '../src/resident/resident';
import { VisitorDesk } from '../src/resident/visitors';

const Out = z.object({ ok: z.boolean() });
const req = (role: any = 'routine', extra: any = {}) => ({ role, kind: 'turn', stable: 'S', dynamic: 'd', schema: Out, mock: () => ({ ok: true }), ...extra });
const plan = (over: Partial<RouterPlan> = {}): RouterPlan => ({
  chains: { routine: ['a1', 'a2'], plan: ['b1', 'a2'], reflect: ['b1', 'c1'], hard: ['c1', 'b1'], visitor: ['b1', 'c1'] },
  quotas: { a1: { rpd: 5, rpm: 3, tpm: 0 }, a2: { rpd: 100, rpm: 0, tpm: 0 }, b1: { rpd: 10, rpm: 0, tpm: 0 }, c1: { rpd: 10, rpm: 0, tpm: 0 } },
  headroom: 1, breakerFailures: 3, breakerMs: 60_000, timeouts: { a1: 1234 }, ...over,
});
const gemini = () => loadResidentConfig({ RESIDENT_PROVIDER: 'gemini', GEMINI_API_KEY: 'k', RESIDENT_DB_PATH: ':memory:' } as any);

/** a provider whose behaviour per model is scripted */
function scripted(script: Record<string, () => unknown>) {
  const seen: RawCall[] = [];
  const p: RawProvider = {
    name: 'gemini',
    async call(c) {
      seen.push(c);
      const r = (script[c.model] ?? (() => ({ ok: true })))();
      if (r instanceof Error) throw r;
      return { text: JSON.stringify(r), usage: { model: c.model, tokensIn: 100, tokensOut: 20, cachedIn: 0 } };
    },
  };
  return { p, seen };
}
function rig(pl: RouterPlan, script: Record<string, () => unknown> = {}, start = Date.UTC(2026, 11, 10, 12, 0, 0)) {
  const clock = { t: start };
  const db = new Database(':memory:');
  const { p, seen } = scripted(script);
  const llm = new MindLLM(gemini(), { provider: p, now: () => clock.t });
  llm.router = new ModelRouter(db, pl, () => clock.t);
  return { llm, router: llm.router, clock, seen, db };
}
const used = (seen: RawCall[]) => seen.map((c) => c.model);

describe('router: quota counting and fallback order', () => {
  it('uses the first model until its (headroom-scaled) daily quota is spent, then the backup, then mock', async () => {
    const t = rig(plan({ headroom: 0.8, quotas: { ...plan().quotas, a1: { rpd: 5, rpm: 0, tpm: 0 }, a2: { rpd: 2, rpm: 0, tpm: 0 } } }));
    const results = [];
    for (let i = 0; i < 8; i++) results.push(await t.llm.call(req()));
    // 80% of 5 = 4 on a1, 80% of 2 = 1 on a2, then nothing is allowed: mock
    expect(used(t.seen)).toEqual(['a1', 'a1', 'a1', 'a1', 'a2']);
    expect(results.slice(5).every((r) => r.mocked)).toBe(true);
    expect(results[0].model).toBe('a1');
    expect(t.router.statusFor('a1').quotaLeft).toBe(0);
    expect(t.router.statusFor('a1').state).toBe('quota-day');
  });

  it('enforces the per-minute request limit and frees it the next minute', async () => {
    const t = rig(plan({ chains: { ...plan().chains, routine: ['a1'] } }));
    for (let i = 0; i < 4; i++) await t.llm.call(req());
    expect(used(t.seen)).toEqual(['a1', 'a1', 'a1']);
    t.clock.t += 61_000;
    await t.llm.call(req());
    expect(used(t.seen)).toHaveLength(4);
  });

  it('enforces tokens per minute using an estimate before the call', async () => {
    const t = rig(plan({ quotas: { ...plan().quotas, a1: { rpd: 0, rpm: 0, tpm: 800 } } }));
    // each call is estimated at ~700+ tokens (maxTokens) and records 120 real ones
    const first = await t.llm.call(req('routine', { maxTokens: 700 }));
    expect(first.model).toBe('a1');
    const second = await t.llm.call(req('routine', { maxTokens: 700 }));
    expect(second.model).toBe('a2'); // a1 would exceed 800 tokens this minute
  });

  it('routes roles to chains: routine -> tier 1, reflect -> tier 2, revision/hard -> tier 3, explicit chain wins', async () => {
    const t = rig(plan());
    await t.llm.call(req('routine'));
    await t.llm.call(req('reflect'));
    await t.llm.call(req('revision'));
    await t.llm.call(req('routine', { chain: 'visitor' }));
    await t.llm.call(req('routine', { chain: 'plan' }));
    expect(used(t.seen)).toEqual(['a1', 'b1', 'c1', 'b1', 'b1']);
  });

  it('tier 2 falls through to tier 3 on a 429, then to mock; never loops', async () => {
    let n = 0;
    const t = rig(plan(), { b1: () => { n++; return new ApiError(429, 'quota', false, 30_000); }, c1: () => new ApiError(429, 'quota', false, 30_000) });
    const r = await t.llm.call(req('reflect'));
    expect(r.mocked).toBe(true);
    expect(used(t.seen)).toEqual(['b1', 'c1']);
    expect(n).toBe(1);
    // both are cooling down: the next call makes no request at all
    const r2 = await t.llm.call(req('reflect'));
    expect(r2.mocked).toBe(true);
    expect(t.seen).toHaveLength(2);
  });

  it('single-model config still works when no router is set', async () => {
    const { p, seen } = scripted({});
    const cfg = loadResidentConfig({ RESIDENT_PROVIDER: 'gemini', GEMINI_API_KEY: 'k', RESIDENT_MODEL_ROUTINE: 'only-model', RESIDENT_DB_PATH: ':memory:' } as any);
    expect(cfg.router).toBeNull();
    const llm = new MindLLM(cfg, { provider: p });
    expect((await llm.call(req())).mocked).toBe(false);
    expect(seen[0].model).toBe('only-model');
  });
});

describe('router: shares, pacing and timeouts', () => {
  it('a chain entry with @share may only use that fraction of the model, paced through the Pacific day', async () => {
    // noon Pacific = half of the day elapsed; share 0.5 of 100/day, headroom 1 => 25 + burst 3 = 28 allowed
    const t = rig(plan({ chains: { ...plan().chains, routine: ['a1@0.5'] }, quotas: { ...plan().quotas, a1: { rpd: 100, rpm: 0, tpm: 0 } } }), {}, Date.UTC(2026, 11, 10, 20, 0));
    let real = 0;
    for (let i = 0; i < 40; i++) { if (!(await t.llm.call(req())).mocked) real++; }
    expect(real).toBe(28);
    expect(t.router.statusFor('a1').callsToday).toBe(28);
    // other chains can still use the rest of the model (no share limit)
    expect(t.router.pick('reflect')).toContain('b1');
  });
  it('passes the per-model timeout to the provider', async () => {
    const t = rig(plan());
    await t.llm.call(req());
    expect(t.seen[0].timeoutMs).toBe(1234);
  });
  it('the built-in plan lets the world loop spill onto tier 2 only in a limited, paced way', () => {
    expect(FREE_PLAN.chains.routine).toEqual(['gemma-4-26b-a4b-it', 'gemma-4-31b-it', 'gemini-3.5-flash-lite@0.5']);
    expect(FREE_PLAN.timeouts['gemma-4-31b-it']).toBeLessThan(60_000);
  });
});

describe('router: midnight Pacific reset', () => {
  it('computes the quota day in Pacific time, winter and summer', () => {
    expect(pacificDay(Date.UTC(2026, 11, 10, 7, 59))).toBe('2026-12-09'); // 23:59 PST
    expect(pacificDay(Date.UTC(2026, 11, 10, 8, 0))).toBe('2026-12-10'); // 00:00 PST
    expect(pacificDay(Date.UTC(2026, 6, 10, 6, 59))).toBe('2026-07-09'); // 23:59 PDT
    expect(pacificDay(Date.UTC(2026, 6, 10, 7, 0))).toBe('2026-07-10'); // 00:00 PDT
    expect(nextPacificMidnight(Date.UTC(2026, 11, 10, 12, 0))).toBe(Date.UTC(2026, 11, 11, 8, 0));
    expect(nextPacificMidnight(Date.UTC(2026, 6, 10, 12, 0))).toBe(Date.UTC(2026, 6, 11, 7, 0));
  });

  it('daily counters reset at Pacific midnight, not UTC midnight', async () => {
    const t = rig(plan({ chains: { ...plan().chains, routine: ['a1'] }, quotas: { ...plan().quotas, a1: { rpd: 2, rpm: 0, tpm: 0 } } }), {}, Date.UTC(2026, 11, 10, 7, 50)); // 23:50 PST on the 9th
    await t.llm.call(req());
    await t.llm.call(req());
    expect((await t.llm.call(req())).mocked).toBe(true);
    t.clock.t = Date.UTC(2026, 11, 10, 0 + 12, 0); // still UTC "tomorrow" long ago, Pacific day has rolled over
    expect((await t.llm.call(req())).mocked).toBe(false);
    expect(t.router.statusFor('a1').callsToday).toBe(1);
  });
});

describe('router: 429, Retry-After and the circuit breaker', () => {
  it('honours Retry-After: the model rests for that long, then comes back', async () => {
    let limited = true;
    const t = rig(plan(), { a1: () => (limited ? new ApiError(429, 'slow down', false, 20_000) : { ok: true }) });
    const r = await t.llm.call(req());
    expect(r.model).toBe('a2'); // fell through to the backup within the same call
    expect(t.router.statusFor('a1').state).toBe('cooldown');
    limited = false;
    t.clock.t += 10_000;
    expect((await t.llm.call(req())).model).toBe('a2');
    t.clock.t += 11_000;
    expect((await t.llm.call(req())).model).toBe('a1');
    expect(t.router.statusFor('a1').rateLimitedToday).toBe(1);
  });

  it('a daily-limit 429 rests the model until the Pacific reset', async () => {
    const t = rig(plan(), { a1: () => new ApiError(429, 'PerDay', false, null, true) });
    await t.llm.call(req());
    expect(t.router.statusFor('a1').cooldownUntil).toBe(nextPacificMidnight(t.clock.t));
  });

  it('does not treat a free-tier 429 mentioning billing as "out of credit": other models keep working', async () => {
    const t = rig(plan(), { a1: () => new ApiError(429, 'RESOURCE_EXHAUSTED check your plan and billing details', true, 5000) });
    await t.llm.call(req());
    const r = await t.llm.call(req());
    expect(r.model).toBe('a2');
    expect(t.llm.resting).toBe(false);
  });

  it('opens the breaker after repeated failures, skips the model, and retries it later', async () => {
    let calls = 0;
    const t = rig(plan(), { a1: () => { calls++; return new ApiError(503, 'high demand'); } });
    for (let i = 0; i < 12; i++) { await t.llm.call(req()); t.clock.t += 10_000; }
    expect(calls).toBeLessThanOrEqual(4); // 3 failures open the breaker; nothing hammers it
    expect(t.router.statusFor('a1').state).toBe('breaker');
    t.clock.t += 2 * 60_000;
    expect(t.router.statusFor('a1').breakerUntil).toBe(0);
    const before = calls;
    await t.llm.call(req());
    expect(calls).toBe(before + 1);
  });

  it('a success clears the failure count', async () => {
    let fail = true;
    const t = rig(plan(), { a1: () => (fail ? new ApiError(500, 'boom') : { ok: true }) });
    await t.llm.call(req()); t.clock.t += 60_000;
    await t.llm.call(req()); t.clock.t += 60_000;
    fail = false;
    await t.llm.call(req());
    expect(t.router.statusFor('a1').failures).toBe(0);
  });

  it('keeps a recent error list for the panel', async () => {
    const t = rig(plan(), { a1: () => new ApiError(503, 'high demand') });
    await t.llm.call(req());
    const s = t.router.statusFor('a1');
    expect(s.recentErrors[0]).toMatchObject({ status: 503 });
    expect(s.lastError).toMatch(/503/);
  });
});

describe('router: restart persistence', () => {
  it('counters, cooldowns and breaker survive a restart', async () => {
    const file = path.join(os.tmpdir(), `router-${process.pid}-${Date.now()}.db`);
    try {
      const clock = { t: Date.UTC(2026, 11, 10, 12, 0) };
      let db = new Database(file);
      let r1 = new ModelRouter(db, plan(), () => clock.t);
      r1.record('a1', 100, 20);
      r1.record('a1', 100, 20);
      r1.fail('b1', 429, 'slow', 90_000);
      db.close();
      db = new Database(file);
      const r2 = new ModelRouter(db, plan(), () => clock.t);
      expect(r2.statusFor('a1').callsToday).toBe(2);
      expect(r2.statusFor('a1').callsThisMinute).toBe(2);
      expect(r2.statusFor('a1').tokensToday).toBe(240);
      expect(r2.statusFor('b1').state).toBe('cooldown');
      expect(r2.pick('reflect')).toEqual(['c1']);
      db.close();
    } finally {
      fs.rmSync(file, { force: true });
      fs.rmSync(file + '-wal', { force: true });
      fs.rmSync(file + '-shm', { force: true });
    }
  });
});

describe('router: config and helpers', () => {
  it('is off by default and on with RESIDENT_ROUTER=free or a tiers JSON (gemini only)', () => {
    expect(loadResidentConfig({ RESIDENT_PROVIDER: 'gemini' } as any).router).toBeNull();
    const on = loadResidentConfig({ RESIDENT_PROVIDER: 'gemini', RESIDENT_ROUTER: 'free' } as any).router!;
    expect(on.chains.routine.slice(0, 2)).toEqual(['gemma-4-26b-a4b-it', 'gemma-4-31b-it']);
    expect(on.headroom).toBe(0.8);
    expect(loadResidentConfig({ RESIDENT_PROVIDER: 'anthropic', RESIDENT_ROUTER: 'free' } as any).router).toBeNull();
  });
  it('lets env JSON override chains and quotas, ignoring junk', () => {
    const p = parsePlan(JSON.stringify({ chains: { routine: ['x'] }, quotas: { x: { rpd: 9, rpm: 1, tpm: 2 } }, headroom: 0.5 }));
    expect(p.chains.routine).toEqual(['x']);
    expect(p.chains.reflect).toEqual(FREE_PLAN.chains.reflect);
    expect(p.quotas.x).toEqual({ rpd: 9, rpm: 1, tpm: 2 });
    expect(p.headroom).toBe(0.5);
    expect(parsePlan('not json')).toEqual(FREE_PLAN);
  });
  it('reads Retry-After headers and retryDelay bodies', () => {
    expect(parseRetryAfter('12', '')).toBe(12_000);
    expect(parseRetryAfter(null, '{"retryDelay": "34s"}')).toBe(34_000);
    expect(parseRetryAfter(null, 'Please retry in 5.5s.')).toBe(5500);
    expect(parseRetryAfter(null, 'nothing')).toBeNull();
    expect(isDailyLimit('GenerateRequestsPerDayPerProjectPerModel')).toBe(true);
    expect(isDailyLimit('GenerateRequestsPerMinutePerProjectPerModel')).toBe(false);
  });
  it('free-tier router calls cost $0 but still count tokens; a confirmed paid tier is priced', async () => {
    const t = rig(plan());
    await t.llm.call(req());
    expect(t.llm.stats.costTodayUsd).toBe(0);
    expect(t.llm.stats.tokensIn).toBe(100);
    expect(t.router.statusFor('a1').tokensToday).toBe(120);
  });
});

describe('gemini provider quirks', () => {
  const cfg = gemini();
  const okBody = (parts: any[]) => JSON.stringify({ candidates: [{ content: { parts } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, thoughtsTokenCount: 50 } });
  it('skips Gemma reasoning parts, sends no thinkingConfig and leaves room to think', async () => {
    let body: any;
    const f: any = async (_u: string, init: any) => { body = JSON.parse(init.body); return new Response(okBody([{ text: 'reasoning...', thought: true }, { text: '{"ok":true}' }])); };
    const r = await new GeminiProvider(cfg, f).call({ model: 'gemma-4-31b-it', stable: 'S', dynamic: 'D', maxTokens: 700, effort: 'high', thinking: true });
    expect(r.text).toBe('{"ok":true}');
    expect(body.generationConfig.thinkingConfig).toBeUndefined();
    expect(body.generationConfig.maxOutputTokens).toBeGreaterThan(1500);
    expect(r.usage.tokensOut).toBe(55);
  });
  it('puts the system prompt in the user turn when a model rejects system instructions, and remembers', async () => {
    const bodies: any[] = [];
    const f: any = async (_u: string, init: any) => {
      const b = JSON.parse(init.body); bodies.push(b);
      return b.systemInstruction ? new Response('{"error":{"message":"Developer instruction is not enabled for models/x"}}', { status: 400 }) : new Response(okBody([{ text: '{"ok":true}' }]));
    };
    const p = new GeminiProvider(cfg, f);
    const c = { model: 'gemma-x', stable: 'RULES', dynamic: 'D', maxTokens: 100, effort: 'off' as const, thinking: false };
    expect((await p.call(c)).text).toBe('{"ok":true}');
    expect(bodies[1].contents[0].parts[0].text).toContain('RULES');
    await p.call(c);
    expect(bodies).toHaveLength(3);
    expect(bodies[2].systemInstruction).toBeUndefined();
  });
  it('turns a 429 into an ApiError carrying the wait', async () => {
    const f: any = async () => new Response('{"error":{"details":[{"retryDelay":"17s"}]}}', { status: 429, headers: { 'retry-after': '9' } });
    await expect(new GeminiProvider(cfg, f).call({ model: 'm', stable: '', dynamic: '', maxTokens: 10, effort: 'off', thinking: false })).rejects.toMatchObject({ status: 429, retryAfterMs: 9000 });
  });
});

describe('privacy with the router on', () => {
  it('never sends visitor or Discord-style text to ANY model while the paid tier is unconfirmed', async () => {
    const prompts: string[] = [];
    const p: RawProvider = {
      name: 'gemini',
      async call(c) { prompts.push(`${c.model}\n${c.stable}\n${c.dynamic}`); return { text: '{"thought":"hm","action":{"type":"rest"},"appraisal":{}}', usage: { model: c.model, tokensIn: 50, tokensOut: 10, cachedIn: 0 } }; },
    };
    const cfg = loadResidentConfig({ RESIDENT_PROVIDER: 'gemini', GEMINI_API_KEY: 'k', RESIDENT_ROUTER: 'free', RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:' } as any);
    const llm = new MindLLM(cfg, { provider: p });
    const r = new Resident(cfg, { llm });
    expect(llm.router).not.toBeNull();
    expect(r.withholdVisitors).toBe(true);
    const desk = new VisitorDesk(r);
    desk.whisper('v-secret-1', 'Sam', 'my favourite fruit is the PINEAPPLEXYZ and my cat is Mittens');
    desk.whisper('v-secret-2', 'Ola', 'discord says hello PINEAPPLEXYZ');
    r.mem.addEpisode({ tick: 1, day: 0, kind: 'chat', text: 'Discord user said PINEAPPLEXYZ', importance: 5, valence: 0, arousal: 0.2 });
    await r.decide();
    await r.nightly().catch(() => undefined);
    await r.weekly(0).catch(() => undefined);
    await r.revise(0).catch(() => undefined);
    expect(prompts.length).toBeGreaterThan(0);
    for (const x of prompts) expect(x).not.toMatch(/PINEAPPLEXYZ|Mittens/);
  });

  it('with the paid tier confirmed, visitor turns use the visitor chain (tier 2)', async () => {
    const models: string[] = [];
    const p: RawProvider = { name: 'gemini', async call(c) { models.push(c.model); return { text: '{"thought":"hi","action":{"type":"rest"},"appraisal":{}}', usage: { model: c.model, tokensIn: 50, tokensOut: 10, cachedIn: 0 } }; } };
    const cfg = loadResidentConfig({ RESIDENT_PROVIDER: 'gemini', GEMINI_API_KEY: 'k', RESIDENT_ROUTER: 'free', RESIDENT_PAID_TIER_CONFIRMED: 'true', RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:' } as any);
    const r = new Resident(cfg, { llm: new MindLLM(cfg, { provider: p }) });
    await r.decide();
    expect(models[0]).toBe('gemma-4-26b-a4b-it');
    const w = new VisitorDesk(r).whisper('v1', 'Sam', 'hello there');
    expect(w.status).toBe('accepted');
    expect(r.inbox.length).toBe(1);
    await r.decide();
    expect(models[1]).toBe('gemini-3.5-flash-lite');
  });
});

describe('brains view', () => {
  it('/api/stats shows per-model quota, cooldown and errors, and the public state names the thinking model', async () => {
    const { buildResidentApp } = await import('../src/resident/api');
    const { ResidentRunner } = await import('../src/resident/runner');
    const p: RawProvider = { name: 'gemini', async call(c) { return { text: '{"thought":"a thought","action":{"type":"rest"},"appraisal":{}}', usage: { model: c.model, tokensIn: 50, tokensOut: 10, cachedIn: 0 } }; } };
    const cfg = loadResidentConfig({ RESIDENT_PROVIDER: 'gemini', GEMINI_API_KEY: 'k', RESIDENT_ROUTER: 'free', RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:' } as any);
    const r = new Resident(cfg, { llm: new MindLLM(cfg, { provider: p }) });
    await r.decide();
    r.llm.router!.fail('gemini-3.8-flash', 429, 'quota', 120_000);
    const app = await buildResidentApp({ r, runner: new ResidentRunner(r), desk: new VisitorDesk(r) });
    const stats = JSON.parse((await app.inject({ url: '/api/stats' })).body);
    expect(stats.brains.router).toBe(true);
    const g = stats.brains.models.find((m: any) => m.model === 'gemma-4-26b-a4b-it');
    expect(g.callsToday).toBe(1);
    expect(g.quotaLeft).toBe(Math.floor(14_400 * 0.8) - 1);
    const big = stats.brains.models.find((m: any) => m.model === 'gemini-3.8-flash');
    expect(big.state).toBe('cooldown');
    expect(big.recentErrors[0].status).toBe(429);
    expect(JSON.stringify(stats)).not.toContain('"k"');
    const st = JSON.parse((await app.inject({ url: '/api/resident' })).body);
    expect(st.brain).toBe('gemma-4-26b-a4b-it');
    await app.close();
  });
});

describe('router: a call has an overall deadline', () => {
  it('stops walking down a slow chain once the time budget for the call is used up, and falls to instinct', async () => {
    const t = rig(plan({ chains: { ...plan().chains, routine: ['a1', 'a2', 'b1'] } }));
    // each failure "takes" 12 s of the fake clock, so after two the 18 s routine budget is spent
    const orig = (t.llm as any).provider.call.bind((t.llm as any).provider);
    (t.llm as any).provider.call = async (c: any) => { t.clock.t += 12_000; return orig(c); };
    const script = { a1: () => new ApiError(503, 'boom'), a2: () => new ApiError(503, 'boom'), b1: () => ({ ok: true }) } as any;
    const t2 = rig(plan({ chains: { ...plan().chains, routine: ['a1', 'a2', 'b1'] } }), script);
    const p2 = (t2.llm as any).provider; const o2 = p2.call.bind(p2); p2.call = async (c: any) => { t2.clock.t += 12_000; return o2(c); };
    const r = await t2.llm.call(req());
    expect(r.mocked).toBe(true);
    expect(used(t2.seen)).toEqual(['a1', 'a2']); // b1 was never asked: the deadline was already spent
    void t;
  });
});
