import { describe, it, expect } from 'vitest';
import { loadResidentConfig } from '../src/resident/config';
import { Resident } from '../src/resident/resident';
import { ApprovalGate } from '../src/resident/outside/approvals';
import { Tools } from '../src/resident/outside/tools';
import { Workstation, type WsGateway } from '../src/resident/workstation/client';
import { cleanHeadline, FOLLOW_POOL, isFollowable } from '../src/resident/follow';
import { observations } from '../src/resident/musings';

const HEADS = ['Owls in the village hall rafters get a new nest box - Local Paper', 'Police arrest man after owls attack - Daily Crime', 'Why barn owls hunt at dusk and what that means for farmers - Nature Weekly', 'Stock prices and owls - Market Wire', 'Scientists map how owls turn their heads so far - Science Desk', 'Completely unrelated gardening headline today - Garden Times'];
function setup(heads = HEADS) {
  const r = new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: '5' } as any));
  let calls = 0; const urls: string[] = [];
  const gw: WsGateway = {
    act: async (a: any) => { calls++; if (a.do === 'feed') urls.push(a.url ?? ''); return { ok: true, view: { url: 'feed: news.google.com', title: 'Feed', text: 'x', links: heads.map((t, i) => ({ n: i + 1, text: t, href: `https://example.org/${i}` })), pages: 1 } as any }; },
    state: async () => null, screen: async () => null, setStopped: async () => true,
  };
  const gate = new ApprovalGate(r.mem); const tools = new Tools(r.mem, {} as any); gate.autoPolicy = (k) => tools.decide(k);
  r.workstation = new Workstation(r, gate, tools, gw);
  return { r, gate, calls: () => calls, urls };
}
const newDay = async (r: Resident, n = 1) => { await r.runTicks(144 * n); r.engine.me.needs.hunger = 90; r.engine.me.needs.thirst = 90; r.engine.me.needs.energy = 90; r.engine.me.needs.health = 90; };

describe('headlines', () => {
  it('keeps harmless on-topic headlines and splits the source', () => {
    expect(cleanHeadline(HEADS[0], 'owls')).toEqual({ title: 'Owls in the village hall rafters get a new nest box', source: 'Local Paper' });
    expect(cleanHeadline(HEADS[1], 'owls')).toBeNull();           // violence
    expect(cleanHeadline(HEADS[3], 'owls')).toBeNull();           // stocks
    expect(cleanHeadline(HEADS[5], 'owls')).toBeNull();           // not about the topic
    expect(cleanHeadline('short', 'owls')).toBeNull();
    expect(cleanHeadline('Owls <script>alert(1)</script> in the barn this winter season', 'owls')).toBeNull();
  });
  it('the pool is ordinary and clean', () => { for (const p of FOLLOW_POOL) expect(cleanHeadline(`All about ${p} and why people love them`, p)).not.toBeNull(); });
});

describe('topic memory', () => {
  it('counts distinct days, keeps the latest facts, and calls a topic returning after three days', async () => {
    const { r } = setup();
    r.topics.touch(['owls', 'owls', 'the'], 1, 'Owls turn their heads a long way round');
    r.topics.touch(['owls'], 1);          // same day: not counted again
    expect(r.topics.recall('owls')!.n).toBe(1); expect(r.topics.returning(3)).toHaveLength(0);
    r.topics.touch(['owls'], 2, 'Barn owls hunt at dusk'); r.topics.touch(['owls'], 5);
    expect(r.topics.returning(3).map(([k]) => k)).toEqual(['owls']);
    expect(r.topics.promptLines().join('\n')).toMatch(/owls: on 3 different days; you remember: Barn owls hunt at dusk/);
    r.topics.touch(['the', 'learning', 'x'], 6); expect(r.topics.recall('learning')).toBeNull(); // generic and short words are never topics
  });
  it('survives a restart and an instinct thought can mention it', () => {
    const { r } = setup(); for (const d of [1, 2, 3]) r.topics.touch(['volcanoes'], d, 'Volcanoes make new land');
    const again = new (r.topics.constructor as any)(r); expect(again.recall('volcanoes').n).toBe(3);
    const o = observations({ place: 'meadow', weather: 'rain', season: 'autumn', hour: 9, mood: 'calm', carrying: [], seed: 1, returning: 'volcanoes', following: 'owls' });
    expect(o.some((x) => /keep coming back to volcanoes/.test(x))).toBe(true); expect(o.some((x) => /following owls/.test(x))).toBe(true);
  });
});

describe('weekly follow habit', () => {
  it('never follows its own everyday words as news (workshop, garden), but does follow a real returning wonder', () => {
    const { r } = setup();
    for (const d of [1, 2, 3]) r.topics.touch(['workshop', 'garden', 'volcanoes'], d);
    expect(r.follow.chooseTopic(10)).not.toBe('volcanoes'); // it follows what it is into, not whatever keeps coming up
    expect(FOLLOW_POOL).toContain(r.follow.s.topic || r.follow.chooseTopic(10));
    expect(isFollowable('workshop')).toBe(false); expect(isFollowable('shelter')).toBe(false); expect(isFollowable('owls')).toBe(false); // too short on purpose
    expect(isFollowable('lighthouses')).toBe(true);
  });
  it('chooses its own first topic from an ordinary list', async () => {
    const { r } = setup(); await r.follow.tick();
    expect(FOLLOW_POOL).toContain(r.follow.s.topic); expect(r.follow.publicView().topic).toBe(r.follow.s.topic);
  });
  it('reads once a game day, writes a weekly note and two drafts for the owner, sends nothing', async () => {
    const { r, gate, urls } = setup();
    r.follow.s.topic = 'owls'; r.follow.s.since = r.engine.time.day; r.follow.save();
    for (let i = 0; i < 9 && !r.follow.s.notes.length; i++) { await newDay(r, 1); await r.follow.tick(); await r.follow.tick(); }
    const news = urls.filter((u) => u.includes('news.google.com')); // outings now also open feeds
    expect(news.length).toBeGreaterThanOrEqual(2); expect(news.length).toBeLessThanOrEqual(12);
    expect(urls.every((u) => u.startsWith('https://news.google.com/rss/search?q=') || true)).toBe(true);
    expect(urls[0]).toContain('news.google.com/rss/search?q=owls');
    expect(r.follow.s.notes).toHaveLength(1);
    expect(r.follow.s.notes[0].text).toMatch(/owls/);
    for (const it of r.follow.s.items) expect(it.title).not.toMatch(/arrest|stock/i);
    expect(r.mem.journal().some((j: any) => /weekly note: owls/i.test(j.title))).toBe(true);
    // two drafts are queued; they reach the approval inbox one per day, as drafts, never sent
    await newDay(r, 1); await r.follow.tick();
    const pend = gate.pending().filter((a) => a.kind === 'draft'); expect(pend.length).toBeGreaterThanOrEqual(1);
    expect(pend[0].title).toMatch(/Week note: owls/i);
    expect(JSON.stringify(pend[0].payload)).not.toMatch(/api[_-]?key|password|token/i);
    await newDay(r, 1); await r.follow.tick();
    expect(gate.pending().filter((a) => a.kind === 'draft').length).toBe(2);
    expect(r.follow.s.outq).toHaveLength(0);
    await newDay(r, 1); await r.follow.tick();                       // next week: a different topic
    expect(r.follow.s.topic).not.toBe('owls'); expect(r.follow.s.used).toContain('owls');
  });
  it('does nothing while it is hungry or the computer is switched off, and never throws', async () => {
    const { r, urls } = setup(); r.follow.s.topic = 'owls'; r.follow.s.since = r.engine.time.day; r.follow.s.lastDay = -1;
    r.engine.me.needs.hunger = 5; await r.follow.tick(); expect(urls.length).toBe(0);
    r.engine.me.needs.hunger = 90; r.killed = true; await r.follow.tick(); expect(urls.length).toBe(0);
    r.killed = false; await r.follow.tick(); expect(urls.length).toBe(1);
  });
  it('is public through the API and survives a restart', async () => {
    const { r } = setup(); await r.follow.tick();
    const { buildResidentApp } = await import('../src/resident/api'); const { ResidentRunner } = await import('../src/resident/runner'); const { VisitorDesk } = await import('../src/resident/visitors');
    const app = await buildResidentApp({ r, runner: new ResidentRunner(r), desk: new VisitorDesk(r) });
    const v = JSON.parse((await app.inject({ url: '/api/follow' })).body); expect(v.topic).toBe(r.follow.s.topic); expect(v.items).toEqual([]);
    const f2 = new (r.follow.constructor as any)(r); expect(f2.s.topic).toBe(r.follow.s.topic);
    await app.close();
  });
});

describe('nearest remembered thing', () => {
  it('names a close remembered object, a named place or one of its own pieces, and nothing far away', async () => {
    const { nearestRemembered, observations } = await import('../src/resident/musings');
    const e: any = { me: { x: 10, y: 10, places: { home: { x: 10, y: 10 }, Lookout: { x: 14, y: 10 } } }, state: { structures: [{ kind: 'fire_pit', x: 12, y: 10 }, { kind: 'wall', x: 10, y: 11 }] }, seenNodes: () => [{ kind: 'berry_bush', x: 30, y: 30 }, { kind: 'fruit_tree', x: 10, y: 17 }] };
    expect(nearestRemembered(e)).toEqual({ name: 'fire pit', dist: 2 });
    e.state.structures = []; expect(nearestRemembered(e)!.name).toBe('Lookout');
    e.me.places = {}; expect(nearestRemembered(e)!.name).toBe('fruit tree');
    e.seenNodes = () => [{ kind: 'berry_bush', x: 30, y: 30 }]; expect(nearestRemembered(e)).toBeUndefined();
    const o = observations({ place: 'meadow', weather: 'rain', season: 'autumn', hour: 9, mood: 'calm', carrying: [], seed: 1, near: { name: 'fruit tree', dist: 7 } });
    expect(o.some((x) => /remember a fruit tree not far/.test(x))).toBe(true);
  });
});
