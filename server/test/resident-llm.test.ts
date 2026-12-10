import { describe, it, expect, afterEach } from 'vitest';
import http from 'node:http';
import { z } from 'zod';
import { loadResidentConfig } from '../src/resident/config';
import { MindLLM } from '../src/resident/llm';

const Out = z.object({ ok: z.boolean() });
let srv: http.Server | null = null;
afterEach(() => { srv?.close(); srv = null; });

async function fake(handler: (req: any, res: http.ServerResponse) => void) {
  const seen: any[] = [];
  srv = http.createServer((q, r) => {
    let b = '';
    q.on('data', (c) => (b += c));
    q.on('end', () => { const j = b ? JSON.parse(b) : {}; seen.push({ url: q.url, headers: q.headers, body: j }); handler({ url: q.url, body: j }, r); });
  });
  await new Promise<void>((ok) => srv!.listen(0, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${(srv!.address() as any).port}`, seen };
}
const anthropicReply = (text: string, i = 1000, o = 100, cached = 0) => JSON.stringify({ content: [{ type: 'text', text }], usage: { input_tokens: i, output_tokens: o, cache_read_input_tokens: cached } });
const mockFn = () => ({ ok: true });
const req = (stable = 'STABLE', dynamic = 'dyn', role: any = 'routine') => ({ role, kind: 'turn', stable, dynamic, schema: Out, mock: mockFn });

describe('resident model layer', () => {
  it('is mock by default and never needs a key', async () => {
    const llm = new MindLLM(loadResidentConfig({} as any));
    const r = await llm.call(req());
    expect(r).toEqual({ value: { ok: true }, mocked: true });
    expect(llm.stats.provider).toBe('mock');
    expect(llm.stats.costTodayUsd).toBe(0);
  });

  it('falls back to mock with a clear note when provider has no key', () => {
    const llm = new MindLLM(loadResidentConfig({ RESIDENT_PROVIDER: 'anthropic' } as any));
    expect(llm.live).toBe(false);
    expect(llm.stats.lastError).toMatch(/no API key/);
  });

  it('uses a separate model per role, caches the stable prefix, and accounts tokens and cost', async () => {
    const f = await fake((_q, r) => r.end(anthropicReply('{"ok":true}', 2000, 100, 1500)));
    const cfg = loadResidentConfig({ RESIDENT_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'k', ANTHROPIC_BASE_URL: f.url } as any);
    const llm = new MindLLM(cfg);
    await llm.call(req('S', 'd', 'routine'));
    await llm.call(req('S', 'd', 'revision'));
    expect(f.seen[0].body.model).toBe('claude-haiku-5-5');
    expect(f.seen[1].body.model).toBe('claude-sonnet-5-5');
    expect(f.seen[0].body.system[0].cache_control).toEqual({ type: 'ephemeral' });
    expect(f.seen[0].body.system[0].text).toBe('S');
    expect(f.seen[0].headers['x-api-key']).toBe('k');
    // haiku: 500 fresh in * 0.1 + 1500 cached * 0.01 + 100 out * 0.5, per million
    const expected = (500 * 0.1 + 1500 * 0.01 + 100 * 0.5) / 1e6;
    expect(llm.stats.costTotalUsd).toBeGreaterThan(expected);
    expect(llm.stats.cachedIn).toBe(3000);
    expect(llm.stats.byRole).toEqual({ routine: 1, revision: 1 });
  });

  it('applies the long-prompt multiplier and honours an edited price table', () => {
    const llm = new MindLLM(loadResidentConfig({ RESIDENT_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'k', RESIDENT_PRICES_JSON: '{"my-model":{"in":10,"out":20,"cached":1}}' } as any));
    const small = llm.costOf({ model: 'claude-haiku-5-5', tokensIn: 1000, tokensOut: 0, cachedIn: 0 });
    const big = llm.costOf({ model: 'claude-haiku-5-5', tokensIn: 200_000, tokensOut: 0, cachedIn: 0 });
    expect(big / 200_000).toBeCloseTo((small / 1000) * 5, 8);
    expect(llm.costOf({ model: 'my-model', tokensIn: 1e6, tokensOut: 1e6, cachedIn: 0 })).toBeCloseTo(30, 6);
  });

  it('works with Gemini and reads its usage fields', async () => {
    const f = await fake((_q, r) => r.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"ok":true}' }] } }], usageMetadata: { promptTokenCount: 3000, candidatesTokenCount: 50, thoughtsTokenCount: 20, cachedContentTokenCount: 2000 } })));
    const cfg = loadResidentConfig({ RESIDENT_PROVIDER: 'gemini', GEMINI_API_KEY: 'g', GEMINI_BASE_URL: f.url, RESIDENT_MODEL_ROUTINE: 'gemini-2.5-flash-lite', RESIDENT_MODEL_REFLECT: 'gemini-2.5-flash-lite', RESIDENT_MODEL_REVISION: 'gemini-3.1-flash-lite' } as any);
    const llm = new MindLLM(cfg);
    const r = await llm.call(req());
    expect(r.mocked).toBe(false);
    expect(f.seen[0].url).toContain('gemini-2.5-flash-lite:generateContent');
    expect(f.seen[0].body.systemInstruction.parts[0].text).toBe('STABLE');
    expect(llm.stats.tokensOut).toBe(70);
    expect(llm.stats.cachedIn).toBe(2000);
  });

  it('rests when the daily budget is used up, and wakes the next day', async () => {
    let t = Date.parse('2026-01-01T10:00:00Z');
    const f = await fake((_q, r) => r.end(anthropicReply('{"ok":true}', 1_000_000, 1_000_000)));
    const cfg = loadResidentConfig({ RESIDENT_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'k', ANTHROPIC_BASE_URL: f.url, RESIDENT_DAILY_BUDGET_USD: '0.5' } as any);
    const llm = new MindLLM(cfg, { now: () => t });
    expect(llm.resting).toBe(false);
    await llm.call(req());
    expect(llm.resting).toBe(true);
    expect(llm.stats.restReason).toMatch(/budget/);
    const before = f.seen.length;
    const r = await llm.call(req());
    expect(r.mocked).toBe(true);
    expect(f.seen.length).toBe(before); // no real call while resting
    t += 24 * 3600_000;
    expect(llm.resting).toBe(false);
  });

  it('backs off on 429/5xx, rests on out-of-credit, never throws, and never stalls', async () => {
    let mode = '429';
    const f = await fake((_q, r) => {
      if (mode === '429') { r.statusCode = 429; r.end('{"error":"rate"}'); }
      else if (mode === '500') { r.statusCode = 500; r.end('boom'); }
      else if (mode === 'credit') { r.statusCode = 400; r.end('{"error":{"message":"Your credit balance is too low to access the API"}}'); }
      else r.end(anthropicReply('{"ok":true}'));
    });
    let t = 1_000_000;
    const llm = new MindLLM(loadResidentConfig({ RESIDENT_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'k', ANTHROPIC_BASE_URL: f.url } as any), { now: () => t });
    expect((await llm.call(req())).mocked).toBe(true);
    const n = f.seen.length;
    expect((await llm.call(req())).mocked).toBe(true); // within back-off: no new request
    expect(f.seen.length).toBe(n);
    t += 20 * 60_000;
    mode = 'ok';
    expect((await llm.call(req())).mocked).toBe(false);
    mode = 'credit';
    t += 1;
    await llm.call(req());
    expect(llm.resting).toBe(true);
    expect(llm.stats.restReason).toMatch(/credit/);
  });

  it('repairs invalid output once, then falls back to the mock', async () => {
    let n = 0;
    const f = await fake((_q, r) => r.end(anthropicReply(n++ === 0 ? 'not json at all' : '{"ok":true}')));
    const llm = new MindLLM(loadResidentConfig({ RESIDENT_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'k', ANTHROPIC_BASE_URL: f.url } as any));
    const r = await llm.call(req());
    expect(r.mocked).toBe(false);
    expect(f.seen.length).toBe(2);
    expect(f.seen[1].body.messages[0].content).toMatch(/not valid JSON/);
    const g = await fake((_q, r2) => r2.end(anthropicReply('{"nope":1}')));
    const llm2 = new MindLLM(loadResidentConfig({ RESIDENT_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'k', ANTHROPIC_BASE_URL: g.url } as any));
    expect((await llm2.call(req())).mocked).toBe(true);
    expect(llm2.stats.validationErrors).toBe(2);
  });

  it('trims oversized dynamic text so prompts stay far below the long-prompt tier', async () => {
    const f = await fake((_q, r) => r.end(anthropicReply('{"ok":true}')));
    const llm = new MindLLM(loadResidentConfig({ RESIDENT_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'k', ANTHROPIC_BASE_URL: f.url, RESIDENT_MAX_PROMPT_CHARS: '5000' } as any));
    await llm.call(req('S'.repeat(1000), 'x'.repeat(50_000)));
    expect(f.seen[0].body.messages[0].content.length).toBeLessThan(5200);
    expect(llm.stats.trimmed).toBe(1);
  });
});
