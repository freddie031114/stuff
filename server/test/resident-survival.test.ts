import { describe, it, expect } from 'vitest';
import { runSim } from '../src/resident/sim';
import { ResidentEngine } from '../src/resident/engine';
import { ActionSchema } from '../src/resident/actions';

describe('survival and building balance (scripted sensible agent)', () => {
  for (const seed of [1, 2, 3, 4, 5, 6]) {
    it(`seed ${seed}: survives 30 game days at normal, with a shelter, a farm and a workshop`, () => {
      const r = runSim(seed, 30, 'normal');
      expect(r.collapses).toBeLessThanOrEqual(3);
      expect(r.shelter).toBe(true);
      expect(r.fire).toBe(true);
      expect(r.workshop).toBe(true);
      expect(r.farm).toBe(true);
      expect(r.pieces).toBeGreaterThanOrEqual(12);
      expect(r.recipes).toBeGreaterThanOrEqual(4);
    }, 60_000);
  }
  it('is deterministic', () => {
    const a = runSim(7, 8, 'normal').engine.state;
    const b = runSim(7, 8, 'normal').engine.state;
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
  });
  it('a Resident that does nothing collapses, but wakes safely with reduced stats and loses what it carried', () => {
    const e = new ResidentEngine({ seed: 1, difficulty: 'normal' });
    e.me.inventory = { stone: 2, branch: 3 };
    let collapsed = 0;
    for (let i = 0; i < 144 * 6 && collapsed < 3; i++) { e.step(); for (const o of e.drainOutcomes()) if (o.kind === 'collapse') collapsed++; }
    expect(collapsed).toBeGreaterThanOrEqual(1);
    expect(e.me.inventory.stone ?? 0).toBe(0);
    expect(e.me.needs.health).toBeGreaterThan(0);
    expect(e.state.ground.some((g) => g.item === 'stone')).toBe(true);
  });
  it('mercy rule: after 3 collapses in a week a lucky find appears', () => {
    const e = new ResidentEngine({ seed: 2, difficulty: 'normal' });
    const before = e.state.extraNodes.length;
    let mercy = false;
    for (let i = 0; i < 144 * 7 && !mercy; i++) { e.step(); if (e.drainEvents().some((x) => x.type === 'mercy')) mercy = true; }
    expect(mercy).toBe(true);
    expect(e.state.extraNodes.length).toBeGreaterThan(before);
  });
  it('gentle is kinder than normal', () => {
    const run = (d: 'gentle' | 'normal') => { const e = new ResidentEngine({ seed: 3, difficulty: d }); for (let i = 0; i < 144; i++) e.step(); return e.me.needs.hunger + e.me.needs.thirst; };
    expect(run('gentle')).toBeGreaterThan(run('normal'));
  });
  it('rejects malformed or unknown actions', () => {
    expect(ActionSchema.safeParse({ type: 'teleport', x: 1, y: 2 }).success).toBe(false);
    expect(ActionSchema.safeParse({ type: 'gather' }).success).toBe(false);
    expect(ActionSchema.safeParse({ type: 'build', piece: 'wall', x: 'a', y: 2 }).success).toBe(false);
    expect(ActionSchema.safeParse({ type: 'gather', what: 'berries', count: 3 }).success).toBe(true);
  });
  it('engine validates blueprints: unknown pieces and overlaps are refused', () => {
    const e = new ResidentEngine({ seed: 1 });
    expect(e.act({ type: 'design_blueprint', name: 'bad', pieces: [{ kind: 'castle', dx: 0, dy: 0 }] }).ok).toBe(false);
    expect(e.act({ type: 'design_blueprint', name: 'bad2', pieces: [{ kind: 'wall', dx: 0, dy: 0 }, { kind: 'door', dx: 0, dy: 0 }] }).ok).toBe(false);
    expect(e.act({ type: 'design_blueprint', name: 'ok', pieces: [{ kind: 'wall', dx: 0, dy: 0 }, { kind: 'roof', dx: 0, dy: 0 }] }).ok).toBe(true);
    expect(e.me.blueprints.ok.version).toBe(1);
  });
  it('recipes are hidden until discovered by experiment', () => {
    const e = new ResidentEngine({ seed: 1 });
    expect(Object.keys(e.me.known)).toHaveLength(0);
    e.me.inventory = { stone: 1, flint: 1 };
    expect(e.act({ type: 'craft', recipe: 'sharp_stone' }).ok).toBe(false);
    expect(e.act({ type: 'combine', items: ['stone', 'flint'] }).ok).toBe(true);
    for (let i = 0; i < 6; i++) e.step();
    expect(e.me.known.sharp_stone.how).toBe('experiment');
    expect(e.me.inventory.sharp_stone).toBe(1);
  });
});
