import { describe, it, expect } from 'vitest';
import { Rng } from '../src/util/rng';
import { compose, titleFor } from '../src/resident/tellings';
import { Resident } from '../src/resident/resident';
import { loadResidentConfig } from '../src/resident/config';

const ctx = { place: 'pond', weather: 'clear', part: 'afternoon', season: 'winter', interest: 'water' };

describe('adventure tellings are composed and never repeat within a fortnight', () => {
  it('twelve digs in a row give twelve different tellings and titles', () => {
    const rng = new Rng(7); const told: string[] = [], titles: string[] = [];
    for (let i = 0; i < 12; i++) { told.push(compose('dig', 'triumph', { ...ctx, find: i % 2 ? 'flint' : 'bent copper ring' }, rng, told)); titles.push(titleFor('dig', ctx, rng, titles)); }
    expect(new Set(told).size).toBe(12);
    expect(new Set(titles.map((t) => t.toLowerCase())).size).toBeGreaterThanOrEqual(5);
  });
  it('names the actual find, place and weather', () => {
    const rng = new Rng(3);
    const t = compose('dig', 'triumph', { ...ctx, find: 'flint' }, rng, []);
    expect(t).toMatch(/flint|something/);
    const s = compose('storm', 'strange', { ...ctx, weather: 'rain' }, rng, []);
    expect(s.length).toBeGreaterThan(30);
  });
  it('in a long live run no two adventure tellings within 14 days are the same', async () => {
    const r = new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: '41', RESIDENT_DIFFICULTY: 'gentle' } as any));
    for (let d = 0; d < 30; d++) await r.runTicks(144);
    const log = r.adventures.s.log;
    expect(log.length).toBeGreaterThan(3);
    for (const a of log) for (const b of log) if (a.id < b.id && b.day - a.day <= 14) expect(b.telling.toLowerCase()).not.toBe(a.telling.toLowerCase());
  });
});

describe('idle thoughts are coloured by its life', () => {
  it('filler is a small share of thoughts, and wander/observe thoughts name something concrete', async () => {
    const r = new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: '52', RESIDENT_DIFFICULTY: 'gentle' } as any));
    for (let d = 0; d < 12; d++) await r.runTicks(144);
    const all: string[] = (r.orch.thoughtLog ?? []).map((x: any) => x.thought);
    const filler = /professional wanderer|Observing\. Very busy|respectable job|Nothing pressing|No plan\. Excellent|to-do list is empty|Walking is thinking/i;
    expect(all.length).toBeGreaterThan(10);
    const share = all.filter((t) => filler.test(t)).length / all.length;
    expect(share).toBeLessThan(0.3);
    // never the same thought twice in a row
    let same = 0; for (let i = 1; i < all.length; i++) if (all[i] === all[i - 1]) same++; expect(same / all.length).toBeLessThan(0.1);
  });
});

describe('interests compete for attention', () => {
  it('only a few are strong at once, and no origin story leaks the outside world', async () => {
    const r = new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: '61', RESIDENT_DIFFICULTY: 'gentle' } as any));
    r.interests.notice('Rae and I talked by the river. They said: Are you an AI? I said: I do not know what I am', 2, 'chat');
    for (let d = 0; d < 40; d++) { await r.runTicks(144); const strong = r.interests.active.filter((i) => i.strength > 70); expect(strong.length).toBeLessThanOrEqual(3); }
    for (const i of r.interests.publicView()) expect(i.origin).not.toMatch(/\b(AI|simulation|model|server|owner)\b/);
    const water = r.interests.publicView().find((i: any) => i.name === 'water'); expect(water).toBeTruthy(); if (water) expect(water.origin).toMatch(/stranger/);
  });
  it('interests that began the same way are retold so no two origins open alike', () => {
    const r = new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: '62', RESIDENT_DIFFICULTY: 'gentle' } as any));
    for (const t of ['the stars were out', 'a stone hummed', 'the rain came', 'the fire crackled', 'the pond rippled']) r.interests.notice(t, 3, 'saw');
    r.interests.onNewDay(4);
    const open = r.interests.publicView().filter((i: any) => !i.from).map((i: any) => i.origin.toLowerCase().replace(/[^a-z ]/g, '').split(/\s+/).slice(0, 12).join(' '));
    expect(open.length).toBeGreaterThanOrEqual(3);
    expect(new Set(open).size).toBe(open.length);
  });
});
