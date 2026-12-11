import { describe, it, expect } from 'vitest';
import { Resident } from '../src/resident/resident';
import { loadResidentConfig } from '../src/resident/config';
import { freshen, dreamText, observations, visitorReply } from '../src/resident/musings.js';

const ctx = { place: 'meadow', weather: 'fog', season: 'autumn', hour: 10, mood: 'calm', carrying: ['branch', 'flint'], seed: 3 };

describe('musings', () => {
  it('does not put chatter in front of an urgent repeated thought', () => { expect(freshen('Hungry. I will eat the nuts.', ['Hungry. I will eat the nuts.'], ctx)).toBe('Hungry. I will eat the nuts.'); expect(freshen('I am freezing; I need the fire.', ['I am freezing; I need the fire.'], ctx)).toBe('I am freezing; I need the fire.'); });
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
  it('an open question that was just taken to the web is not offered again until a cooldown passes', () => {
    const r = new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:' } as any));
    r.mem.addQuestion('What is on the far side of the hills?', 1, 0.9);
    r.mem.addQuestion('Where does the wind start?', 1, 0.5);
    expect(r.freshQuestion()).toBe('What is on the far side of the hills?');
    (r as any).markLookedUp('What is on the far side of the hills?');
    expect(r.freshQuestion()).toBe('Where does the wind start?');
    (r as any).markLookedUp('Where does the wind start?');
    expect(r.freshQuestion()).toBeUndefined();
    r.engine.state.tick += 500;
    expect(r.freshQuestion()).toBe('What is on the far side of the hills?');
  });
  it('visitor replies follow the plain intent, vary, and only say it is an AI when sincerely asked', () => {
    const base = { name: 'Sam', feel: 'calm', hungry: false, doing: 'tidying the camp', place: 'meadow', weather: 'fog' };
    const how = visitorReply({ ...base, text: 'how are you?', seed: 1 });
    const who = visitorReply({ ...base, text: 'are you a real person?', seed: 1 });
    const thanks = visitorReply({ ...base, text: 'thanks!', seed: 2 });
    expect(how).toMatch(/calm/); expect(who).toMatch(/do not know what I am|wish I could tell you what I am/); expect(who).toMatch(/Not a person/);
    for (const text of ['hello', 'why is the sky blue?', 'nice base', 'thanks', 'what are you doing']) for (let seed = 0; seed < 12; seed++) expect(visitorReply({ ...base, text, seed })).not.toMatch(/\bAI\b/);
    expect(new Set([0, 1, 2, 3, 4, 5, 6, 7].map((seed) => visitorReply({ ...base, text: 'nice base', seed }))).size).toBeGreaterThan(3);
    expect(thanks).toMatch(/Sam/);
  });
});

describe('musing grammar', () => {
  it('uses "An" before vowel-sounding parts of the day', () => {
    for (const hour of [6, 18]) for (const season of ['autumn', 'winter']) {
      const all = observations({ ...ctx, hour, season }).join(' ');
      expect(all).not.toMatch(/\bA (afternoon|evening|early morning)\b/);
      expect(all).not.toMatch(/\ba (autumn|evening|afternoon)\b/);
    }
  });
});

import { lookPhrase } from '../src/resident/policy.js';
describe('lookPhrase', () => {
  it('never uses the same opening twice in a row and keeps the question in it', () => {
    let prev = '';
    for (let i = 0; i < 40; i++) {
      const t = lookPhrase('What makes a fire burn longer?', 0.5);
      expect(t).toMatch(/fire burn longer/i);
      expect(t).not.toBe(prev); prev = t;
    }
  });
});
