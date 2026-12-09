import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { loadConfig } from '../src/config';
import { createLLM } from '../src/llm/index';
import { AnthropicLLM, extractJson } from '../src/llm/anthropic';
import { ActionSchema } from '../src/llm/schemas';
import { Rng } from '../src/util/rng';
import { TownDb } from '../src/db/db';
import { World } from '../src/sim/world';
import { runTick } from '../src/sim/engine';
import { buildDecisionContext } from '../src/agent/context';
import { makeWorld, run } from './helpers';

/**
 * A fake Anthropic Messages API on localhost: no network, no key, no spend. It lets the REAL provider code
 * (SDK call, JSON extraction, usage accounting, repair, back-off, fallback) run inside a whole simulation.
 */
let server: http.Server;
let base = '';
const seen: Array<{ model: string; key: string; maxTokens: number; prompt: string }> = [];
let mode: 'good' | 'fenced' | 'garbage' | 'rate-limit' | 'think-only' = 'good';

beforeAll(async () => {
  server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => (body += c));
    req.on('end', () => {
      const j = JSON.parse(body || '{}');
      seen.push({ model: j.model, key: String(req.headers['x-api-key']), maxTokens: j.max_tokens, prompt: String(j.messages?.[0]?.content ?? '') });
      const reply = (text: string, status = 200) => {
        res.writeHead(status, { 'content-type': 'application/json' });
        res.end(JSON.stringify(status === 200 ? { id: 'msg_1', type: 'message', role: 'assistant', model: j.model, content: [{ type: 'text', text }], stop_reason: 'end_turn', usage: { input_tokens: 1200, output_tokens: 80 } } : { type: 'error', error: { type: 'rate_limit_error', message: 'slow down' } }));
      };
      if (mode === 'rate-limit') return reply('', 429);
      if (mode === 'garbage') return reply('I am sorry, I cannot do JSON today.');
      if (mode === 'fenced') return reply('Sure!\n```json\n{"action":"think","text":"A quiet thought."}\n```');
      if (mode === 'think-only') return reply('{"action":"think","text":"Just thinking."}');
      return reply('{"action":"think","text":"Hmm."}');
    });
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  process.env.ANTHROPIC_BASE_URL = base;
  // a realistic decision context for the mock fallback to chew on
  const { w } = makeWorld({ seed: 2 });
  await run(w, 40);
  ctx = buildDecisionContext(w, w.chars[0]);
});
afterAll(async () => {
  delete process.env.ANTHROPIC_BASE_URL;
  await new Promise((r) => server.close(r));
});

const cfgFor = (extra: Record<string, string> = {}) => loadConfig({ DB_PATH: ':memory:', LLM_PROVIDER: 'anthropic', ANTHROPIC_API_KEY: 'sk-test-not-real', DAILY_CALL_CAP: '40', ...extra } as any);
let ctx: any = null;
const req = (over: any = {}) => ({ kind: 'decide' as const, system: 'sys', prompt: 'What now?', context: ctx, schema: ActionSchema, ...over });

describe('Anthropic provider against a fake API', () => {
  it('extracts JSON from chatty or fenced replies', () => {
    expect(extractJson('Sure!\n```json\n{"a":1}\n```')).toEqual({ a: 1 });
    expect(extractJson('here you go {"a": {"b": 2}} thanks')).toEqual({ a: { b: 2 } });
    expect(() => extractJson('no json here')).toThrow();
  });

  it('sends the key, picks the cheap model for everyday calls and the smart one when asked, and counts usage', async () => {
    mode = 'good';
    seen.length = 0;
    const cfg = cfgFor({ TOWN_MODEL: 'cheap-model', TOWN_MODEL_SMART: 'smart-model' });
    const llm = createLLM(cfg);
    expect(llm.stats.provider).toBe('anthropic');
    const rng = new Rng(1);
    expect(await llm.call(req(), rng)).toMatchObject({ action: 'think', text: 'Hmm.' });
    await llm.call(req({ kind: 'reflect', smart: true }), rng);
    expect(seen.map((s) => s.model)).toEqual(['cheap-model', 'smart-model']);
    expect(seen.every((s) => s.key === 'sk-test-not-real')).toBe(true);
    expect(seen[0].prompt).toContain('What now?');
    expect(llm.stats.realCalls).toBe(2);
    expect(llm.stats.tokensIn).toBe(2400);
    expect(llm.stats.costUsd).toBeGreaterThan(0);
    expect(llm.stats.fallbacks).toBe(0);
  });

  it('fenced JSON works; garbage gets one repair attempt and then falls back to the mock', async () => {
    mode = 'fenced';
    const llm = createLLM(cfgFor());
    expect(await llm.call(req(), new Rng(2))).toMatchObject({ text: 'A quiet thought.' });
    mode = 'garbage';
    seen.length = 0;
    const out = await llm.call(req(), new Rng(3));
    expect(ActionSchema.safeParse(out).success).toBe(true); // a valid mock decision came back instead
    expect(llm.stats.fallbacks).toBe(1);
    expect(llm.stats.apiErrors).toBeGreaterThanOrEqual(1);
  });

  it('a 429 backs off: the API is left alone for a while and the town keeps going on the mock', async () => {
    mode = 'rate-limit';
    seen.length = 0;
    const llm = createLLM(cfgFor());
    const rng = new Rng(4);
    for (let i = 0; i < 6; i++) await llm.call(req(), rng);
    expect(seen.length).toBeLessThanOrEqual(2); // first call (+ one SDK retry), then silence
    expect(llm.stats.backoffUntil).toBeGreaterThan(Date.now());
    expect(llm.stats.lastError).toBeTruthy();
    expect(llm.stats.mockCalls).toBeGreaterThanOrEqual(5);
  }, 30000);

  it('a whole simulated day on the "live" path: bounded calls, no crashes, mock fills the gaps', async () => {
    mode = 'think-only';
    seen.length = 0;
    const cfg = cfgFor({ DAILY_CALL_CAP: '60', TOWN_SEED: '5' });
    const db = new TownDb(':memory:');
    const llm = createLLM(cfg);
    const w = World.create(cfg, db, llm);
    for (let i = 0; i < 288; i++) await runTick(w);
    expect(llm.stats.realCalls).toBe(60); // the daily cap held
    expect(llm.stats.capHit).toBe(true);
    expect(seen.length).toBeLessThanOrEqual(70);
    expect(llm.stats.mockCalls).toBeGreaterThan(100); // everything past the cap ran on the mock
    expect(w.chars.every((c) => Number.isFinite(c.needs.energy))).toBe(true);
    // direct provider use works too
    const direct = new AnthropicLLM(cfg);
    expect((await direct.complete(req(), new Rng(9))).usage?.tokensIn).toBe(1200);
  }, 120000);
});
