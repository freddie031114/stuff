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
