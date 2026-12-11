import { describe, it, expect } from 'vitest';
import { loadResidentConfig } from '../src/resident/config';
import { Resident } from '../src/resident/resident';
import { compose, titleFor } from '../src/resident/tellings';
import { Rng } from '../src/util/rng';

const mk = (seed = 21) => new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: String(seed) } as any));
const well = (r: Resident) => { const n = r.engine.me.needs; n.hunger = 90; n.thirst = 90; n.energy = 90; n.health = 90; n.comfort = 80; n.warmth = 80; n.creativity = 60; };
const last = (t: string) => t.split(/(?<=[.!?])\s+/).filter(Boolean).pop()!.toLowerCase().replace(/[^a-z ]/g, '').trim();

describe('bolder adventures', () => {
  it('twelve composed tellings of mixed shapes never repeat an ending, and "legs have opinions" is gone', () => {
    const kinds = ['edge', 'night', 'dig', 'climb', 'expedition', 'tracks', 'trade', 'cross2', 'fear', 'storm', 'dare', 'edge', 'climb', 'fear', 'night'];
    const out: string[] = []; const rng = new Rng(7);
    for (let i = 0; i < kinds.length; i++) {
      const c = { place: ['hills', 'meadow', 'pond', 'forest', 'home'][i % 5], weather: ['clear', 'rain', 'fog'][i % 3], part: ['morning', 'afternoon', 'evening', 'night'][i % 4], season: 'autumn', lamp: 'moss lamp', creature: 'fox', who: 'Odo', fear: 'deep water', interest: i % 2 ? 'water' : undefined };
      out.push(compose(kinds[i], (['triumph', 'strange', 'scrape', 'lost', 'oops'] as const)[i % 5], c as any, rng, out));
    }
    const ends = out.map(last);
    for (let i = 0; i < ends.length; i++) expect(ends.slice(Math.max(0, i - 10), i).includes(ends[i]), `${i}: ${out[i]}`).toBe(false);
    expect(out.join(' ')).not.toMatch(/legs have opinions|recommend neither/i);
    expect(new Set(out.map((t) => t.split(' ').slice(0, 8).join(' '))).size).toBe(out.length);
  });

  it('titles for the new shapes read well and do not repeat', () => {
    const rng = new Rng(3), seen: string[] = [];
    for (const k of ['expedition', 'tracks', 'trade', 'cross2', 'fear']) { const t = titleFor(k, { place: 'hills', weather: 'clear', part: 'night', season: 'autumn', lamp: 'moss lamp', creature: 'fox', who: 'Odo', fear: 'deep water' } as any, rng, seen); seen.push(t); expect(t.length).toBeGreaterThan(10); expect(t).not.toMatch(/undefined|\[object/); }
  });

  it('a lived mock gives at least four places, four shapes, no repeated ending in any ten, and fresh places over the hills', async () => {
    const r = mk(); await r.runTicks(5); well(r);
    r.engine.me.inventory.stone_axe = 1;
    r.inventions.invent({ kind: 'item', name: 'moss lamp', text: 'glowing moss', props: { light: 2 } } as any);
    for (let i = 0; i < 144 * 30 && r.adventures.s.log.length < 14; i++) { well(r); if (r.engine.me.status === 'sleeping' && r.engine.time.hour >= 7) r.engine.me.status = 'idle' as any; await r.runTicks(1); }
    const log = r.adventures.s.log; expect(log.length).toBeGreaterThanOrEqual(12);
    const first12 = log.slice(0, 12);
    expect(new Set(first12.map((a) => a.place)).size, first12.map((a) => a.place).join()).toBeGreaterThanOrEqual(4);
    expect(new Set(first12.map((a) => a.kind)).size, first12.map((a) => a.kind).join()).toBeGreaterThanOrEqual(4);
    const ends = log.map((a) => last(a.telling));
    for (let i = 0; i < ends.length; i++) expect(ends.slice(Math.max(0, i - 10), i).includes(ends[i]), `${i}: ${log[i].telling}`).toBe(false);
    const legs = log.slice(-10).filter((a) => /legs have opinions/i.test(a.telling)).length; expect(legs).toBeLessThanOrEqual(1);
    const hillsOrMeadow = first12.filter((a) => a.place === 'hills' || a.place === 'meadow').length; expect(hillsOrMeadow).toBeLessThanOrEqual(8);
  }, 240000);
});
