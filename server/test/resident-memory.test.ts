import { describe, it, expect } from 'vitest';
import { Memory, jaccard } from '../src/resident/memory';

const mem = () => new Memory(':memory:');
let tick = 0;
const ep = (m: Memory, o: Partial<Parameters<Memory['addEpisode']>[0]> & { text: string; valence: number }) => m.addEpisode({ tick: tick += 5, day: Math.floor(tick / 144), arousal: 0.6, importance: 4, ...o });

describe('episodes and retrieval', () => {
  it('ranks by relevance, recency and importance', () => {
    const m = mem();
    const old = ep(m, { text: 'ate sweet berries by the pond', topics: ['berries', 'pond'], valence: 0.6, tick: 10, day: 0, importance: 3 });
    ep(m, { text: 'chopped branches in the forest', topics: ['forest'], valence: 0.1, tick: 2000, day: 13 });
    const fresh = ep(m, { text: 'rain fell hard on the clearing', topics: ['rain'], valence: -0.2, tick: 2100, day: 14 });
    const hit = m.retrieve('berries pond', 2150, 3);
    expect(hit[0].ep.id).toBe(old.id);
    const none = m.retrieve('zzz unrelated', 2150, 3);
    expect(none[0].ep.id).toBe(fresh.id); // no relevance: recency wins
    expect(m.retrieve('anything', 2150, 2).length).toBe(2);
  });
  it('jaccard is symmetric and ignores stop words', () => {
    expect(jaccard('the berries are safe to eat', 'berries safe eat')).toBeGreaterThan(0.6);
    expect(jaccard('a b', 'c d')).toBe(0);
  });
});

describe('tastes emerge from experience, never pre-seeded', () => {
  it('starts with no tastes at all', () => {
    expect(mem().tastes()).toHaveLength(0);
  });
  it('a liking appears after enough pleasant episodes, with supporting evidence and a logged cause', () => {
    const m = mem();
    for (let i = 0; i < 3; i++) ep(m, { text: `swam at the pond ${i}`, topics: ['pond'], valence: 0.8 });
    expect(m.presentTastes()).toHaveLength(0);
    ep(m, { text: 'sat by the pond at dusk', topics: ['pond'], valence: 0.8 });
    const t = m.presentTastes();
    expect(t.map((x) => x.key)).toContain('place:pond');
    expect(t[0].status).toBe('liked');
    expect(t[0].supporters.length).toBeGreaterThan(0);
    const ch = m.changes({ kind: 'taste' });
    expect(ch[0].title).toMatch(/new liking/i);
    expect(ch[0].episodes.length).toBeGreaterThan(0);
    expect(m.existingIds(ch[0].episodes)).toEqual(ch[0].episodes);
  });
  it('can flip: "I used to love X, but now it is a chore"', () => {
    const m = mem();
    for (let i = 0; i < 6; i++) ep(m, { text: 'cooked a fine meal', topics: ['cooking'], valence: 0.8 });
    expect(m.taste('activity:cooking')!.status).toBe('liked');
    for (let i = 0; i < 14; i++) ep(m, { text: 'burnt another meal and cried', topics: ['cooking'], valence: -0.9 });
    const t = m.taste('activity:cooking')!;
    expect(t.affect).toBeLessThan(0);
    expect(t.status).toBe('disliked');
    expect(m.changes({ kind: 'taste' }).some((c) => /changed its mind/i.test(c.title) && /cooking/.test(c.title))).toBe(true);
  });
  it('fades when nothing involving it happens for days', () => {
    const m = mem();
    for (let i = 0; i < 5; i++) ep(m, { text: 'hummed a tune', topics: ['music'], valence: 0.7, day: 0 });
    expect(m.presentTastes().map((t) => t.topic)).toContain('music');
    for (let d = 5; d < 80; d++) m.dailyTasteDrift(d, d * 144);
    expect(m.presentTastes().map((t) => t.topic)).not.toContain('music');
    expect(m.changes({ kind: 'taste' }).some((c) => /drifted away/i.test(c.title))).toBe(true);
  });
});

describe('beliefs carry evidence and a revision history', () => {
  it('requires evidence', () => {
    const m = mem();
    expect(() => m.upsertBelief({ statement: 'x', evidence: [], day: 0, tick: 0 })).toThrow(/evidence/);
    expect(() => m.upsertBelief({ statement: 'x', evidence: [999], day: 0, tick: 0 })).toThrow(/evidence/);
  });
  it('learns, firms up, doubts, and revises: "I used to think X; I changed my mind because Y"', () => {
    const m = mem();
    const e1 = ep(m, { text: 'ate the pale mushrooms and felt fine', topics: ['mushrooms'], valence: 0.3 });
    const r1 = m.upsertBelief({ statement: 'Pale mushrooms are safe to eat', evidence: [e1.id], day: 1, tick: 10, source: 'experience' });
    expect(r1.event).toBe('new');
    const e2 = ep(m, { text: 'ate pale mushrooms again, fine', topics: ['mushrooms'], valence: 0.3 });
    const r2 = m.upsertBelief({ statement: 'pale mushrooms are safe to eat', evidence: [e2.id], delta: 0.6, day: 2, tick: 20 });
    expect(r2.belief.id).toBe(r1.belief.id);
    expect(r2.belief.confidence).toBeGreaterThan(r1.belief.confidence);
    const bad = ep(m, { text: 'pale mushrooms made me violently ill', topics: ['mushrooms'], valence: -0.9 });
    let last = m.upsertBelief({ statement: 'Pale mushrooms are safe to eat', evidence: [bad.id], delta: -0.8, replacement: 'Pale mushrooms made me ill; avoid them', because: 'I was sick for a whole night after eating them.', day: 3, tick: 30 });
    for (let i = 0; i < 3 && last.event !== 'revised'; i++) last = m.upsertBelief({ statement: 'Pale mushrooms are safe to eat', evidence: [bad.id], delta: -0.8, replacement: 'Pale mushrooms made me ill; avoid them', because: 'I was sick for a whole night after eating them.', day: 3, tick: 31 + i });
    expect(last.event).toBe('revised');
    expect(last.belief.statement).toMatch(/avoid/);
    expect(last.belief.history[0].from).toMatch(/safe to eat/);
    expect(last.belief.history[0].because).toMatch(/sick/);
    const ch = m.changes({ kind: 'belief' }).find((c) => /changed its mind/i.test(c.title))!;
    expect(ch.before).toMatch(/safe/);
    expect(ch.episodes).toContain(bad.id);
  });
  it('abandons a belief with enough contradiction and no replacement', () => {
    const m = mem();
    const e = ep(m, { text: 'thought the hill was close', topics: ['hills'], valence: 0 });
    m.upsertBelief({ statement: 'The hills are a short walk away', evidence: [e.id], day: 0, tick: 1, initial: 0.4 });
    let r: any;
    for (let i = 0; i < 6; i++) r = m.upsertBelief({ statement: 'The hills are a short walk away', evidence: [e.id], delta: -0.9, day: 1, tick: 2 });
    expect(r.event === 'abandoned' || r.belief.status === 'abandoned').toBe(true);
    expect(m.beliefs()).toHaveLength(0);
  });
});

describe('skills and forgetting', () => {
  it('rise with practice (diminishing returns) and decay without it', () => {
    const m = mem();
    const gains: number[] = [];
    for (let i = 0; i < 60; i++) gains.push(m.practice('crafting', 1, 0, i));
    expect(gains[0]).toBeGreaterThan(gains[59]);
    const lvl = m.skillLevel('crafting');
    expect(lvl).toBeGreaterThan(40);
    expect(lvl).toBeLessThan(100);
    expect(m.changes({ kind: 'skill' }).length).toBeGreaterThan(2);
    for (let d = 5; d < 60; d++) m.dailySkillDecay(d);
    expect(m.skillLevel('crafting')).toBeLessThan(lvl);
  });
  it('compresses old low-stakes episodes into weekly summaries but keeps strong and linked ones', () => {
    const m = mem();
    const dull = ep(m, { text: 'walked about', topics: ['wandering'], valence: 0.0, day: 0, tick: 10, importance: 2 });
    const strong = ep(m, { text: 'collapsed from exhaustion', topics: ['exhaustion'], valence: -1, day: 0, tick: 12, importance: 9 });
    const linkedEp = ep(m, { text: 'found a berry patch', topics: ['berries'], valence: 0.2, day: 0, tick: 14, importance: 3 });
    m.upsertBelief({ statement: 'Berries grow near the clearing', evidence: [linkedEp.id], day: 0, tick: 15 });
    const n = m.consolidate(20, 3000, (eps) => `${eps.length} quiet things happened`);
    expect(n).toBe(1);
    expect(m.episode(dull.id)!.archived).toBe(1);
    expect(m.episode(strong.id)!.archived).toBe(0);
    expect(m.episode(linkedEp.id)!.archived).toBe(0);
    expect(m.summaries()[0].text).toMatch(/quiet/);
  });
});
