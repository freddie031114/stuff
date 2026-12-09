import { describe, it, expect } from 'vitest';
import { makeWorld } from './helpers';
import { runTick } from '../src/sim/engine';
import { findPath } from '../src/world/pathfinding';

describe('orchard', () => {
  it('exists, is reachable from every house, and villagers actually go and pick apples', async () => {
    const { w } = makeWorld({ seed: 5 });
    const orch = w.map.locations.find((l) => l.id === 'orchard')!;
    expect(orch).toBeTruthy();
    for (const l of w.map.locations.filter((x) => x.kind === 'house')) {
      expect(findPath(w.map, l.entrance, orch.anchors.visit ?? orch.entrance)).toBeTruthy();
    }
    let picked = 0;
    for (let i = 0; i < 288 * 6; i++) picked += (await runTick(w)).events.filter((e) => /apple/.test(e.text)).length;
    expect(picked).toBeGreaterThan(0);
  }, 60000);
});
