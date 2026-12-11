import { describe, it, expect } from 'vitest';
import { loadResidentConfig } from '../src/resident/config';
import { Resident } from '../src/resident/resident';
import { runScript } from '../src/resident/sandbox';

const mk = (seed = 12) => new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: String(seed) } as any));
const well = (r: Resident) => { const n = r.engine.me.needs; n.hunger = 90; n.thirst = 90; n.energy = 90; n.health = 90; n.comfort = 80; n.warmth = 80; n.creativity = 60; };
const ctx = (o: Partial<{ nearHome: boolean; dusk: boolean; cold: boolean; rain: boolean }> = {}) => ({ nearHome: true, dusk: false, cold: false, rain: false, used: [] as string[], ...o });

describe('inventions change things you can see', () => {
  it('each kept invention changes tracked state and says at least two different, specific lines; a line is not reused in a week', () => {
    const r = mk(); const inv = r.inventions, fx = inv.fx;
    for (const [kind, name, props] of [['item', 'rain catcher', { sturdy: 2 }], ['item', 'moss lamp', { light: 2, warmth: 1 }], ['item', 'wind chime', { sound: 3 }], ['creature', 'puddle sprite', { light: 1 }]] as const) { inv.s.today = 0; inv.invent({ kind, name, text: name, props } as any); }
    const get = (n: string) => inv.s.list.find((i) => i.name === n)!;
    const lines: Record<string, string[]> = {};
    const say = (n: string, c: any) => { const g = fx.use(get(n), ctx(c)); if (g) (lines[n] ??= []).push(g.text); return g; };
    // a bowl: fills in rain, is drunk from when thirsty
    const f = fx.fx();
    for (let d = 0; d < 3; d++) { r.engine.me.needs.thirst = 90; say('rain catcher', { rain: true }); }
    expect(f.bowl).toBeGreaterThanOrEqual(2); const before = f.bowl; r.engine.me.needs.thirst = 30; say('rain catcher', {});
    expect(f.bowl).toBe(before - 1); expect(r.engine.me.needs.thirst).toBeGreaterThan(30); expect(f.bowlDrinks).toBe(1);
    // a lamp: lights the home at dusk, widens the night sight
    expect(r.engine.nightSight).toBe(5); say('moss lamp', { dusk: true }); expect(r.engine.nightSight).toBe(8); expect(fx.glow() === null || fx.glow()!.r === 8).toBe(true);
    say('moss lamp', { dusk: true, nearHome: false });
    // a puddle sprite: a little scene in the rain
    say('puddle sprite', { rain: true }); say('puddle sprite', { dusk: true }); expect(f.scenes).toBe(2);
    for (const n of ['rain catcher', 'moss lamp', 'puddle sprite']) { expect(new Set(lines[n]).size, n).toBeGreaterThanOrEqual(2); }
    const all = Object.values(lines).flat(); expect(new Set(all).size).toBe(all.length);
  });

  it('a chime makes a neighbor who is here turn to look (a glance is counted)', async () => {
    const r = mk(5); const e = r.engine; await r.runTicks(3);
    r.inventions.invent({ kind: 'item', name: 'wind chime', text: 'x', props: { sound: 3 } } as any);
    const chime = r.inventions.s.list.find((i) => i.name === 'wind chime')!;
    let n = 0; while (e.time.daylight < 0.6 && n++ < 400) await r.runTicks(1);
    const nb = r.neighbors.s.n[0]; nb.here = true;
    const g = r.inventions.fx.use(chime, ctx()); expect(g).toBeTruthy();
    expect(r.inventions.fx.fx().glances).toBe(1); expect(r.inventions.fx.fx().glanceWho).toBeTruthy(); expect(g!.text).toContain(r.inventions.fx.fx().glanceWho!);
  });

  it('the old shared line never repeats within a week for the same lamp', () => {
    const r = mk(); r.inventions.invent({ kind: 'item', name: 'moss lamp', text: 'x', props: { light: 2 } } as any);
    const lamp = r.inventions.s.list[0]; const seen: string[] = [];
    for (let i = 0; i < 6; i++) { const g = r.inventions.fx.use(lamp, ctx({ dusk: true })); seen.push(g!.text); }
    expect(new Set(seen).size).toBe(6);
  });

  it('"join two things" really makes a third, new thing that keeps what both had', () => {
    const r = mk(); const inv = r.inventions;
    inv.invent({ kind: 'item', name: 'moss lamp', text: 'x', props: { light: 2 } } as any); inv.invent({ kind: 'item', name: 'wind chime', text: 'y', props: { sound: 3 } } as any);
    const n0 = inv.s.list.length; (inv as any).combine('moss lamp', 'wind chime');
    expect(inv.s.list.length).toBe(n0 + 1); const third = inv.s.list[inv.s.list.length - 1];
    expect(third.name).not.toBe('moss lamp'); expect(third.props.light).toBe(2); expect(third.props.sound).toBe(3); expect(third.status).toBe('kept');
  });

  it('the sandbox worker still kills a runaway script', async () => {
    const res = await runScript('function run(world){ while(true){} }', { tick: 1, day: 1, energy: 50, hour: 12, weather: 'clear', inv: {}, seed: 1, near: [], kept: [] } as any);
    expect(res.ok).toBe(false);
  }, 20000);
});

describe('projects that end in something you can see', () => {
  const run = async (r: Resident, done: () => boolean, days = 30) => {
    const e = r.engine; const start = e.time.day;
    for (let i = 0; i < 144 * days && !done(); i++) { well(r); if (e.me.status === 'sleeping' && e.time.hour >= 7) e.me.status = 'idle' as any; await r.runTicks(1); }
    return e.time.day - start;
  };
  it('a kite it invented is built and flown within 20 mock days, and is drawn in the sky', async () => {
    const r = mk(); await r.runTicks(5); well(r); r.engine.me.inventory.stone_axe = 1;
    r.inventions.invent({ kind: 'machine', name: 'paper kite', text: 'a kite', props: { sturdy: 1 } } as any);
    const days = await run(r, () => r.projects.get('kite')?.stage === 'done', 20);
    expect(r.projects.get('kite')?.stage, `after ${days} days ${JSON.stringify(r.projects.view())}`).toBe('done');
    expect(r.projects.kiteView()).toBeTruthy(); expect(r.verbs.s.machines.some((m) => m.kind === 'kite')).toBe(true);
    expect(r.mem.journal({ kind: 'note', limit: 300 }).some((j: any) => j.title === 'My kite flew')).toBe(true);
    expect(r.projects.line()).toBeNull();
  }, 120000);
  it('the beacon goal is really built at the water, then a rope bridge runs start to finish within 30 mock days', async () => {
    const r = mk(); await r.runTicks(5); well(r); r.engine.me.inventory.stone_axe = 1;
    r.inner.addGoal("Build a little shelter or beacon right at the water's edge", 'because', 'custom', r.engine.time.day);
    const beacons0 = r.verbs.s.beacons.length;
    const days = await run(r, () => r.projects.get('bridge')?.stage === 'done', 30);
    expect(r.projects.get('beacon')?.stage).toBe('done'); expect(r.verbs.s.beacons.length).toBe(beacons0 + 1);
    const near = (q: { x: number; y: number }) => r.engine.world.isWaterAdjacent(q.x, q.y);
    const b = r.verbs.s.beacons.find((q) => near(q))!;
    expect(b, JSON.stringify(r.verbs.s.beacons)).toBeTruthy();
    expect(r.verbs.publicView().scene.beacons.some((x: any) => x.x === b.x && x.y === b.y)).toBe(true);
    expect(r.projects.get('bridge')?.stage, `after ${days} days ${JSON.stringify(r.projects.view())}`).toBe('done');
    expect(r.projects.bridges().length).toBe(1); expect(r.verbs.s.regions.some((g) => g.biome === 'far bank')).toBe(true);
    expect(r.projects.get('bridge')!.doneDay).toBeGreaterThan(r.projects.get('beacon')!.doneDay);
  }, 240000);
});
