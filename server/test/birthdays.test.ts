import { describe, it, expect } from 'vitest';
import { makeWorld } from './helpers';
import { runTick } from '../src/sim/engine';
import { birthdayDay } from '../src/sim/birthdays';

describe('birthdays', () => {
  it('are stable per villager and spread across the year', () => {
    expect(birthdayDay('mira')).toBe(birthdayDay('mira'));
    const days = new Set(['mira', 'odd', 'juniper', 'fenn', 'pip', 'bea', 'marguerite', 'tobias'].map(birthdayDay));
    expect(days.size).toBeGreaterThanOrEqual(5);
  });

  it('are announced, celebrated in conversation, and age people once the first year is over', async () => {
    const { w } = makeWorld({ seed: 6 });
    const ages0 = Object.fromEntries(w.chars.map((c) => [c.id, c.profile.age]));
    const announced = new Set<string>();
    let wishes = 0;
    for (let i = 0; i < 288 * 40; i++) {
      const r = await runTick(w);
      for (const e of r.events) {
        const m = e.text.match(/^Today is (.+)'s birthday/);
        if (m) announced.add(m[1]);
        if (e.kind === 'say' && /birthday|many happy returns/i.test(e.text)) wishes++;
      }
    }
    expect(announced.size).toBe(w.chars.length);
    expect(wishes).toBeGreaterThan(2);
    // anyone whose birthday fell on day >= 28 is a year older
    const older = w.chars.filter((c) => c.profile.age > ages0[c.id]);
    expect(older.length).toBeGreaterThan(0);
    expect(w.state.timeline.some((t) => /birthday/.test(t.title))).toBe(true);
  }, 240000);
});
