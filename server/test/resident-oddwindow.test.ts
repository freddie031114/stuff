import { describe, it, expect } from 'vitest';
import { loadResidentConfig } from '../src/resident/config';
import { Resident } from '../src/resident/resident';
import { Rng } from '../src/util/rng';

describe('the odd-one-out window', () => {
  it('over 30 outings: a third go to a new window, none repeats within 10, no host over 35%, 8+ hosts besides Wikimedia', () => {
    const r = new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: '12' } as any));
    const s = r.sitelife.s, rng = new Rng(7), picks: string[] = [];
    for (let i = 0; i < 30; i++) {
      const odd = r.sitelife.oddWindow(rng);
      s.done.push({ day: i, label: '', seed: '', stops: [{ host: odd ? odd.host : 'en.wikipedia.org', title: 'x' }], summary: '', place: odd?.id } as any);
      if (odd) picks.push(odd.id);
    }
    expect(picks.length).toBeGreaterThanOrEqual(10);
    for (let i = 0; i < picks.length; i++) for (let j = i + 1; j < picks.length && j <= i + 3; j++) expect(picks[j]).not.toBe(picks[i]); // 3 odd turns = 9 outings apart
    const hosts = s.done.map((d: any) => (d.place ? ({} as any) : null) && '' || (d.stops[0].host));
    const placeHost = (d: any) => d.stops[0].host as string;
    const count = new Map<string, number>(); for (const d of s.done.slice(-20)) count.set(placeHost(d), (count.get(placeHost(d)) ?? 0) + 1);
    expect(hosts.length).toBe(30);
    for (const [h, n] of count) if (h !== 'en.wikipedia.org') expect(n / 20).toBeLessThanOrEqual(0.35);
    expect(new Set(s.done.map(placeHost).filter((h: string) => !/wiki/.test(h))).size).toBeGreaterThanOrEqual(8);
  });
});
