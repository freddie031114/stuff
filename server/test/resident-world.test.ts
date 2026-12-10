import { describe, it, expect } from 'vitest';
import { generateWorld, ResidentWorld } from '../src/resident/world';
import { newState, START, T, W, H } from '../src/resident/state';

describe('resident world', () => {
  it('is deterministic per seed, differs between seeds, and always gives the start side water and basics', () => {
    const a = generateWorld(1), b = generateWorld(1), c = generateWorld(2);
    expect(Buffer.from(a.terrain).equals(Buffer.from(b.terrain))).toBe(true);
    expect(a.nodes.length).toBe(b.nodes.length);
    expect(Buffer.from(a.terrain).equals(Buffer.from(c.terrain))).toBe(false);
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 20240601]) {
      const w = new ResidentWorld(newState(seed));
      const kinds = ['berry_bush', 'tree', 'rock', 'flint', 'reeds', 'fruit_tree', 'nut_tree'] as const;
      for (const k of kinds) {
        const n = w.nearestNode(k, START.x, START.y);
        expect(n, `${k} seed ${seed}`).toBeTruthy();
        expect(w.path(START, { x: n!.x, y: n!.y }) !== null || (n!.x === START.x && n!.y === START.y), `${k} reachable seed ${seed}`).toBe(true);
      }
      const water = w.nearestWater(START.x, START.y);
      expect(water, `water seed ${seed}`).toBeTruthy();
      expect(w.path(START, water!)).not.toBeNull();
      expect(Math.hypot(water!.x - START.x, water!.y - START.y)).toBeLessThan(18);
    }
  });

  it('starts bare: no structures, no items, an open clearing', () => {
    const w = new ResidentWorld(newState(5));
    expect(w.state.structures).toHaveLength(0);
    expect(Object.keys(w.state.me.inventory)).toHaveLength(0);
    expect(w.terrainAt(START.x, START.y)).toBe(T.Grass);
    expect(w.terrain.length).toBe(W * H);
  });

  it('regrows by season, and a node stripped bare three times is gone for good', () => {
    const w = new ResidentWorld(newState(5));
    const bush = w.nearestNode('berry_bush', START.x, START.y)!;
    w.state.tick = 144 * 8; // summer
    w.setAmount(bush.id, 0);
    w.regrow();
    expect(w.node(bush.id)!.amount).toBeGreaterThan(0);
    w.setAmount(bush.id, 0);
    w.setAmount(bush.id, 0);
    expect(w.node(bush.id)!.dead).toBe(true);
    w.regrow();
    expect(w.node(bush.id)!.amount).toBe(0);
    // winter: nothing grows back on bushes
    const other = w.allNodes().find((n) => n.kind === 'berry_bush' && n.id !== bush.id)!;
    w.state.tick = 144 * 22;
    w.setAmount(other.id, 1);
    w.state.nodeDelta[other.id].d = 0;
    w.regrow();
    expect(w.node(other.id)!.amount).toBeLessThanOrEqual(1);
  });

  it('saves only what changed', () => {
    const w = new ResidentWorld(newState(5));
    expect(Object.keys(w.state.nodeDelta)).toHaveLength(0);
    const rock = w.nearestNode('rock', START.x, START.y)!;
    w.setAmount(rock.id, rock.amount - 2);
    expect(Object.keys(w.state.nodeDelta)).toEqual([String(rock.id)]);
    expect(JSON.stringify(w.state).length).toBeLessThan(6000);
  });

  it('finds paths around water and respects bridges', () => {
    const w = new ResidentWorld(newState(5));
    const water = [...Array(W * H).keys()].find((i) => w.terrain[i] === T.Water)!;
    const wx = water % W, wy = Math.floor(water / W);
    expect(w.walkable(wx, wy)).toBe(false);
    w.state.structures.push({ id: 1, kind: 'bridge', x: wx, y: wy, hp: 50, maxHp: 80, day: 0 });
    expect(w.walkable(wx, wy)).toBe(true);
  });
});
