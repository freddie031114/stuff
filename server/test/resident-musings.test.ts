import { describe, it, expect } from 'vitest';
import { freshen, dreamText, observations } from '../src/resident/musings.js';

const ctx = { place: 'meadow', weather: 'fog', season: 'autumn', hour: 10, mood: 'calm', carrying: ['branch', 'flint'], seed: 3 };

describe('musings', () => {
  it('leaves a fresh thought alone', () => { expect(freshen('Hungry.', ['Something else.'], ctx)).toBe('Hungry.'); });
  it('puts a new observation in front of a repeat, keeping the original words', () => {
    const t = freshen('It is quiet here.', ['It is quiet here.'], ctx);
    expect(t.endsWith('It is quiet here.')).toBe(true);
    expect(t.length).toBeGreaterThan('It is quiet here.'.length);
  });
  it('never reuses an observation it already said', () => {
    const recent = ['It is quiet here.'];
    for (let i = 0; i < 6; i++) { const t = freshen('It is quiet here.', recent, { ...ctx, seed: i * 5 }); recent.push(t); }
    expect(new Set(recent).size).toBe(recent.length);
  });
  it('gives up gracefully when everything was used', () => {
    const all = observations(ctx);
    expect(freshen('Same.', ['Same.', ...all], ctx)).toBe('Same.');
  });
  it('dreams differ night to night', () => {
    const a = dreamText('pond', 'berries', 3); const b = dreamText('pond', 'berries', 4, a);
    expect(a).not.toBe(b);
  });
});
