import { describe, it, expect } from 'vitest';
import { Resident } from '../src/resident/resident';
import { loadResidentConfig } from '../src/resident/config';
import { DEFS, present } from '../src/resident/creatures';
import { timeAt } from '../src/resident/state';
import { storyFeed } from '../src/resident/story';
import { PIECES } from '../src/resident/data';

const mk = (seed = 41) => new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: String(seed), RESIDENT_DIFFICULTY: 'gentle' } as any));
const BANNED = /\b(AI|A\.I\.|simulation|simulated|artificial|language model|the model|the server|the owner|tokens?|programme?d?)\b/;
const at = (day: number, hour: number) => Math.round(((day * 24 + hour - 6) * 60) / 10);
const def = (k: string) => DEFS.find((d) => d.kind === k)!;

describe('creatures: presence rules', () => {
  it('fireflies only on summer/autumn nights, owls and bats by night, butterflies by day in spring/summer, the mistwalker only in fog', () => {
    const noon = timeAt(at(10, 12)), night = timeAt(at(10, 23));
    expect(noon.daylight).toBeGreaterThan(0.5); expect(night.daylight).toBeLessThan(0.3);
    const summerNight = timeAt(at(8, 23)), winterNoon = timeAt(at(22, 12)), summerNoon = timeAt(at(8, 12));
    expect(summerNight.season).toBe('summer'); expect(winterNoon.season).toBe('winter');
    expect(present(def('firefly'), summerNight, 'clear', 1)).toBe(true);
    expect(present(def('firefly'), summerNoon, 'clear', 1)).toBe(false);
    expect(present(def('firefly'), timeAt(at(22, 23)), 'clear', 1)).toBe(false); // winter
    expect(present(def('butterfly'), summerNoon, 'clear', 1)).toBe(true);
    expect(present(def('butterfly'), summerNoon, 'rain', 1)).toBe(false);
    expect(present(def('butterfly'), winterNoon, 'clear', 1)).toBe(false);
    expect(present(def('owl'), summerNight, 'clear', 1)).toBe(true);
    expect(present(def('owl'), summerNoon, 'clear', 1)).toBe(false);
    expect(present(def('bat'), timeAt(at(22, 23)), 'clear', 1)).toBe(false); // bats sleep through winter
    // the mistwalker needs fog (and is rare by day): across many seeds it never shows without fog
    for (let seed = 0; seed < 40; seed++) expect(present(def('mistwalker'), summerNoon, 'clear', seed)).toBe(false);
    expect([...Array(40).keys()].some((seed) => present(def('mistwalker'), summerNoon, 'fog', seed))).toBe(true);
    // rare ones are deterministic per (seed, day)
    expect(present(def('lightmoth'), summerNight, 'clear', 7)).toBe(present(def('lightmoth'), summerNight, 'clear', 7));
  });
});

describe('creatures: life', () => {
  it('is deterministic from the seed and the same ticks', async () => {
    const a = mk(), b = mk();
    for (const r of [a, b]) { r.engine.state.tick = at(8, 17); for (let i = 0; i < 60; i++) { r.engine.state.tick++; r.creatures.tick(); } }
    expect(JSON.stringify(a.creatures.sceneList())).toBe(JSON.stringify(b.creatures.sceneList()));
    expect(a.creatures.sceneList().length).toBeGreaterThan(2);
  });
  it('never exceeds the population cap and stays inside the map on fitting ground', async () => {
    const r = mk(5); process.env.RESIDENT_CREATURE_CAP = '9';
    try {
      r.engine.state.tick = at(8, 18);
      for (let i = 0; i < 200; i++) { r.engine.state.tick++; r.creatures.tick(); expect(r.creatures.s.list.length).toBeLessThanOrEqual(9); }
    } finally { delete process.env.RESIDENT_CREATURE_CAP; }
    for (const c of r.creatures.s.list) { expect(c.x).toBeGreaterThanOrEqual(0); expect(c.x).toBeLessThan(56); expect(c.y).toBeGreaterThanOrEqual(0); expect(c.y).toBeLessThan(56); }
    // fish live in water only, land animals never in water
    for (const c of r.creatures.s.list) {
      const terr = r.engine.world.terrainAt(Math.floor(c.x), Math.floor(c.y)), d = def(c.kind);
      if (d.aquatic) expect(terr).toBe(2); else if (!d.flies) expect(terr).not.toBe(2);
    }
  });
  it('a step costs almost nothing (tick-cost budget)', () => {
    const r = mk(9); r.engine.state.tick = at(8, 18);
    for (let i = 0; i < 100; i++) { r.engine.state.tick++; r.creatures.tick(); }
    expect(r.creatures.lastMs).toBeLessThan(20);
  });
  it('a walking Kami scares a rabbit off; a still Kami with food draws a fox close', () => {
    const r = mk(3), e = r.engine; e.state.tick = at(8, 12);
    r.creatures.s.list = []; e.me.x = 28; e.me.y = 28;
    const rabbit = { id: 900, kind: 'rabbit', x: 30, y: 28, hx: 1, hy: 0, state: 'wander' as const, until: 0, born: 0, seen: 0, trust: 0 };
    r.creatures.s.list.push(rabbit); r.creatures.s.nextId = 901;
    e.me.status = 'walking'; e.state.tick++; r.creatures.tick();
    expect(rabbit.state).toBe('flee'); expect(Math.hypot(rabbit.x - 28, rabbit.y - 28)).toBeGreaterThan(2.1);
    // fox
    const fox = { id: 901, kind: 'fox', x: 33, y: 28, hx: -1, hy: 0, state: 'wander' as const, until: 0, born: 0, seen: 0, trust: 0 };
    r.creatures.s.list = [fox]; e.me.status = 'idle'; e.me.inventory.nuts = 3; e.state.tick = at(8, 18);
    const d0 = Math.hypot(fox.x - 28, fox.y - 28);
    for (let i = 0; i < 4; i++) { e.state.tick++; r.creatures.tick(); }
    expect(Math.hypot(fox.x - 28, fox.y - 28)).toBeLessThan(d0);
  });
  it('lantern moths gather round a lit fire', () => {
    const r = mk(4), e = r.engine; let day = 8; while (!present(def('lightmoth'), timeAt(at(day, 21)), 'clear', e.state.seed)) day++; e.state.tick = at(day, 21); r.creatures.s.list = []; e.me.x = 10; e.me.y = 10;
    const fire = Object.entries(PIECES).find(([, v]) => v.fn === 'fire')![0];
    e.state.structures.push({ id: 5000, kind: fire, x: 30, y: 30, hp: 50, maxHp: 50, day: 0, fuel: 20 } as any);
    r.creatures.s.list.push({ id: 950, kind: 'lightmoth', x: 24, y: 30, hx: 1, hy: 0, state: 'wander', until: 0, born: 0, seen: 0, trust: 0 });
    for (let i = 0; i < 12; i++) { e.state.tick++; r.creatures.tick(); }
    expect(Math.hypot(r.creatures.s.list.find((c) => c.id === 950)!.x - 30, r.creatures.s.list.find((c) => c.id === 950)!.y - 30)).toBeLessThan(3.5);
  });
  it('a first sighting becomes a story moment; the observation text never uses outside-world words; at most 3 moments a day', () => {
    const r = mk(6), e = r.engine; e.state.tick = at(8, 18); r.creatures.s.list = []; e.me.x = 20; e.me.y = 20;
    for (const [i, k] of ['fox', 'rabbit', 'deer', 'sparrow', 'frog'].entries()) r.creatures.s.list.push({ id: 960 + i, kind: k, x: 21 + i * 0.1, y: 20, hx: 0, hy: 1, state: 'graze', until: e.tick + 99, born: 0, seen: 0, trust: 100 });
    for (let i = 0; i < 6; i++) { e.state.tick += 100; for (const c of r.creatures.s.list) { c.x = 21; c.y = 20; c.until = e.tick + 99; } r.creatures.tick(); }
    const ms = r.moments.list({ minIntensity: 1, limit: 50 }).filter((m) => m.kind === 'creature');
    expect(ms.length).toBeGreaterThan(0); expect(ms.length).toBeLessThanOrEqual(3 * 7);
    for (const o of r.creatures.s.log) expect(o.text).not.toMatch(BANNED);
    for (const d of DEFS) for (const l of [...d.lines, ...(d.close ?? []), d.story]) expect(l).not.toMatch(BANNED);
    const feed = storyFeed(r, { days: 20 }).map((f) => f.text).join(' ');
    expect(feed.toLowerCase()).toMatch(/fox|rabbit|deer|bird|frog/);
  });
  it('tame notices a real creature nearby; thoughts can mention what is close; nothing breaks without one', () => {
    const r = mk(8), e = r.engine; e.state.tick = at(8, 18); r.creatures.s.list = []; e.me.x = 20; e.me.y = 20;
    expect(r.creatures.noteTame('fox', 30)).toMatch(/Nothing came/);
    r.creatures.s.list.push({ id: 970, kind: 'fox', x: 22, y: 20, hx: 0, hy: 1, state: 'wander', until: 0, born: 0, seen: 0, trust: 0 });
    const t = r.creatures.noteTame('fox', 60); expect(t).toMatch(/came/); expect(r.creatures.s.list[0].name).toBeTruthy(); expect(r.creatures.s.list[0].state).toBe('follow');
    expect(r.creatures.promptLines().join(' ')).toMatch(/fox/);
    r.creatures.s.lastNote = { tick: e.tick, day: 8, kind: 'fox', text: 'A fox sat watching me.' };
    expect(r.creatures.thoughtLines()).toEqual(['A fox sat watching me.']);
    const v = r.creatures.publicView(); expect(v.here.length).toBe(1);
  });
  it('survives a restart: the same creatures come back from saved state', async () => {
    const a = mk(11); a.engine.state.tick = at(8, 18); for (let i = 0; i < 30; i++) { a.engine.state.tick++; a.creatures.tick(); }
    const saved = JSON.parse(JSON.stringify(a.engine.snapshot()));
    const b = mk(11); b.engine.state.flags = saved.flags; const { Creatures } = await import('../src/resident/creatures');
    const c2 = new Creatures(b); expect(c2.sceneList()).toEqual(a.creatures.sceneList());
  });
});
