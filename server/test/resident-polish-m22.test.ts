import { describe, it, expect } from 'vitest';
import { loadResidentConfig } from '../src/resident/config';
import { Resident } from '../src/resident/resident';
import { lifeThoughts } from '../src/resident/colour';

const mk = (seed = 11) => new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: String(seed) } as any));

describe('polish found live on day 100', () => {
  it('a goal step never cuts the goal text mid-phrase', () => {
    const r = mk();
    const g = r.inner.addGoal('make something that is both water and the stars', 'because', 'create', 3)!;
    const st = r.inner.status(g);
    expect(st.step.text).not.toMatch(/\b(and|the|both|that|to|a|of)$/);
    expect(st.step.text.length).toBeLessThan(80);
  });

  it('a region never lists the same feature twice', () => {
    const r = mk(5);
    for (let i = 0; i < 60; i++) { r.verbs.s.today = 0; r.engine.me.needs.energy = 90; r.verbs.do('explore'); }
    expect(r.verbs.s.regions.length).toBeGreaterThan(2);
    for (const g of r.verbs.s.regions) expect(new Set(g.features).size).toBe(g.features.length);
  });

  it('a pending dare is never quoted with a lowercase "i"', () => {
    const r = mk(3);
    (r.adventures.s as any).pending = { title: 'Dig where I probably should not', id: 1 };
    const lines = lifeThoughts(r).filter((l) => /still thinking about it/.test(l));
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) expect(l).not.toMatch(/\bi\b/);
  });
});

describe('a bad instinct action never stalls the world', () => {
  it('falls back to a safe wander when the mock turn fails the schema', async () => {
    const { TurnSchema } = await import('../src/resident/actions');
    const r = mk(2);
    const res = await r.llm.call({ role: 'act', kind: 'turn', stable: 's', dynamic: 'd', schema: TurnSchema, mock: () => ({ thought: 'x', action: { type: 'not_an_action' } }), safe: () => ({ thought: 'ok', action: { type: 'wander' } }) } as any);
    expect(res.mocked).toBe(true);
    expect((res.value as any).action.type).toBe('wander');
    expect(r.llm.stats.badMocks).toBe(1);
  });
});

describe('postcards do not repeat a template back to back', () => {
  it('six postcards in a row on the water window use six different sentence shapes', async () => {
    const { postcard } = await import('../src/resident/places');
    const { Rng } = await import('../src/util/rng');
    const nouns = ['the tide', 'the ocean floor', 'a river delta', 'the ice', 'the rain', 'the lake'];
    const out: string[] = [];
    for (let i = 0; i < 6; i++) { const c = postcard('water', [`${nouns[i]} - Wikipedia`], new Rng(100 + i), out, [nouns[i]]); expect(c).toBeTruthy(); out.push(c!); }
    const shape = (t: string, n: string) => t.replace(n, '_').replace(n[0].toUpperCase() + n.slice(1), '_');
    const shapes = out.map((t, i) => shape(t, nouns[i]));
    for (let i = 1; i < shapes.length; i++) expect(shapes[i]).not.toBe(shapes[i - 1]);
    expect(new Set(shapes).size).toBeGreaterThanOrEqual(5);
  });
});
