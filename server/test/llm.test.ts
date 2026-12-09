import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { LLMService, type LLMProvider, type LLMRequest } from '../src/llm/provider.js';
import { MockLLM } from '../src/llm/mock/index.js';
import { Rng } from '../src/util/rng.js';

const schema = z.object({ ok: z.boolean() });
const req = (): LLMRequest<{ ok: boolean }> => ({ kind: 'decide', system: 's', prompt: 'p', context: {}, schema });

/** A mock whose output is trivially valid for our tiny schema. */
const fakeMock: LLMProvider = { name: 'mock', complete: async () => ({ value: { ok: true } }) };

function svc(primary: LLMProvider, now: () => number, dailyCap = 3) {
  return new LLMService({ primary, mock: fakeMock, dailyCap, priceIn: 1, priceOut: 5, now });
}

describe('LLMService safety nets', () => {
  it('falls back to the mock and backs off after an API error / 429', async () => {
    let calls = 0;
    let t = 1_000_000;
    const flaky: LLMProvider = { name: 'anthropic', complete: async () => { calls++; throw Object.assign(new Error('rate limited'), { status: 429 }); } };
    const s = svc(flaky, () => t);
    const rng = new Rng(1);
    expect(await s.call(req(), rng)).toEqual({ ok: true });
    expect(s.stats.apiErrors).toBe(1);
    expect(s.stats.fallbacks).toBe(1);
    // during the back-off window the real API is not touched at all
    for (let i = 0; i < 5; i++) await s.call(req(), rng);
    expect(calls).toBe(1);
    // after the window it is tried again
    t += 61_000;
    await s.call(req(), rng);
    expect(calls).toBe(2);
  });

  it('enforces the daily cap, then resets on a new day', async () => {
    let calls = 0;
    let t = Date.UTC(2030, 0, 1, 12);
    const ok: LLMProvider = { name: 'anthropic', complete: async () => { calls++; return { value: { ok: true }, usage: { tokensIn: 1000, tokensOut: 200, model: 'm' } }; } };
    const s = svc(ok, () => t, 3);
    const audit: any[] = [];
    s.recorder = (r) => audit.push(r);
    const rng = new Rng(2);
    for (let i = 0; i < 10; i++) await s.call(req(), rng);
    expect(calls).toBe(3);
    expect(s.stats.capHit).toBe(true);
    expect(s.stats.costUsd).toBeGreaterThan(0);
    expect(audit).toHaveLength(3);
    expect(audit[0]).toMatchObject({ kind: 'decide', tokensIn: 1000, tokensOut: 200 });
    t += 24 * 3600 * 1000;
    await s.call(req(), rng);
    expect(calls).toBe(4);
    expect(s.stats.capHit).toBe(false);
  });

  it('repairs once, then falls back when the model keeps returning garbage', async () => {
    let calls = 0;
    const bad: LLMProvider = { name: 'anthropic', complete: async () => { calls++; return { value: { nope: 1 } }; } };
    const s = svc(bad, () => 5);
    expect(await s.call(req(), new Rng(3))).toEqual({ ok: true });
    expect(calls).toBe(2);
    expect(s.stats.validationErrors).toBe(2);
    expect(s.stats.fallbacks).toBe(1);
  });

  it('a pure mock service never reports real calls or cost', async () => {
    const s = new LLMService({ primary: new MockLLM(), mock: new MockLLM(), dailyCap: 1, priceIn: 1, priceOut: 5 });
    expect(s.isMock).toBe(true);
    expect(s.stats.costUsd).toBe(0);
    expect(s.stats.realCalls).toBe(0);
  });
});
