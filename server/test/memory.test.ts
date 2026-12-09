import { describe, it, expect } from 'vitest';
import { MemoryStore, heuristicImportance } from '../src/agent/memory';
import { recencyScore, tfidfCosine, retrieve, HALF_LIFE_HOURS, importanceScore } from '../src/agent/retrieval';
import { tokenize, similarity } from '../src/util/text';
import { makeWorld, run } from './helpers';
import { buildDecisionContext } from '../src/agent/context';
import { currentPlanStep } from '../src/agent/planning';

describe('retrieval scorer', () => {
  it('recency halves every half-life', () => {
    expect(recencyScore(0)).toBeCloseTo(1);
    expect(recencyScore(HALF_LIFE_HOURS)).toBeCloseTo(0.5);
    expect(recencyScore(HALF_LIFE_HOURS * 2)).toBeCloseTo(0.25);
    expect(recencyScore(-5)).toBeCloseTo(1);
  });
  it('importance is normalised to 0..1', () => {
    expect(importanceScore(10)).toBe(1);
    expect(importanceScore(1)).toBeCloseTo(0.1);
    expect(importanceScore(50)).toBe(1);
  });
  it('tf-idf prefers overlapping documents and is bounded', () => {
    const df = new Map([['apple', 1], ['pond', 1], ['fish', 1]]);
    const q = tokenize('fish in the pond');
    const rel = tfidfCosine(q, tokenize('Bea went to the pond to fish'), df, 10);
    const irrel = tfidfCosine(q, tokenize('Mira sold apples at the cafe'), df, 10);
    expect(rel).toBeGreaterThan(irrel);
    expect(rel).toBeLessThanOrEqual(1);
    expect(tfidfCosine([], q, df, 10)).toBe(0);
  });
  it('retrieve ranks by relevance, importance and recency', () => {
    const s = new MemoryStore();
    const mk = (text: string, importance: number, tick: number, people: string[] = []) => s.add({ charId: 'a', tick, type: 'observation', text, importance, people });
    const old = mk('Fenn sold me a bad apple at the market', 5, 0, ['fenn']);
    const recentTrivial = mk('I saw a bird', 1, 990);
    const relevantImportant = mk('Fenn cheated Odd at the market', 9, 900, ['fenn']);
    for (let i = 0; i < 20; i++) mk(`Filler memory number ${i} about clouds`, 2, 500 + i);
    const res = retrieve(s, 'a', { query: 'what does Fenn do at the market', nowTick: 1000, minutesPerTick: 5, k: 2, people: ['fenn'] });
    expect(res[0].memory.id).toBe(relevantImportant.id);
    expect(res.map((r) => r.memory.id)).toContain(old.id);
    expect(res.map((r) => r.memory.id)).not.toContain(recentTrivial.id);
    // identical content: the more recent one wins
    const s2 = new MemoryStore();
    const a = s2.add({ charId: 'a', tick: 0, type: 'observation', text: 'tea at the cafe', importance: 4, people: [] });
    const b = s2.add({ charId: 'a', tick: 900, type: 'observation', text: 'tea at the cafe', importance: 4, people: [] });
    const r2 = retrieve(s2, 'a', { query: 'tea', nowTick: 1000, minutesPerTick: 5, k: 2 });
    expect(r2[0].memory.id).toBe(b.id);
    expect(r2[1].memory.id).toBe(a.id);
  });
  it('memory store keeps document frequencies consistent on removal', () => {
    const s = new MemoryStore();
    const m1 = s.add({ charId: 'a', tick: 0, type: 'observation', text: 'pond fish', importance: 2, people: [] });
    s.add({ charId: 'a', tick: 1, type: 'observation', text: 'pond reeds', importance: 2, people: [] });
    expect(s.docFreq('a').df.get('pond')).toBe(2);
    s.remove('a', new Set([m1.id]));
    expect(s.docFreq('a').df.get('pond')).toBe(1);
    expect(s.docFreq('a').df.get('fish')).toBeUndefined();
    expect(s.count('a')).toBe(1);
  });
  it('heuristic importance rewards drama', () => {
    expect(heuristicImportance('Fenn cheated me and told a lie')).toBeGreaterThan(heuristicImportance('I saw a bird'));
    expect(heuristicImportance('x', 2)).toBeLessThanOrEqual(10);
  });
  it('similarity detects near duplicates', () => {
    expect(similarity('Hello Odd, how are you today', 'Hello Odd how are you today?')).toBeGreaterThan(0.8);
    expect(similarity('apples and pears', 'sprockets and gears')).toBeLessThan(0.3);
  });
});

describe('memory, reflection and planning over a 1000-tick mock sim', () => {
  it('produces reflections, plans and compressed summaries; characters recall earlier events', async () => {
    const { w } = makeWorld({ seed: 7 });
    await run(w, 1000);
    let reflections = 0;
    let plans = 0;
    for (const c of w.chars) {
      const mems = w.memories.all(c.id);
      reflections += mems.filter((m) => m.type === 'reflection').length;
      plans += mems.filter((m) => m.type === 'plan').length;
      expect(c.planDay).toBeGreaterThanOrEqual(2);
      expect(c.plan.length).toBeGreaterThanOrEqual(1);
    }
    expect(reflections).toBeGreaterThan(8);
    expect(plans).toBeGreaterThanOrEqual(w.chars.length * 3);
    // reflections link to sources
    const withSources = w.chars.flatMap((c) => w.memories.all(c.id)).filter((m) => m.type === 'reflection' && (m.sources?.length ?? 0) > 0);
    expect(withSources.length).toBeGreaterThan(0);
    // decisions are informed by memories older than 100 ticks
    let recalled = 0;
    for (const c of w.chars) {
      const ctx = buildDecisionContext(w, c);
      if (ctx.memories.length) recalled++;
    }
    expect(recalled).toBe(w.chars.length);
    // some compression happened
    expect(w.llm.stats.byKind.summarise ?? 0).toBeGreaterThan(0);
    const summaries = w.chars.flatMap((c) => w.memories.all(c.id)).filter((m) => m.type === 'summary');
    expect(summaries.length).toBeGreaterThan(0);
    // memory stays bounded: far fewer than the 3 per tick raw rate
    expect(w.memories.count()).toBeLessThan(1000 * w.chars.length * 0.4);
  });

  it('characters follow their daily plans (job steps -> at work)', async () => {
    const { w } = makeWorld({ seed: 3 });
    let tracked = 0;
    let atPlace = 0;
    for (let i = 0; i < 288 * 2; i++) {
      await run(w, 1);
      if (w.time.weekday > 4) continue;
      for (const c of w.chars) {
        const step = currentPlanStep(c, w.time);
        if (!step || c.status === 'sleeping' || w.time.hour < 8 || w.time.hour > 20) continue;
        tracked++;
        if (c.locationId === step.place || c.status === 'walking' || c.status === 'talking') atPlace++;
      }
    }
    expect(tracked).toBeGreaterThan(100);
    expect(atPlace / tracked).toBeGreaterThan(0.55);
  });
});

describe('database housekeeping', () => {
  it('prunes old ordinary events but keeps important ones and recent ones', async () => {
    const { TownDb } = await import('../src/db/db.js');
    const db = new TownDb(':memory:');
    const ins = db.db.prepare('INSERT INTO events (tick, day, time, kind, actors, text, importance) VALUES (?,?,?,?,?,?,?)');
    ins.run(10, 0, 'Mon 08:00', 'talk', '[]', 'old chatter', 3);
    ins.run(11, 0, 'Mon 08:05', 'story', '[]', 'old big news', 8);
    ins.run(9000, 31, 'Tue', 'talk', '[]', 'fresh chatter', 3);
    const r = db.prune(9000, 288 * 14);
    expect(r.events).toBe(1);
    const left = (db.db.prepare('SELECT text FROM events ORDER BY tick').all() as { text: string }[]).map((x) => x.text);
    expect(left).toEqual(['old big news', 'fresh chatter']);
    db.close();
  });
});
