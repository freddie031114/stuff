import { describe, it, expect } from 'vitest';
import { Resident } from '../src/resident/resident';
import { loadResidentConfig } from '../src/resident/config';
import { A2_IDS, renderMap } from '../src/resident/act2';
import { RUNGS } from '../src/resident/ladder';

const mk = (seed = 52) => new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: String(seed), RESIDENT_DIFFICULTY: 'gentle' } as any));
const well = (r: Resident) => { const n = r.engine.me.needs; n.hunger = 90; n.thirst = 90; n.energy = Math.max(n.energy, 70); n.health = 90; n.warmth = 90; };
const tick = (ms = 20) => new Promise((x) => setTimeout(x, ms));

/** what a life that has already done its day-to-day work looks like: a raft, a lit beacon, a bridge, a kite flown alone, a lamp, three shores */
function prepare(r: Resident) {
  const e = r.engine, me = e.me, w = e.world, water = w.nearestWater(me.x, me.y)!, v = r.verbs.s, t = e.time;
  v.raft = true; r.voyage.s.stage = 'done'; (r.voyage.s as any).doneDay = 1;
  v.beacons.push({ x: water.x, y: water.y, day: 2 });
  r.projects.s.list.push({ id: 'beacon', stage: 'done', startDay: 0, builtDay: 2, doneDay: 2, tries: 0, log: [] } as any);
  r.projects.s.list.push({ id: 'bridge', stage: 'done', startDay: 0, builtDay: 2, doneDay: 2, tries: 0, log: [] } as any);
  r.projects.s.bridges.push({ ax: water.x, ay: water.y, bx: water.x + 1, by: water.y, day: 2 });
  r.projects.s.list.push({ id: 'kite', stage: 'done', startDay: 0, builtDay: 1, doneDay: 1, tries: 0, log: [] } as any);
  r.projects.s.kite = { x: me.x, y: me.y, day: 1, who: null };
  for (const [i, biome] of ['small island', 'second shore', 'far bank'].entries()) v.regions.push({ id: 900 + i, name: `Test Shore ${i}`, biome, day: 1, features: ['a rock'], visited: 1 } as any);
  for (let i = 0; i < 3; i++) v.marks.push({ id: 950 + i, kind: 'carving', text: `mark ${i}`, x: me.x + i, y: me.y, day: 1, place: 'clearing' } as any);
  expect(r.inventions.invent({ kind: 'item', name: 'moss lamp', text: 'glowing moss in a clay cup', props: { light: 2 } }).ok).toBe(true);
  void t;
}

describe('act two of the wonders ladder (message 23)', () => {
  it('twelve new rungs exist, each with a story line and a joke-sized ending, and the page says "Act two, n of 12"', () => {
    const act2 = RUNGS.filter((x) => x.act === 2); expect(act2.length).toBe(12); expect(A2_IDS.length).toBe(12);
    for (const x of act2) { expect(x.line.split(/(?<=[.!?])\s+/).length, x.id).toBeGreaterThanOrEqual(2); expect(x.goal.length).toBeGreaterThan(10); }
    const r = mk(); const v = r.ladder.publicView(); expect(v.act2).toEqual({ done: 0, total: 12 }); expect(v.total).toBe(RUNGS.length);
  });
  it('in a 40-day mock at least six new rungs are reached, each once, in the order the world allows', async () => {
    const r = mk(52); prepare(r);
    const first = new Map<string, number>(); let lastN = 0;
    for (let i = 0; i < 144 * 40; i++) {
      well(r); if (r.engine.me.status === 'sleeping' && r.engine.time.hour >= 8) r.engine.me.status = 'idle' as any;
      await r.runTicks(1); if (i % 30 === 0) await tick();
      if (r.ladder.s.order.length !== lastN) { lastN = r.ladder.s.order.length; for (const id of r.ladder.s.order) if (!first.has(id)) first.set(id, r.engine.time.day); }
    }
    await tick(100);
    const reached = r.ladder.s.order.filter((id) => id.startsWith('a2'));
    expect(reached.length, JSON.stringify({ reached, act2: r.act2.s.done })).toBeGreaterThanOrEqual(6);
    expect(new Set(reached).size).toBe(reached.length); // each once
    expect(new Set(r.ladder.s.order).size).toBe(r.ladder.s.order.length);
    expect(r.ladder.publicView().act2.done).toBe(reached.length);
    // the order the world allows: the look back from the water comes before the night at the beacon when both happen
    const d = r.act2.s.done; if (d.beaconseen !== undefined && d.beaconnight !== undefined) expect(d.beaconseen).toBeLessThanOrEqual(d.beaconnight);
    // a lantern night needs all three neighbors there at once
    if (d.lantern !== undefined) expect(r.moments.list({ limit: 400 }).some((m) => /lantern night/i.test(m.title))).toBe(true);
  }, 120000);
  it('the hook line points at an act-two rung once its ingredients exist, and the map page draws marks, beacons and shores', () => {
    const r = mk(53); prepare(r);
    const nx = r.ladder.next(); expect(nx?.act).toBe(2);
    const html = renderMap(r); expect(html).toContain('<svg'); expect(html).toContain('Test Shore'); expect(html).toContain('mark 0'); expect(html).not.toMatch(/\b(AI|simulation|model|server|owner)\b/);
  });
  it('a taught neighbor uses the invention once in their talk; a bottle comes back with an answer', async () => {
    const r = mk(54); prepare(r); await tick(50);
    r.act2.s.taught = { nb: 'odo', name: 'moss lamp', day: 0, used: false };
    const out = r.act2.talkHook('odo', 'Odo', [{ who: 'Odo', text: 'hello' }, { who: 'Kami', text: 'hi' }]);
    expect(out[0].text).toMatch(/moss lamp/); expect(r.act2.s.done.teach).toBeDefined();
    expect(r.act2.talkHook('odo', 'Odo', [{ who: 'Odo', text: 'again' }])[0].text).toBe('again'); // once
    r.act2.onAdventure('bottle', 'triumph'); const b = r.act2.s.bottle!; expect(b.text).toMatch(/^To whoever finds this/); expect(b.found).toBe(-1);
  });
});
