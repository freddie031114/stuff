import { describe, it, expect } from 'vitest';
import { varyReply, overused, grams3 } from '../src/resident/chatmind.js';

describe('voices that do not repeat', () => {
  it('drops a sentence whose image was used in two recent replies', () => {
    const recent = ['I stood where the twilight water meets the shore. Why do you ask?', 'The twilight water meets the shore and hums. What next?'];
    const out = varyReply('The twilight water meets the shore again. I made soup.', recent);
    expect(out).toBe('I made soup.');
  });
  it('does not end with a question when half the recent replies did', () => {
    const recent = ['One?', 'Two.', 'Three?', 'Four.'];
    expect(varyReply('I like it. Do you?', recent)).toBe('I like it.');
    expect(varyReply('I like it. Do you?', ['One.', 'Two.', 'Three.', 'Four?'])).toBe('I like it. Do you?');
  });
  it('keeps a lone sentence even when it repeats', () => {
    expect(varyReply('Twilight water meets shore.', ['twilight water meets', 'twilight water meets'])).toBe('Twilight water meets shore.');
  });
  it('finds 3-word images', () => { expect(overused(['far shore sand', 'the far shore sand']).has('far shore sand')).toBe(true); expect(grams3('a the of').length).toBe(0); });
});
