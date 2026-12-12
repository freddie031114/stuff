import { describe, it, expect } from 'vitest';
import { wholeLine, endsCleanly, repeatsPhrase } from '../src/resident/text.js';

describe('wholeLine', () => {
  it('closes a line that stops mid-word and keeps clean lines as they are', () => {
    expect(wholeLine('Even a pond looks like a feast righ')).toBe('Even a pond looks like a feast…');
    expect(wholeLine('The water is calm today.')).toBe('The water is calm today.');
    expect(wholeLine('Is that a “fox”?')).toBe('Is that a “fox”?');
  });
  it('trims a phrase said twice in one sentence', () => {
    const t = wholeLine('I will go on an outing that might help me build a little beacon shelter right where the water meets the shore and build a little beacon shelter right there.');
    expect(repeatsPhrase(t)).toBe(false);
  });
  it('a corpus of cut and whole lines never ends mid-word', () => {
    const base = ['The grey swallows everything whole and I like it', 'Nothing nags me like the garden does', 'Back to the shore with a rope and a plan'];
    for (let i = 0; i < 200; i++) { const s = base[i % 3]; const cut = s.slice(0, 8 + (i % (s.length - 8))); expect(endsCleanly(wholeLine(cut))).toBe(true); }
  });
});
