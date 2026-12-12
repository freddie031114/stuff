import { describe, it, expect } from 'vitest';
import { loadResidentConfig } from '../src/resident/config';
import { Resident } from '../src/resident/resident';

const mk = () => new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: '12' } as any));
const well = (r: Resident) => { const n = r.engine.me.needs; for (const k of ['hunger', 'thirst', 'energy', 'health', 'warmth']) (n as any)[k] = 95; };
async function sail(r: Resident, n: number) { for (let i = 0; i < n; i++) { well(r); r.engine.time.daylight; r.verbs.start('boat'); for (let k = 0; k < 14; k++) { well(r); if (r.engine.me.status === 'sleeping') r.engine.me.status = 'idle' as any; await r.runTicks(1); } } }

describe('islands beyond the map', () => {
  it('none is known at first: nothing is sent to the page or named in a prompt', async () => {
    const r = mk(); await r.runTicks(3);
    expect(r.islands.view().islands).toEqual([]);
    r.verbs.s.raft = true;
    expect(r.islands.promptLines().join(' ')).not.toMatch(/Kettle|Glassmarsh|Tallow|Orchard|Bellwether/);
    expect(r.islands.s.list.length).toBe(5);
  });
  it('sailing finds islands in order of readiness: a tier 2 island is never seen before a tier 1 landing', async () => {
    const r = mk(); await r.runTicks(3); r.verbs.s.raft = true; r.engine.state.flags.isles && (r.engine.state.flags.isles as any);
    let sawEarly = false;
    for (let i = 0; i < 40; i++) {
      well(r); r.engine.time.hour; const b = r.islands.begin(); if (!b.ok) { r.engine.time.hour; continue; }
      r.islands.arrive();
      const known = r.islands.s.list.filter((x) => x.state !== 'hidden');
      if (known.some((x) => x.tier > 1) && !r.islands.s.list.some((x) => x.tier === 1 && x.state === 'landed')) sawEarly = true;
    }
    expect(sawEarly).toBe(false);
    expect(r.islands.s.list.some((x) => x.state !== 'hidden')).toBe(true);
  });
  it('a landing brings things the home island does not have, and a return visit finds the secret', async () => {
    const r = mk(); await r.runTicks(3); r.verbs.s.raft = true; well(r);
    const k = r.islands.s.list[0]; k.state = 'seen'; r.islands.s.trip = { to: k.id, label: 'x', until: 0 };
    const res = r.islands.arrive(); expect(res.ok).toBe(true);
    expect(k.state).toBe('landed'); expect(r.verbs.s.creatures.some((c) => c.name === 'tide hare')).toBe(true);
    const g = r.islands.s.list[1]; g.state = 'seen'; r.islands.s.trip = { to: g.id, label: 'x', until: 0 }; r.islands.arrive();
    expect(r.engine.me.inventory.sea_salt ?? 0).toBeGreaterThan(0);
    r.islands.s.lastLoot = {}; r.islands.s.trip = { to: g.id, label: 'x', until: 0 }; r.islands.arrive();
    expect(g.secretFound).toBe(true); expect(r.engine.me.known.salted_fish).toBeTruthy();
    expect(r.islands.view().islands.find((i) => i.id === g.id)!.features.length).toBeGreaterThan(0);
  });
  it('the chart from the lighthouse makes the far islands findable', async () => {
    const r = mk(); await r.runTicks(3); r.verbs.s.raft = true; well(r);
    const b = r.islands.s.list[4]; b.state = 'landed'; b.visits = 1; r.islands.s.trip = { to: b.id, label: 'x', until: 0 }; r.islands.arrive();
    expect(r.islands.s.chart).toBe(true); expect(r.engine.me.inventory.sea_chart).toBe(1);
  });
});

describe('a venture is done where it belongs, with the body showing it', () => {
  it('fishing first walks to the water, then poses as fishing, and only then catches', async () => {
    const r = mk(); await r.runTicks(3); well(r);
    r.verbs.start('fish');
    const seen = new Set<string>(); let nearWater = false;
    for (let i = 0; i < 40; i++) { well(r); await r.runTicks(1); seen.add(r.engine.me.status); const w = r.engine.world.nearestWater(r.engine.me.x, r.engine.me.y)!; if (r.engine.me.plan?.label === 'fishing' && Math.hypot(w.x - r.engine.me.x, w.y - r.engine.me.y) <= 1.6) nearWater = true; }
    expect(nearWater).toBe(true); expect(seen.has('walking') || seen.has('working')).toBe(true);
    expect(r.verbs.s.uses.fish).toBe(1);
  });
  it('a boat trip is a pose with a label the scene can read, and the trip clears when it ends', async () => {
    const r = mk(); await r.runTicks(3); r.verbs.s.raft = true; well(r);
    r.verbs.start('boat'); let label = ''; let tripSeen = false;
    for (let i = 0; i < 40; i++) { well(r); if (r.engine.me.status === 'sleeping') r.engine.me.status = 'idle' as any; await r.runTicks(1); if (/raft|sailing/.test(r.engine.me.plan?.label ?? '')) label = r.engine.me.plan!.label; if (r.islands.view().trip) tripSeen = true; }
    expect(label).toMatch(/raft|sailing/); expect(tripSeen).toBe(true);
    expect(r.islands.view().trip).toBeNull();
  });
});
