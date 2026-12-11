import { describe, it, expect } from 'vitest';
import { dailyRead } from '../src/resident/outside/learn.js';
import { phrases } from '../src/resident/story.js';

describe('daily read rotation', () => {
  it('does not read the same thing every day, and only names known tools', () => {
    const seen = new Set<string>();
    for (let d = 0; d < 16; d++) { const r = dailyRead(d, 3); expect(['news', 'iss', 'weather', 'space']).toContain(r.name); seen.add(`${r.name}:${r.arg}`); }
    expect(seen.size).toBeGreaterThanOrEqual(6);
    for (let d = 0; d < 16; d++) if (dailyRead(d, 0).name === 'weather') expect(dailyRead(d, 0).arg.length).toBeGreaterThan(2);
  });
});
describe('story wording', () => {
  it('turns a bare "A moment" into a sentence', () => {
    const m = (kind: string, title: string) => ({ id: 1, day: 1, tick: 1, kind, title, text: '', intensity: 6, x: 0, y: 0 }) as any;
    expect(phrases([m('gather', 'A good haul')])).toEqual(['came back with a good haul']);
    expect(phrases([m('weird', 'A moment')])[0]).toBe('had a moment worth remembering');
  });
});
