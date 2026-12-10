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
