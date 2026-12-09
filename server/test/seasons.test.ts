import { describe, expect, it } from 'vitest';
import { seasonOfDay } from '@town/shared';
import { timeAt } from '../src/world/clock';
import { runTick } from '../src/sim/engine';
import { makeWorld } from './helpers';

describe('seasons', () => {
  it('a year is 28 days, seven per season', () => {
    expect([0, 6, 7, 13, 14, 20, 21, 27, 28, 56].map(seasonOfDay)).toEqual(['spring', 'spring', 'summer', 'summer', 'autumn', 'autumn', 'winter', 'winter', 'spring', 'spring']);
    expect(timeAt(0, 5).season).toBe('spring');
    expect(timeAt(288 * 21, 5)).toMatchObject({ season: 'winter', dayOfYear: 21 });
  });

  it('seasons are announced, snow only falls in winter, and winter is the snowy one', async () => {
    const { w } = makeWorld({ seed: 17, env: { MAX_CHARACTERS: '6' } });
    const announced: string[] = [];
    const bySeason: Record<string, Record<string, number>> = {};
    for (let i = 0; i < 288 * 29; i++) {
      const r = await runTick(w);
      for (const e of r.events) if (e.kind === 'calendar' && /has arrived/.test(e.text)) announced.push(e.text.split(' ')[0]);
      const s = w.time.season;
      (bySeason[s] ??= {})[w.state.weather.kind] = (bySeason[s]?.[w.state.weather.kind] ?? 0) + 1;
    }
    expect(announced).toEqual(['Summer', 'Autumn', 'Winter', 'Spring']);
    for (const s of ['spring', 'summer', 'autumn']) expect(bySeason[s].snow ?? 0).toBeLessThan(80); // only a tail from the end of winter
    expect(bySeason.winter.snow ?? 0).toBeGreaterThan(0);
    expect(bySeason.winter.rain ?? 0).toBe(0);
  }, 120000);
});

describe('seasonal festivals', () => {
  it('each season has its own once-a-year festival and villagers turn up', async () => {
    const { w } = makeWorld({ seed: 17, env: { MAX_CHARACTERS: '6' } });
    const began = new Set<string>();
    let attended = 0;
    for (let i = 0; i < 288 * 28; i++) {
      const r = await runTick(w);
      for (const e of r.events) {
        if (e.kind !== 'calendar') continue;
        const m = e.text.match(/^(Blossom picnic|Midsummer pond party|Apple Day|Midwinter lantern night) has begun/);
        if (m) began.add(m[1]);
        const f = e.text.match(/^The (Blossom picnic|Midsummer pond party|Apple Day|Midwinter lantern night) wound down at the [\w ']+: (\d+) villager/);
        if (f) attended += Number(f[2]);
      }
    }
    expect([...began].sort()).toEqual(['Apple Day', 'Blossom picnic', 'Midsummer pond party', 'Midwinter lantern night']);
    expect(attended).toBeGreaterThan(4);
  }, 120000);
});
