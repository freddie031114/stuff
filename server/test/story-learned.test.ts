import { describe, it, expect } from 'vitest';
import { loadResidentConfig } from '../src/resident/config';
import { Resident } from '../src/resident/resident';
import { learnedLine, looksRaw, storyFeed } from '../src/resident/story';

describe('story feed: what it learned', () => {
  it('recognises raw page dumps and keeps real notes', () => {
    expect(looksRaw('On en.wikipedia.org: Jump to content Main menu Search Donate Create account Log in')).toBe(true);
    expect(looksRaw('On dictionary.cambridge.org: dictionary.cambridge.org Performing security verification')).toBe(true);
    expect(looksRaw('Foxes use their tails like blankets when it is cold. They curl up tight.')).toBe(false);
  });
  it('learnedLine returns one short sentence, or null for junk', () => {
    expect(learnedLine({ title: 'From my computer', text: 'Axolotls can regrow limbs. Some live ten years.' })).toBe('Axolotls can regrow limbs.');
    expect(learnedLine({ title: 'Looked up: x', text: 'On en.wikipedia.org: Jump to content Main menu Search\n\n(Source: en.wikipedia.org.)' })).toBeNull();
    expect(learnedLine({ title: 'x', text: 'ok' })).toBeNull();
  });
  it('the day line mentions a real learning note and never page junk', () => {
    const r = new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:' } as any));
    const day = r.engine.time.day;
    r.mem.addJournal({ day, tick: 1, kind: 'learning', title: 'Looked up: cold', text: 'On en.wikipedia.org: Jump to content Main menu Log in\n\n(Source: en.wikipedia.org)' });
    expect(storyFeed(r, { days: 1 })[0].learned).toEqual([]);
    r.mem.addJournal({ day, tick: 2, kind: 'learning', title: 'From my computer', text: 'Moths steer by the moon, so lamps confuse them.' });
    const d = storyFeed(r, { days: 1 })[0];
    expect(d.learned).toEqual(['Moths steer by the moon, so lamps confuse them.']);
    expect(d.text).toContain('wrote down what it learned');
    expect(d.text).not.toMatch(/Jump to content/);
  });
});

import { concreteQuery } from '../src/resident/outside/learn';
describe('curious trips ask concrete questions', () => {
  it('skips abstract tastes and falls back to something it has held', () => {
    expect(concreteQuery('discovery', [])).toBeNull();
    expect(concreteQuery('discovery', ['flint', 'branch'])).toBe('what is a flint and what is it used for');
    expect(concreteQuery('observing', ['acorn'])).toBe('what is an acorn and what is it used for');
    expect(concreteQuery('river_stones', ['flint'])).toBe('river stones explained for beginners');
    expect(concreteQuery(undefined, [])).toBeNull();
  });
});
