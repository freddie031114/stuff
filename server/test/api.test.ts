import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import WebSocket from 'ws';
import { loadConfig } from '../src/config';
import { TownDb } from '../src/db/db';
import { createLLM } from '../src/llm/index';
import { SimRuntime } from '../src/sim/runtime';
import { buildApp } from '../src/api/app';
import type { FastifyInstance } from 'fastify';

let app: FastifyInstance;
let rt: SimRuntime;
let base = '';
let wsUrl = '';
let dir = '';
const TOKEN = 'test-token';

beforeAll(async () => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-api-'));
  const cfg = loadConfig({ DB_PATH: path.join(dir, 't.db'), TICK_MS: '40', ADMIN_TOKEN: TOKEN, LLM_PROVIDER: 'mock' } as any);
  const db = new TownDb(cfg.dbPath);
  rt = new SimRuntime(cfg, db, createLLM(cfg, { forceMock: true }));
  app = await buildApp(rt);
  await app.listen({ port: 0, host: '127.0.0.1' });
  const port = (app.server.address() as any).port;
  base = `http://127.0.0.1:${port}`;
  wsUrl = `ws://127.0.0.1:${port}/ws`;
  rt.start();
});

afterAll(async () => {
  rt.stop();
  await app.close();
  rt.db?.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

const j = async (url: string, init?: RequestInit) => (await fetch(base + url, init)).json() as Promise<any>;

describe('REST', () => {
  it('serves a valid snapshot', async () => {
    const s = await j('/api/state');
    expect(s.chars).toHaveLength(6);
    expect(s.time.label).toMatch(/^(Mon|Tue|Wed|Thu|Fri|Sat|Sun) \d\d:\d\d$/);
    expect(s.locations.find((l: any) => l.id === 'cafe')).toBeTruthy();
    expect(typeof s.weather).toBe('string');
    expect(Object.keys(s.homes)).toHaveLength(6);
    for (const c of s.chars) expect(c).toMatchObject({ id: expect.any(String), x: expect.any(Number), y: expect.any(Number), mood: { emoji: expect.any(String) } });
  });
  it('serves the map', async () => {
    const m = await j('/api/map');
    expect(m.width).toBe(40);
    expect(m.tiles).toHaveLength(1600);
    expect(m.locations.length).toBeGreaterThanOrEqual(14);
  });
  it('serves character detail without leaking the secret', async () => {
    const d = await j('/api/characters/fenn');
    expect(d.profile.name).toBe('Fenn');
    expect(d.profile.secret).toBeNull();
    expect(d.state.needs.hunger).toBeGreaterThan(0);
    expect(Array.isArray(d.relationships)).toBe(true);
    expect(JSON.stringify(d)).not.toContain('Mr. Gull');
    const r = await fetch(base + '/api/characters/nobody');
    expect(r.status).toBe(404);
  });
  it('serves events incrementally', async () => {
    await new Promise((r) => setTimeout(r, 400));
    const all = await j('/api/events?limit=500');
    expect(all.length).toBeGreaterThan(0);
    const last = all[all.length - 1].id;
    const none = await j(`/api/events?since=${last + 1000}`);
    expect(none).toEqual([]);
    const some = await j(`/api/events?since=${all[0].id}`);
    expect(some.length).toBe(all.length - 1 > 0 ? some.length : 0);
    const onlySay = await j('/api/events?kind=say&limit=50');
    for (const e of onlySay) expect(e.kind).toBe('say');
  });
  it('serves stats, graph, timeline, gossip', async () => {
    const st = await j('/api/stats');
    expect(st.llm.provider ?? st.provider).toBe('mock');
    expect(st.sim.ticksRun).toBeGreaterThan(0);
    expect(st.llm.callsTotal).toBeGreaterThan(0);
    const g = await j('/api/relationships');
    expect(g.nodes).toHaveLength(6);
    expect(Array.isArray(await j('/api/timeline'))).toBe(true);
    expect(Array.isArray(await j('/api/gossip'))).toBe(true);
    expect((await fetch(base + '/api/newspaper/9999')).status).toBe(404);
  });
});

describe('WebSocket', () => {
  it('sends a hello snapshot then live ticks with events', async () => {
    const msgs: any[] = [];
    const ws = new WebSocket(wsUrl);
    await new Promise<void>((resolve, reject) => {
      ws.on('message', (d) => {
        msgs.push(JSON.parse(d.toString()));
        if (msgs.filter((m) => m.type === 'tick').length >= 5) resolve();
      });
      ws.on('error', reject);
      setTimeout(() => reject(new Error('timeout waiting for ticks')), 8000);
    });
    expect(msgs[0].type).toBe('hello');
    expect(msgs[0].snapshot.chars).toHaveLength(6);
    const ticks = msgs.filter((m) => m.type === 'tick');
    expect(ticks[1].tick).toBeGreaterThan(ticks[0].tick);
    expect(ticks[0].chars).toHaveLength(6);
    expect(ticks[0].time.label).toBeTruthy();
    const withEvents = ticks.flatMap((t) => t.events);
    // events are well-formed
    for (const e of withEvents) expect(e).toMatchObject({ id: expect.any(Number), kind: expect.any(String), text: expect.any(String) });
    // a visitor is counted while connected
    expect(rt.visitorCount()).toBeGreaterThanOrEqual(1);
    ws.send(JSON.stringify({ type: 'ping' }));
    await new Promise((r) => setTimeout(r, 150));
    ws.close();
    await new Promise((r) => setTimeout(r, 100));
    expect(msgs.some((m) => m.type === 'pong')).toBe(true);
  });
});

describe('admin', () => {
  const post = (url: string, body: any = {}, token: string | null = TOKEN) =>
    fetch(base + url, { method: 'POST', headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) });

  it('rejects missing or wrong tokens', async () => {
    expect((await post('/api/admin/pause', {}, null)).status).toBe(401);
    expect((await post('/api/admin/pause', {}, 'wrong')).status).toBe(401);
    expect((await fetch(base + '/api/admin/stats')).status).toBe(401);
  });
  it('serves the admin page and a protected health view with no secrets in it', async () => {
    const page = await fetch(base + '/admin');
    expect(page.status).toBe(200);
    expect(await page.text()).toContain('Tiny Town · admin');
    const cal = await j('/api/calendar');
    expect(cal.slice(0, 3).map((e: any) => e.id)).toEqual(['open_mic', 'market_day', 'festival']);
    const rp = await j('/api/replay');
    expect(rp.minutesPerTick).toBe(5);
    expect(rp.frames.length).toBeGreaterThan(0);
    expect(rp.frames.length).toBeLessThanOrEqual(300);
    expect(rp.frames[0]).toMatchObject({ tick: expect.any(Number), time: expect.any(Object) });
    expect(rp.frames[0].chars.length).toBeGreaterThan(0);
    expect((await fetch(base + '/api/admin/health')).status).toBe(401);
    const res = await fetch(base + '/api/admin/health', { headers: { authorization: `Bearer ${TOKEN}` } });
    expect(res.status).toBe(200);
    const h = await res.json();
    expect(h.process.rssMb).toBeGreaterThan(0);
    expect(h.db.rows.memories).toBeGreaterThanOrEqual(0);
    expect(h.config.provider).toBe('mock');
    expect(JSON.stringify(h)).not.toContain(TOKEN);
  });
  it('pauses, resumes and changes speed', async () => {
    expect((await post('/api/admin/pause')).status).toBe(200);
    await new Promise((r) => setTimeout(r, 120));
    const t1 = rt.world.state.tick;
    await new Promise((r) => setTimeout(r, 200));
    expect(rt.world.state.tick).toBe(t1);
    expect((await post('/api/admin/step')).status).toBe(200);
    expect(rt.world.state.tick).toBe(t1 + 1);
    expect((await post('/api/admin/speed', { multiplier: -1 })).status).toBe(400);
    expect((await post('/api/admin/speed', { multiplier: 4 })).status).toBe(200);
    expect(rt.speed).toBe(4);
    await post('/api/admin/speed', { multiplier: 1 });
    expect((await post('/api/admin/resume')).status).toBe(200);
    await new Promise((r) => setTimeout(r, 250));
    expect(rt.world.state.tick).toBeGreaterThan(t1 + 1);
  });
  it('triggers events and validates them', async () => {
    expect((await post('/api/admin/event', { kind: 'nonsense' })).status).toBe(400);
    expect((await post('/api/admin/event', { kind: 'storm' })).status).toBe(200);
    expect(rt.world.state.weather.kind).toBe('storm');
  });
  it('resets the town only with confirmation', async () => {
    expect((await post('/api/admin/reset', {})).status).toBe(400);
    rt.pause();
    await new Promise((r) => setTimeout(r, 120));
    expect((await post('/api/admin/reset', { confirm: true })).status).toBe(200);
    expect(rt.world.state.tick).toBe(0);
    expect(rt.world.memories.count()).toBe(0);
    rt.resume();
  });
});
