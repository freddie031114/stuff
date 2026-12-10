import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { Resident } from '../src/resident/resident';
import { ResidentRunner } from '../src/resident/runner';
import { VisitorDesk } from '../src/resident/visitors';
import { buildResidentApp } from '../src/resident/api';
import { loadResidentConfig } from '../src/resident/config';
import { Alerts } from '../src/resident/alerts';
import { Interact } from '../src/resident/interact';
import { esc } from '../src/resident/story';
import type { FastifyInstance } from 'fastify';

let app: FastifyInstance, r: Resident;
beforeAll(async () => {
  r = new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: '11' } as any));
  await r.runTicks(144 * 12);
  app = await buildResidentApp({ r, runner: new ResidentRunner(r), desk: new VisitorDesk(r) });
});
afterAll(async () => { await app.close(); });
const get = async (url: string) => JSON.parse((await app.inject({ url })).body);

describe('watching experience API', () => {
  it('writes a story feed from highlights, a recap with jump targets, and replayable moments', async () => {
    const feed = await get('/api/feed?days=14');
    expect(feed.length).toBeGreaterThan(5);
    expect(feed[0].text).toMatch(/\./);
    expect(feed.some((d: any) => d.items.length > 0)).toBe(true);
    const rc = await get('/api/recap?since=0');
    expect(rc.summary).toMatch(/While you were away/);
    expect(rc.highlights.length).toBeGreaterThan(0);
    const m = await get(`/api/moment/${rc.highlights[0].id}`);
    expect(Array.isArray(m.trail)).toBe(true);
    expect(typeof m.x).toBe('number');
  });
  it('shows the mind transparently but never the private notes', async () => {
    const mind = await get('/api/mind');
    expect(mind.thoughts.length).toBeGreaterThan(0);
    expect(JSON.stringify(mind)).not.toMatch(/private/i);
    const priv = r.mem.journal({ kind: 'private', limit: 1 })[0];
    expect(priv).toBeTruthy();
    const pub = JSON.stringify(await get('/api/journal?limit=300')) + JSON.stringify(await get('/api/blog')) + (await app.inject({ url: '/blog' })).body;
    expect(pub).not.toContain(priv.text);
  });
  it('serves an escaped, AI-disclosed blog page and RSS', async () => {
    r.mem.addJournal({ day: 5, tick: 1, kind: 'reflection', title: '<script>alert(1)</script>', text: 'x < y & "z"' });
    const html = (await app.inject({ url: '/blog' })).body;
    expect(html).toMatch(/an <b>AI<\/b>/);
    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;');
    expect((await app.inject({ url: '/blog.rss' })).headers['content-type']).toMatch(/rss/);
    expect(esc('<&>')).toBe('&lt;&amp;&gt;');
  });
  it('nudges and polls take buttons only, rate-limit, and a vote becomes a suggestion', async () => {
    let t = 1_000_000; const ix = new Interact(r, () => t);
    expect(ix.nudge('cheer', 'a').ok).toBe(true);
    expect(ix.nudge('cheer', 'a').ok).toBe(false);
    expect(ix.nudge('<b>hi</b>', 'b').ok).toBe(false);
    expect(ix.promptLines().join(' ')).toMatch(/PRESSED BUTTONS/);
    ix.s.nextPollDay = 0; (ix as any).s.poll = null; r.interact = ix; r.engine.me.name ??= 'Tester';
    for (let i = 0; i < 12 && !ix.s.poll; i++) { r.engine.state.tick += 12 - (r.engine.state.tick % 12); ix.tick(); }
    expect(ix.s.poll).toBeTruthy();
    const opt = ix.s.poll!.options[0].id;
    expect(ix.vote(opt, 'u1').ok).toBe(true);
    expect(ix.vote(opt, 'u1').ok).toBe(false);
    expect(ix.vote('nope', 'u2').ok).toBe(false);
    t += 21 * 60_000; ix.tick();
    expect(ix.s.poll).toBeNull();
    expect(ix.s.decided?.optionId).toBe(opt);
    expect(ix.promptLines().join(' ')).toMatch(/WATCHERS VOTED/);
  });
});

describe('ntfy alerts', () => {
  it('are off without a topic, and send only public highlight text above the threshold, rate-limited', async () => {
    expect(Alerts.fromEnv(r, {} as any).enabled).toBe(false);
    const sent: any[] = []; let now = 5_000_000;
    const a = new Alerts(r, { topic: 'secret-topic', server: 'http://ntfy.test', minIntensity: 8, now: () => now, fetchImpl: (async (_u: any, init: any) => { sent.push(JSON.parse(init.body)); return { ok: true } as any; }) as any });
    await a.onMoment({ id: 1, tick: 1, day: 1, label: 'x', kind: 'sky', title: 'low', text: 'meh', x: 0, y: 0, intensity: 5, mood: '', trail: [] });
    await a.onMoment({ id: 2, tick: 2, day: 1, label: 'x', kind: 'sky', title: 'An aurora', text: 'Ribbons of green.', x: 0, y: 0, intensity: 9, mood: '', trail: [] });
    await a.onMoment({ id: 3, tick: 3, day: 1, label: 'x', kind: 'sky', title: 'Another', text: 'again', x: 0, y: 0, intensity: 9, mood: '', trail: [] });
    expect(sent).toHaveLength(1);
    expect(sent[0].message).toBe('Ribbons of green.');
    expect(sent[0].topic).toBe('secret-topic');
    now += 25 * 60_000; await a.onMoment({ id: 4, tick: 4, day: 1, label: 'x', kind: 'sky', title: 'Later', text: 'ok', x: 0, y: 0, intensity: 9, mood: '', trail: [] });
    expect(sent).toHaveLength(2);
  });
});

describe('privacy of the public views', () => {
  it('never exposes visitor ids or private notes through /api/life or /api/mind', async () => {
    r.mem.touchVisitor('vSECRETID123', 'Sam', 3, { familiarity: 3, warmth: 5 });
    r.inner.addPrivateNote(3, 'My private worry about the winter.');
    const body = JSON.stringify(await get('/api/life')) + JSON.stringify(await get('/api/mind')) + JSON.stringify(await get('/api/feed'));
    expect(body).not.toContain('vSECRETID123');
    expect(body).not.toContain('private worry');
    expect(body).toContain('Sam');
  });
});
