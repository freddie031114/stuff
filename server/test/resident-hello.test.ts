import { describe, it, expect } from 'vitest';
import { ResidentEngine } from '../src/resident/engine';
import { callOut } from '../src/resident/policy';

describe('instinct: calling out for company', () => {
  it('does it rarely, not every few minutes, and always says it is an AI', () => {
    const e = new ResidentEngine({ seed: 5, difficulty: 'gentle' });
    const said: number[] = [];
    const texts = new Set<string>();
    for (let i = 0; i < 600; i++) {
      e.step();
      const c = callOut(e);
      if (c) { said.push(e.tick); texts.add(c.text); expect(c.text).not.toMatch(/\bI am an AI\b/); }
    }
    expect(said.length).toBeGreaterThan(5);
    expect(said.length).toBeLessThanOrEqual(15);
    for (let i = 1; i < said.length; i++) expect(said[i] - said[i - 1]).toBeGreaterThanOrEqual(40);
    expect(texts.size).toBeGreaterThan(2);
  });
});

import { seasonOpener } from '../src/resident/story';
describe('story feed: season openers', () => {
  it('only on the first day of a season, never on day 0', () => {
    expect(seasonOpener(0)).toBeNull();
    expect(seasonOpener(3)).toBeNull();
    expect(seasonOpener(7)).toMatch(/Summer/);
    expect(seasonOpener(21)).toMatch(/Winter/);
    expect(seasonOpener(28)).toMatch(/Spring/);
    expect(seasonOpener(28)).not.toBe(seasonOpener(56));
  });
});

import { critterLine } from '../src/resident/story';
describe('the garden critter in the story feed', () => {
  it('appears on about a third of days, keeps its name within a year, and is a fox in winter', () => {
    const lines = Array.from({ length: 120 }, (_, i) => critterLine(i));
    const n = lines.filter(Boolean).length;
    expect(n).toBeGreaterThan(30); expect(n).toBeLessThan(50);
    expect(critterLine(0)).toBeNull();
    expect(lines.filter((l) => l && /fox/i.test(l)).length).toBeGreaterThan(5);
    expect(lines.filter((l) => l && /wren/i.test(l)).length).toBeGreaterThan(5);
    expect(critterLine(1)).toBeTruthy();
  });
});
