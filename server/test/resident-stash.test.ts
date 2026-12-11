import { describe, it, expect } from 'vitest';
import { plural, stashCandidate } from '../src/resident/policy.js';

describe('instinct: full hands and wording', () => {
  it('pluralises item names in "I need N more X"', () => {
    expect(plural('branch', 5)).toBe('branches');
    expect(plural('stone', 3)).toBe('stones');
    expect(plural('branch', 1)).toBe('branch');
    expect(plural('clay', 4)).toBe('clay');
    expect(plural('reeds', 4)).toBe('reeds');
  });
  it('stores the biggest surplus when a chest exists, never what it wants, keeping a reserve', () => {
    const inv = { branch: 7, grain: 8, reeds: 4, clay: 2, berries: 1, digging_stick: 1 };
    expect(stashCandidate(inv, 'branch', true)).toEqual({ item: 'grain', n: 5 });
    expect(stashCandidate(inv, 'grain', true)).toEqual({ item: 'reeds', n: 3 });
  });
  it('does nothing without a chest or without a real surplus', () => {
    expect(stashCandidate({ grain: 8 }, 'branch', false)).toBeNull();
    expect(stashCandidate({ grain: 4, reeds: 2, branch: 7 }, 'stone', true)).toBeNull();
  });
});

import { fetchCandidate } from '../src/resident/policy.js';
describe('instinct: taking things back out of the chest', () => {
  it('fetches the first wanted item the chest holds, as much as fits, capped', () => {
    expect(fetchCandidate({ grain: 9, nuts: 2 }, ['stew', 'nuts', 'grain'], 10)).toEqual({ item: 'nuts', n: 2 });
    expect(fetchCandidate({ grain: 9 }, ['grain'], 10)).toEqual({ item: 'grain', n: 4 });
    expect(fetchCandidate({ grain: 9 }, ['grain'], 2)).toEqual({ item: 'grain', n: 2 });
  });
  it('does nothing when hands are full, the chest is empty or lacks it', () => {
    expect(fetchCandidate({ grain: 9 }, ['grain'], 0)).toBeNull();
    expect(fetchCandidate(undefined, ['grain'], 5)).toBeNull();
    expect(fetchCandidate({ grain: 9 }, ['branch'], 5)).toBeNull();
  });
});
