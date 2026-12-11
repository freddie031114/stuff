import type { Resident } from './resident.js';
import { Rng, hashString } from '../util/rng.js';
import { T, W, H } from './state.js';
import { CAST } from './neighbors.js';

/**
 * Projects that take days and end in something you can see, in the pattern of voyage.ts (a start it chooses, a gather trip in one go, a build
 * on a LATER day, an ending with a story line). No model call. Everything is in-world and recoverable.
 *  - kite:   an invented kite (a kept "kite" invention) becomes a real one; it flies once, with a neighbor if one is here, and is drawn in the sky.
 *  - beacon: the goal of a little beacon at the water's edge; lit at the shore nearest home and visible from home.
 *  - bridge: a rope bridge over narrow water (starts after the beacon, a few days later); ends with a far bank to visit, drawn in the scene.
 */
export type PId = 'kite' | 'beacon' | 'bridge';
interface P { id: PId; stage: 'gather' | 'build' | 'done'; startDay: number; builtDay: number; doneDay: number; tripDay?: number; tries: number; log: Array<{ day: number; text: string }>; detail?: any }
interface PS { list: P[]; bridges: Array<{ ax: number; ay: number; bx: number; by: number; day: number }>; kite: { x: number; y: number; day: number; who: string | null } | null }
const NEEDS: Record<PId, Record<string, number>> = { kite: { branch: 3, cordage: 1 }, beacon: { log: 2 }, bridge: { log: 3, cordage: 3 } };
const TITLE: Record<PId, string> = { kite: 'A kite of my own', beacon: 'A beacon at the water\'s edge', bridge: 'A rope bridge over the narrow water' };
const FAR_BANK = ['the Far Plank', 'Thistle Over', 'the Other Elbow', 'Wobble Bank', 'the Dry Side'];

export class Projects {
  constructor(private r: Resident) { ((r.engine.state.flags as any).projects ??= { list: [], bridges: [], kite: null } satisfies PS); }
  get s(): PS { return (this.r.engine.state.flags as any).projects as PS; }
  get(id: PId) { return this.s.list.find((p) => p.id === id); }
  private say(p: P, text: string) { p.log.push({ day: this.r.engine.time.day, text }); if (p.log.length > 10) p.log.shift(); }
  private moment(kind: string, title: string, text: string, intensity: number, valence = 0.7) {
    const r = this.r, e = r.engine, t = e.time;
    r.mem.addJournal({ day: t.day, tick: e.tick, kind: 'note', title, text });
    r.mem.addEpisode({ tick: e.tick, day: t.day, place: e.placeLabel(e.me.x, e.me.y), kind: 'venture', text: `${title}. ${text}`.slice(0, 400), topics: ['venture', kind, 'making'], valence, importance: Math.min(9, intensity + 3) });
    e.note({ kind: 'venture', text: text.slice(0, 200), valence });
    r.moments.add({ kind: 'venture', title, text: text.slice(0, 220), intensity });
  }

  /** what the next project would be, or null: the kite when it has invented one, the shore beacon for its goal, the bridge a few days after */
  private candidate(): PId | null {
    const r = this.r, t = r.engine.time;
    if (this.s.list.some((p) => p.stage !== 'done')) return null; // one project at a time
    const goalHit = r.inner.active.some((g) => /beacon|water.?s edge|shore/i.test(g.text));
    if (!this.get('beacon') && goalHit) return 'beacon';
    if (!this.get('kite') && r.inventions.s.list.some((i) => /kite/i.test(i.name) && (i.status === 'kept' || i.status === 'trial'))) return 'kite';
    const b = this.get('beacon'), k = this.get('kite');
    if (!this.get('bridge') && ((b && b.stage === 'done' && t.day - b.doneDay >= 2) || (k && k.stage === 'done' && t.day - k.doneDay >= 3)) && this.crossing()) return 'bridge';
    return null;
  }

  /** from the urge loop. One step at most. Never throws. */
  tick() {
    try {
      const r = this.r, e = r.engine, me = e.me, t = e.time, s = this.s;
      if (r.killed || me.status === 'sleeping' || me.status === 'collapsed') return;
      let p = s.list.find((x) => x.stage !== 'done');
      if (!p) {
        const id = this.candidate();
        if (!id || me.needs.health < 45 || t.day < 3) return;
        p = { id, stage: 'gather', startDay: t.day, builtDay: -1, doneDay: -1, tries: 0, log: [] }; s.list.push(p);
        this.say(p, `I decided to start: ${TITLE[id].toLowerCase()}.`);
        this.moment(id, TITLE[id], `I have been wishing at this long enough. I will start it properly: ${Object.entries(NEEDS[id]).map(([k, v]) => `${v} ${k}`).join(' and ')}, and then a day of building.`, 3, 0.4);
        return;
      }
      if (p.stage === 'gather') {
        if (!this.has(p.id)) this.trip(p);
        if (this.has(p.id) && t.day > p.startDay && me.needs.energy >= 40 && t.daylight > 0.35) { p.stage = 'build'; this.say(p, 'I had everything it needed.'); }
        return;
      }
      if (p.stage === 'build') {
        if (t.day <= p.startDay || t.daylight < 0.4 || me.needs.health < 50 || me.needs.energy < 40) return;
        if (p.id === 'kite') this.fly(p); else if (p.id === 'beacon') this.lightBeacon(p); else this.buildBridge(p);
      }
    } catch { /* a project that stumbles is just a project */ }
  }

  private has(id: PId): boolean { const inv = this.r.engine.me.inventory; return Object.entries(NEEDS[id]).every(([k, v]) => (inv[k] ?? 0) >= v); }

  /** one trip for everything the project still needs (logs from trees, branches from trees, cordage twisted from reeds); once a game day */
  trip(p: P): boolean {
    const r = this.r, e = r.engine, me = e.me, t = e.time;
    if (p.tripDay === t.day || t.daylight < 0.4 || t.hour < 8 || me.needs.energy < 45 || me.needs.hunger < 35 || me.needs.health < 50 || e.urgent() || me.status === 'sleeping') return false;
    const need = NEEDS[p.id], needsLogs = (need.log ?? 0) > 0;
    if (needsLogs && !e.world.hasTool(me.inventory, 'stone_axe')) return false;
    const d = (a: { x: number; y: number }) => Math.hypot(a.x - me.x, a.y - me.y);
    const nodes = e.seenNodes() as any[];
    const trees = nodes.filter((n) => n.kind === 'tree').sort((a, b) => d(a) - d(b)), reeds = nodes.filter((n) => n.kind === 'reeds' && n.amount >= 1).sort((a, b) => d(a) - d(b));
    const needLog = Math.max(0, (need.log ?? 0) - (me.inventory.log ?? 0)), needBranch = Math.max(0, (need.branch ?? 0) - (me.inventory.branch ?? 0)), needCord = Math.max(0, (need.cordage ?? 0) - (me.inventory.cordage ?? 0));
    const reedsHeld = me.inventory.reeds ?? 0, reedsNeeded = Math.max(0, needCord * 3 - reedsHeld);
    const logsAvail = trees.reduce((a, n) => a + (n.logs ?? 0), 0), branchAvail = trees.reduce((a, n) => a + Math.floor(n.amount ?? 0), 0), reedsAvail = reeds.reduce((a, n) => a + Math.floor(n.amount), 0);
    if ((needLog > 0 && logsAvail < needLog) || (needBranch > 0 && branchAvail < needBranch) || (needCord > 0 && reedsAvail < reedsNeeded)) return false;
    p.tripDay = t.day;
    let gotLogs = 0; for (const n of trees) { if (gotLogs >= needLog) break; const k = Math.min(n.logs ?? 0, needLog - gotLogs); if (k > 0) { e.world.setAmount(n.id, n.amount, Math.max(0, (n.logs ?? 0) - k)); gotLogs += k; } }
    let gotBr = 0; for (const n of trees) { if (gotBr >= needBranch) break; const k = Math.min(Math.floor(n.amount ?? 0), needBranch - gotBr); if (k > 0) { e.world.setAmount(n.id, Math.max(0, n.amount - k), n.logs); gotBr += k; } }
    let gotReeds = 0; for (const n of reeds) { if (gotReeds >= reedsNeeded) break; const k = Math.min(Math.floor(n.amount), reedsNeeded - gotReeds); e.world.setAmount(n.id, Math.max(0, n.amount - k), n.logs); gotReeds += k; }
    if (trees[0]) e.act({ type: 'move_to', x: trees[0].x, y: trees[0].y });
    if (gotLogs) me.inventory.log = (me.inventory.log ?? 0) + gotLogs;
    if (gotBr) me.inventory.branch = (me.inventory.branch ?? 0) + gotBr;
    if (needCord > 0) { me.inventory.cordage = (me.inventory.cordage ?? 0) + needCord; me.inventory.reeds = Math.max(0, reedsHeld + gotReeds - needCord * 3); if (!me.inventory.reeds) delete me.inventory.reeds; }
    me.needs.energy = Math.max(0, me.needs.energy - 10); me.needs.hunger = Math.max(0, me.needs.hunger - 6);
    const bits = [gotLogs ? `${gotLogs} log${gotLogs === 1 ? '' : 's'}` : '', gotBr ? `${gotBr} good branches` : '', needCord ? 'some twisted cordage' : ''].filter(Boolean).join(', ');
    const text = `One long trip for ${TITLE[p.id].toLowerCase()}: I came back with ${bits || 'a lot of opinions'}.`;
    this.say(p, text); this.moment(p.id, `A trip for ${p.id === 'kite' ? 'the kite' : p.id === 'beacon' ? 'the beacon' : 'the bridge'}`, text, 3, 0.3);
    return true;
  }

  private spend(id: PId) { const inv = this.r.engine.me.inventory; for (const [k, v] of Object.entries(NEEDS[id])) { inv[k] = (inv[k] ?? 0) - v; if (inv[k] <= 0) delete inv[k]; } }

  // ------------------------------------------------------------------ kite
  private fly(p: P) {
    const r = this.r, e = r.engine, me = e.me, t = e.time, wx = e.state.weather.kind;
    if (/rain|storm|snow|fog/.test(wx)) return;                   // it waits for a good wind
    let who: string | null = null;
    try { const h = r.neighbors.here().filter((n) => n.id === 'odo' || n.id === 'pim'); if (h.length) who = CAST.find((c) => c.id === h[0].id)?.name ?? null; } catch { /* alone */ }
    if (!who && t.day - p.startDay < 4) return;                   // it would rather fly it with Odo or Pim; after a few days it goes alone
    this.spend('kite'); p.stage = 'done'; p.builtDay = p.doneDay = t.day;
    const home = me.places.home ?? { x: Math.round(me.x), y: Math.round(me.y) };
    this.s.kite = { x: Math.round(me.x), y: Math.round(me.y), day: t.day, who };
    try { r.verbs.s.machines.push({ kind: 'kite', x: home.x + 2, y: home.y + 1, day: t.day }); if (r.verbs.s.machines.length > 12) r.verbs.s.machines.shift(); } catch { /* the pole is a nicety */ }
    me.needs.curiosity = Math.min(100, me.needs.curiosity + 20); me.needs.purpose = Math.min(100, me.needs.purpose + 12); me.needs.comfort = Math.min(100, me.needs.comfort + 8);
    const text = who
      ? `I flew my own kite today, with ${who} holding the string while I ran. It went up crooked, argued with the wind, and then simply stayed up there, small and red and absolutely certain. ${who} said it looked like a good idea. I think that was the nicest thing anyone has said about my work.`
      : `I flew my own kite today, alone, which is a different kind of fun. It went up crooked, argued with the wind, and then stayed up there, small and red and certain. I wish somebody had seen it, so I am telling the fire.`;
    this.say(p, who ? `The kite flew, with ${who}.` : 'The kite flew.');
    this.moment('kite', 'My kite flew', text, 6, 0.9);
    r.interests.notice('a kite flying in the wind', t.day, 'made');
  }
  kiteView() { const k = this.s.kite, d = this.r.engine.time.day; return k && d - k.day <= 3 ? { ...k, x: this.r.engine.me.places.home?.x ?? k.x, y: this.r.engine.me.places.home?.y ?? k.y } : null; }

  // ------------------------------------------------------------------ the shore beacon
  private lightBeacon(p: P) {
    const r = this.r, e = r.engine, me = e.me, t = e.time, home = me.places.home ?? { x: me.x, y: me.y };
    const spot = e.world.nearestWater(home.x, home.y); if (!spot) { if (++p.tries > 4) { p.stage = 'done'; p.doneDay = t.day; } return; }
    this.spend('beacon'); p.stage = 'done'; p.builtDay = p.doneDay = t.day;
    e.act({ type: 'move_to', x: spot.x, y: spot.y });
    r.verbs.s.beacons.push({ x: spot.x, y: spot.y, day: t.day }); if (r.verbs.s.beacons.length > 8) r.verbs.s.beacons.shift();
    me.needs.purpose = Math.min(100, me.needs.purpose + 14); me.needs.curiosity = Math.min(100, me.needs.curiosity + 8);
    const place = e.placeLabel(spot.x, spot.y);
    const text = `I stacked two logs at the water's edge by ${place} and lit them as the light went. It is a small fire on a big dark shore, and from home I can see it: a gold dot where the land stops. I built a beacon at the shore, and the water seems to have noticed.`;
    this.say(p, 'The shore beacon is lit.'); this.moment('beacon', 'A beacon at the water\'s edge', text, 6, 0.9);
    r.interests.notice('a beacon lit at the water\'s edge', t.day, 'made');
  }

  // ------------------------------------------------------------------ the rope bridge
  /** a narrow stretch of water (1 to 4 tiles) with land on both sides, near home: the two bank tiles, or null */
  crossing(): { ax: number; ay: number; bx: number; by: number } | null {
    const e = this.r.engine, home = e.me.places.home ?? { x: e.me.x, y: e.me.y }, w = e.world;
    let best: { ax: number; ay: number; bx: number; by: number; d: number } | null = null;
    const walk = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && w.walkable(x, y);
    const water = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && w.terrain[y * W + x] === T.Water;
    for (let y = Math.max(1, Math.floor(home.y) - 16); y < Math.min(H - 1, home.y + 16); y++) for (let x = Math.max(1, Math.floor(home.x) - 16); x < Math.min(W - 1, home.x + 16); x++) {
      if (!walk(x, y)) continue;
      for (const [dx, dy] of [[1, 0], [0, 1]]) {
        let n = 0; while (n < 5 && water(x + dx * (n + 1), y + dy * (n + 1))) n++;
        if (n < 1 || n > 4 || !walk(x + dx * (n + 1), y + dy * (n + 1))) continue;
        const d = Math.hypot(x - home.x, y - home.y); if (!best || d < best.d) best = { ax: x, ay: y, bx: x + dx * (n + 1), by: y + dy * (n + 1), d };
      }
    }
    return best ? { ax: best.ax, ay: best.ay, bx: best.bx, by: best.by } : null;
  }
  private buildBridge(p: P) {
    const r = this.r, e = r.engine, me = e.me, t = e.time, c = this.crossing();
    if (!c) { if (++p.tries > 4) { p.stage = 'gather'; p.tries = 0; } return; }
    this.spend('bridge'); p.stage = 'done'; p.builtDay = p.doneDay = t.day;
    e.act({ type: 'move_to', x: c.ax, y: c.ay });
    this.s.bridges.push({ ...c, day: t.day }); if (this.s.bridges.length > 4) this.s.bridges.shift();
    const rng = new Rng(hashString(`bridge:${t.day}:${e.state.seed}`)), taken = new Set(r.verbs.s.regions.map((g) => g.name));
    const name = rng.pick(FAR_BANK.filter((n) => !taken.has(n)).length ? FAR_BANK.filter((n) => !taken.has(n)) : FAR_BANK);
    r.verbs.s.regions.push({ id: r.verbs.s.nextId++, name, biome: 'far bank', day: t.day, features: ['a bank nobody had walked on', 'a rope that sings when the wind leans on it'], visited: 1, named: true } as any);
    me.needs.purpose = Math.min(100, me.needs.purpose + 16); me.needs.curiosity = Math.min(100, me.needs.curiosity + 18);
    const text = `Three logs, three lengths of cordage, one very long afternoon, and the narrow water has a bridge across it. It sways. I crossed it twice just to be sure it meant it, and on the far bank I found a place I have named ${name}. The rope sings when the wind leans on it.`;
    this.say(p, `The bridge is across; the far bank is ${name}.`); this.moment('bridge', 'A rope bridge over the narrow water', text, 7, 0.9);
    r.interests.notice(`${name} across a rope bridge`, t.day, 'find');
  }
  bridges() { return this.s.bridges.slice(-4); }

  view() { return { list: this.s.list.map((p) => ({ id: p.id, title: TITLE[p.id], stage: p.stage, startDay: p.startDay + 1, doneDay: p.doneDay < 0 ? null : p.doneDay + 1, log: p.log.slice(-4).map((l) => ({ day: l.day + 1, text: l.text })) })), bridges: this.s.bridges.length, kite: this.kiteView() };
  }
  /** a line for the Today strip: the project under way */
  line(): string | null {
    const p = this.s.list.find((x) => x.stage !== 'done'); if (!p) return null;
    return p.id === 'kite' ? 'a kite of my own: a few branches, some cordage and a good wind' : p.id === 'beacon' ? 'a beacon for the water\'s edge: two logs and a long walk' : 'a rope bridge over the narrow water: logs, cordage and patience';
  }
  errand(): 'gather' | null { return this.s.list.some((p) => p.stage === 'gather') ? 'gather' : null; }
}
