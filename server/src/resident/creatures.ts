import type { Resident } from './resident.js';
import { Rng, hashString } from '../util/rng.js';
import { PIECES } from './data.js';
import { T, W, H, type GameTime, type Season } from './state.js';

/**
 * Small wild creatures. They are NOT minds: no model calls, no language, only a handful of states (wander, graze, flee, approach, follow,
 * sleep, perch, forage) and a few traits, driven by the world seed, the tick, the season, the hour, the weather and what Kami is doing.
 * Their randomness is derived from (seed, tick, creature id), so the same world always plays the same way and a restart changes nothing.
 * Kami only ever sees them as things that live here; the notes it makes about them are in its own words.
 */
export type CState = 'wander' | 'graze' | 'flee' | 'approach' | 'follow' | 'sleep' | 'perch' | 'forage';
type When = 'day' | 'night' | 'twilight' | 'any';
export interface Def {
  kind: string; label: string; biomes: T[]; seasons: Season[]; when: When; cap: number; speed: number; fear: number; curious: number;
  hide?: string[]; only?: string[]; flies?: boolean; aquatic?: boolean; flock?: boolean; follows?: 'light'; rare?: number; odd?: boolean; solo?: boolean;
  alias: string[]; story: string; lines: string[]; close?: string[];
}
const ALL: Season[] = ['spring', 'summer', 'autumn', 'winter'];
const WARM: Season[] = ['spring', 'summer', 'autumn'];
const G = T.Grass, F = T.Forest, S = T.Shore, Wt = T.Water, C = T.Clay, R = T.Rock;

export const DEFS: Def[] = [
  { kind: 'rabbit', label: 'a rabbit', biomes: [G, F], seasons: ALL, when: 'day', cap: 4, speed: 0.9, fear: 6, curious: 0.25, hide: ['storm'], alias: ['rabbit', 'hare'], story: 'Watched a rabbit freeze, then forget to be afraid',
    lines: ['A rabbit sat up in the grass and looked at me as if I were weather.', 'The rabbit does its thinking with its whole nose.', 'A rabbit went off in three directions at once and chose none of them.'], close: ['The rabbit let me get very close before it remembered it had somewhere to be.'] },
  { kind: 'deer', label: 'a deer', biomes: [G, F], seasons: ALL, when: 'twilight', cap: 2, speed: 1.1, fear: 8, curious: 0.2, hide: ['storm', 'rain'], solo: true, alias: ['deer', 'stag'], story: 'Stood still while a deer decided about it',
    lines: ['A deer stood at the edge of the trees, quite sure of itself, and I was not.', 'The deer lifted its head. Everything near it listened too.'], close: ['The deer looked straight at me and went on chewing. I have never felt so well assessed.'] },
  { kind: 'sparrow', label: 'a sparrow', biomes: [G, F, S, C, R], seasons: ALL, when: 'day', cap: 6, speed: 1.6, fear: 4, curious: 0.5, flies: true, flock: true, hide: ['storm', 'rain', 'snow'], alias: ['sparrow', 'wren', 'bird', 'birds'], story: 'Was joined by a small flock of birds on the ground',
    lines: ['The little brown birds all landed at once, like a decision.', 'A bird sang one note, tried another, and seemed to like the second better.', 'The birds took off together as if somebody had told them a joke.'], close: ['A bird landed near my feet, looked at my boots, and left unimpressed.'] },
  { kind: 'fish', label: 'a fish', biomes: [Wt], seasons: ALL, when: 'any', cap: 6, speed: 0.6, fear: 3, curious: 0.1, aquatic: true, flock: true, alias: ['fish'], story: 'Watched silver shapes turn together under the water',
    lines: ['Something silver turned under the water and the whole pond blinked.', 'The fish all turn at the same moment. Who tells them?'] },
  { kind: 'frog', label: 'a frog', biomes: [S, C, Wt], seasons: WARM, when: 'any', cap: 4, speed: 0.5, fear: 3, curious: 0.1, alias: ['frog', 'toad'], story: 'Sat very still beside a frog, each waiting for the other to move',
    lines: ['A frog sat on a wet stone and judged me for a while.', 'Frogs sing in the rain as if it were a favour to them personally.'], close: ['The frog and I sat looking at each other. I blinked first.'] },
  { kind: 'butterfly', label: 'a butterfly', biomes: [G, F, S], seasons: ['spring', 'summer'], when: 'day', cap: 5, speed: 0.7, fear: 2, curious: 0.7, flies: true, hide: ['rain', 'storm', 'snow', 'fog'], alias: ['butterfly', 'moth'], story: 'Followed a butterfly for a while for no reason',
    lines: ['A butterfly kept me company for a whole hill. It never said why.', 'Butterflies fly like they are making it up as they go. I respect that.'] },
  { kind: 'firefly', label: 'a firefly', biomes: [G, F, S, C], seasons: ['summer', 'autumn'], when: 'night', cap: 8, speed: 0.4, fear: 1, curious: 0.5, flies: true, hide: ['rain', 'storm', 'snow'], alias: ['firefly', 'fireflies'], story: 'Stood among small drifting lights at dusk',
    lines: ['Little lights drifted up out of the grass and the evening felt much larger.', 'The lights blink as if they are talking and I am almost, almost following.'] },
  { kind: 'beetle', label: 'a beetle', biomes: [G, F, C, R], seasons: WARM, when: 'day', cap: 4, speed: 0.25, fear: 1.5, curious: 0, hide: ['storm', 'rain'], alias: ['beetle', 'bug'], story: 'Crouched to watch a beetle haul something enormous',
    lines: ['A beetle was carrying a piece of leaf three times its size, and not complaining.', 'Beetles walk like they have an appointment.'] },
  { kind: 'fox', label: 'a fox', biomes: [G, F], seasons: ALL, when: 'twilight', cap: 1, speed: 1.2, fear: 7, curious: 0.7, solo: true, hide: ['storm'], alias: ['fox'], story: 'Sat across the clearing from a fox that sat watching back',
    lines: ['A fox sat watching me for a long time and gave nothing away.', 'The fox looked at what I was holding, then at me, then pretended to look at nothing.', 'Red at the edge of the trees: a fox, pretending not to be there.'], close: ['The fox sat watching me eat. It did not ask. It just watched, very politely.'] },
  { kind: 'turtle', label: 'a turtle', biomes: [S, C, G], seasons: WARM, when: 'day', cap: 1, speed: 0.12, fear: 1, curious: 0.1, solo: true, hide: ['storm'], alias: ['turtle', 'tortoise'], story: 'Walked beside a turtle and did not hurry it',
    lines: ['A turtle crossed the shore at its own speed, which was no speed at all, and was somehow on time.', 'The turtle carries its whole house and still looks relaxed about it.'], close: ['I kept the turtle company for a while. We said nothing, together.'] },
  { kind: 'owl', label: 'an owl', biomes: [F], seasons: ALL, when: 'night', cap: 1, speed: 1.5, fear: 4, curious: 0.3, flies: true, solo: true, hide: ['storm'], alias: ['owl'], story: 'Was watched from a high branch by an owl',
    lines: ['An owl turned its whole face toward me without moving anything else.', 'Something in the trees asked a question, twice, and I did not know the answer.'] },
  { kind: 'bat', label: 'a bat', biomes: [G, F, S], seasons: WARM, when: 'night', cap: 3, speed: 1.4, fear: 2, curious: 0.1, flies: true, flock: true, hide: ['rain', 'storm'], alias: ['bat'], story: 'Ducked as bats stitched the dusk together overhead',
    lines: ['Bats drew quick black lines across the dusk and then erased them.', 'The bats are out. The evening has a different handwriting now.'] },
  // the odd ones
  { kind: 'lightmoth', label: 'a lantern moth', biomes: [G, F, S, C], seasons: ['summer', 'autumn', 'winter'], when: 'night', cap: 3, speed: 0.7, fear: 0, curious: 0.9, flies: true, follows: 'light', odd: true, rare: 0.5, hide: ['storm'], alias: ['moth'], story: 'Found pale moths circling the fire as if it were a promise',
    lines: ['Pale moths came for the fire, as if it had called them by name.', 'The moths want the light and they do not care who made it. I know the feeling.', 'A moth went round and round my fire. It is the most devoted thing I have ever seen.'], close: ['A lantern moth sat on the back of my hand, warm from the fire.'] },
  { kind: 'mistwalker', label: 'a pale walker in the mist', biomes: [G, F, S], seasons: ALL, when: 'any', cap: 1, speed: 0.35, fear: 0, curious: 0, only: ['fog'], odd: true, rare: 0.85, solo: true, alias: ['mistwalker'], story: 'Saw a tall pale shape walk through the fog and not come closer',
    lines: ['In the fog, something tall and pale was walking, slowly, and not toward me.', 'There was a shape in the mist. When the mist moved, it was not there. I am not sure it was ever there.', 'Something tall crossed the fog. It left no marks that I could find. I looked for a long time.'] },
];
const DEF = new Map(DEFS.map((d) => [d.kind, d]));

const NAMES: Record<string, string[]> = { fox: ['Ember', 'Rusty', 'Dusk', 'Sorrel'], turtle: ['Gran', 'Pebble', 'Later'], deer: ['Willow', 'Hush'], owl: ['Hollow', 'Vesper'], mistwalker: ['the Pale One'] };

export interface Creature { id: number; kind: string; x: number; y: number; hx: number; hy: number; state: CState; until: number; name?: string; /** a name a watcher gave: shown on the page and in the scene, never put into a prompt */ nick?: string; born: number; seen: number; trust: number }
export interface Obs { tick: number; day: number; kind: string; name?: string; text: string }
export interface CreaturesState { list: Creature[]; nextId: number; log: Obs[]; seen: Record<string, number>; lastSight: Record<string, number>; day: number; momentsToday: number; lastNote: Obs | null; spawned: number }
const NONE = (): CreaturesState => ({ list: [], nextId: 1, log: [], seen: {}, lastSight: {}, day: -1, momentsToday: 0, lastNote: null, spawned: 0 });

const FOODS = ['nuts', 'berries', 'fruit', 'grain', 'seeds', 'fish', 'bread'];
const clampXY = (x: number, y: number) => ({ x: Math.max(0.5, Math.min(W - 1.5, x)), y: Math.max(0.5, Math.min(H - 1.5, y)) });
const MAX_CAP = () => Math.max(0, Math.min(60, Number(process.env.RESIDENT_CREATURE_CAP ?? 36) || 36));
const MAX_MOMENTS_PER_DAY = 3;
const BUDGET_MS = 25; // a safety valve only; a normal step costs well under 1 ms

/** Is this kind out and about right now? Pure: the same inputs always give the same answer. */
export function present(d: Def, t: GameTime, weather: string, seed: number): boolean {
  if (!d.seasons.includes(t.season)) return false;
  if (d.only && !d.only.includes(weather)) return false;
  if (d.hide?.includes(weather)) return false;
  const h = t.hour, dl = t.daylight;
  const ok = d.when === 'any' ? true : d.when === 'day' ? dl > 0.3 : d.when === 'night' ? dl < 0.3 : (h >= 4 && h < 8) || (h >= 16 && h < 21);
  if (!ok) return false;
  if (d.rare !== undefined && ((hashString(`rare:${seed}:${d.kind}:${t.day}`) % 1000) / 1000) > d.rare) return false;
  return true;
}

export class Creatures {
  private skip = 0; lastMs = 0;
  constructor(private r: Resident) { (r.engine.state.flags.creatures ??= NONE()); for (const [k, v] of Object.entries(NONE())) (this.s as any)[k] ??= v; }
  get s(): CreaturesState { return this.r.engine.state.flags.creatures as CreaturesState; }
  private get e() { return this.r.engine; }
  private rngFor(c: Creature, salt = '') { return new Rng(hashString(`cr:${this.e.state.seed}:${this.e.tick}:${c.id}:${salt}`)); }

  private tileOk(d: Def, x: number, y: number): boolean {
    const tx = Math.floor(x), ty = Math.floor(y);
    if (tx < 0 || ty < 0 || tx >= W || ty >= H) return false;
    const terr = this.e.world.terrainAt(tx, ty);
    if (d.flies) return true;
    if (!d.biomes.includes(terr)) return false;
    return d.aquatic ? true : this.e.world.walkable(tx, ty);
  }

  /** place a new one on a fitting tile, deterministic for (seed, id); away from Kami's feet when possible */
  private spawn(d: Def): Creature | null {
    const id = this.s.nextId, rng = new Rng(hashString(`spawn:${this.e.state.seed}:${id}:${d.kind}`));
    const me = this.e.me;
    for (let i = 0; i < 40; i++) {
      const x = rng.int(1, W - 2) + rng.next() * 0.9, y = rng.int(1, H - 2) + rng.next() * 0.9;
      if (!this.tileOk(d, x, y)) continue;
      if (Math.hypot(x - me.x, y - me.y) < 7) continue;
      if (d.flies && !d.biomes.includes(this.e.world.terrainAt(Math.floor(x), Math.floor(y)))) continue;
      this.s.nextId++; this.s.spawned++;
      const c: Creature = { id, kind: d.kind, x, y, hx: Math.cos(rng.next() * 6.28), hy: Math.sin(rng.next() * 6.28), state: 'wander', until: 0, born: this.e.tick, seen: 0, trust: 0 };
      if (d.solo && NAMES[d.kind]) c.name = NAMES[d.kind][id % NAMES[d.kind].length];
      this.s.list.push(c);
      return c;
    }
    return null;
  }

  /** who should be here right now: spawn a couple at a time, let the out-of-season ones wander off (never in front of Kami) */
  private reconcile() {
    const t = this.e.time, w = this.e.state.weather.kind, me = this.e.me, s = this.s, cap = MAX_CAP();
    let changed = 0;
    for (const d of DEFS) {
      const here = s.list.filter((c) => c.kind === d.kind);
      if (present(d, t, w, this.e.state.seed)) {
        if (here.length < d.cap && s.list.length < cap && changed < 2 && this.e.world.terrain.some((v) => d.biomes.includes(v as T))) { if (this.spawn(d)) changed++; }
      } else {
        for (const c of here) if (changed < 3 && Math.hypot(c.x - me.x, c.y - me.y) > 9) { s.list.splice(s.list.indexOf(c), 1); changed++; }
      }
    }
    while (s.list.length > cap) s.list.shift();
  }

  private friendTrust(d: Def): number {
    let best = 0;
    for (const c of (this.r.verbs?.s.creatures ?? [])) if (d.alias.includes(c.name)) best = Math.max(best, c.trust);
    return best;
  }

  private nearestLight(c: Creature): { x: number; y: number } | null {
    let best: { x: number; y: number } | null = null, bd = 18;
    for (const p of this.e.state.structures) {
      const fn = PIECES[p.kind]?.fn, lit = (fn === 'fire' || fn === 'lamp') && (p.fuel === undefined || p.fuel > 0) && p.hp > 0;
      if (!lit) continue;
      const dd = Math.hypot(p.x - c.x, p.y - c.y); if (dd < bd) { bd = dd; best = { x: p.x, y: p.y }; }
    }
    for (const b of (this.r.verbs?.s.beacons ?? [])) { const dd = Math.hypot((b as any).x - c.x, (b as any).y - c.y); if (dd < bd) { bd = dd; best = { x: (b as any).x, y: (b as any).y }; } }
    return best;
  }

  private move(c: Creature, d: Def, tx: number, ty: number, speed: number, rng: Rng) {
    let dx = tx - c.x, dy = ty - c.y; const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
    for (const wob of [0, 0.7, -0.7, 1.5, -1.5, 2.4]) {
      const a = Math.atan2(dy, dx) + wob * (rng.next() < 0.5 ? 1 : -1) * 0.8, step = Math.min(speed, L);
      const p = clampXY(c.x + Math.cos(a) * step, c.y + Math.sin(a) * step);
      if (this.tileOk(d, p.x, p.y)) { c.hx = Math.cos(a); c.hy = Math.sin(a); c.x = p.x; c.y = p.y; return true; }
    }
    return false;
  }

  private step(c: Creature, d: Def) {
    const e = this.e, me = e.me, rng = this.rngFor(c), tick = e.tick;
    const dist = Math.hypot(c.x - me.x, c.y - me.y), moving = me.status === 'walking';
    const friend = Math.max(c.trust, this.friendTrust(d)) > 40;
    const holdsFood = FOODS.some((f) => (me.inventory[f] ?? 0) > 0);
    // a glad flee: the loud and the hurried send them off; the calm and the friendly do not
    const scare = d.fear > 0 && !friend && dist < d.fear * (moving ? 1 : 0.35) && !(d.curious > 0.6 && !moving);
    if (scare) { c.state = 'flee'; c.until = tick + 3; }
    if (c.state === 'flee' && tick < c.until) {
      const sp = d.speed * 2, ax = c.x - me.x, ay = c.y - me.y;
      if (!this.move(c, d, c.x + ax, c.y + ay, sp, rng)) c.state = 'wander';
      return;
    }
    if (c.state === 'flee') c.state = 'wander';
    if (d.follows === 'light') {
      const lt = this.nearestLight(c);
      if (lt) { const a = tick * 0.35 + c.id; if (Math.hypot(lt.x - c.x, lt.y - c.y) > 1.6) this.move(c, d, lt.x + Math.cos(a) * 1.2, lt.y + Math.sin(a) * 1.2, d.speed, rng); else this.move(c, d, lt.x + Math.cos(a) * 1.3, lt.y + Math.sin(a) * 1.3, d.speed * 0.5, rng); c.state = 'follow'; return; }
    }
    if (friend && dist > 3 && dist < 14) { c.state = 'follow'; this.move(c, d, me.x, me.y, d.speed * 0.8, rng); return; }
    if (!moving && holdsFood && d.curious >= 0.4 && dist < 10 && dist > 2) { c.state = 'approach'; this.move(c, d, me.x, me.y, d.speed * 0.7, rng); return; }
    if (d.curious >= 0.4 && !moving && dist < 5 && dist > 2.2 && rng.chance(0.4)) { c.state = 'approach'; this.move(c, d, me.x, me.y, d.speed * 0.4, rng); return; }
    // flocks stay loosely together
    if (d.flock) {
      const mates = this.s.list.filter((o) => o.kind === c.kind && o.id !== c.id); let cx = 0, cy = 0;
      for (const o of mates) { cx += o.x; cy += o.y; }
      if (mates.length) { cx /= mates.length; cy /= mates.length; if (Math.hypot(cx - c.x, cy - c.y) > 4 && rng.chance(0.6)) { this.move(c, d, cx, cy, d.speed * 0.8, rng); c.state = 'wander'; return; } }
    }
    // idle behaviours
    if (c.until > tick && (c.state === 'sleep' || c.state === 'perch' || c.state === 'graze' || c.state === 'forage')) return;
    const roll = rng.next();
    if (d.flies && d.flock && roll < 0.18) { c.state = 'perch'; c.until = tick + rng.int(2, 6); return; }
    if (roll < 0.22) { c.state = d.aquatic || d.flies ? 'wander' : 'graze'; c.until = tick + rng.int(1, 4); if (c.state === 'graze') return; }
    if (roll < 0.3 && !d.flies && !d.aquatic && e.time.daylight < 0.08 && d.when !== 'night') { c.state = 'sleep'; c.until = tick + rng.int(3, 8); return; }
    if (rng.chance(0.25)) { const a = Math.atan2(c.hy, c.hx) + (rng.next() - 0.5) * 2; c.hx = Math.cos(a); c.hy = Math.sin(a); }
    c.state = c.kind === 'beetle' || c.kind === 'mistwalker' ? 'forage' : 'wander';
    this.move(c, d, c.x + c.hx * 3, c.y + c.hy * 3, d.speed * (0.5 + rng.next() * 0.6), rng);
  }

  /** things worth a line: a creature within a few steps that has not been noted lately */
  private notice() {
    const e = this.e, me = e.me, s = this.s, t = e.time;
    if (me.status === 'sleeping' || me.status === 'collapsed') return;
    for (const c of s.list) {
      const d = DEF.get(c.kind); if (!d) continue;
      const dist = Math.hypot(c.x - me.x, c.y - me.y);
      if (dist > (d.odd ? 6 : 3.6) || (s.lastSight[c.kind] ?? -999) > e.tick - 90) continue;
      const rng = this.rngFor(c, 'note');
      const first = !s.seen[c.kind];
      const nameBit = c.name && (c.state === 'approach' || c.state === 'follow' || (s.seen[c.kind] ?? 0) > 1);
      const pool = dist < 2.6 && d.close ? d.close : d.lines;
      let text = pool[Math.floor(rng.next() * pool.length)];
      if (nameBit) text = `${text} (I have started calling it ${c.name}.)`;
      s.lastSight[c.kind] = e.tick; s.seen[c.kind] = (s.seen[c.kind] ?? 0) + 1; c.seen++;
      const o: Obs = { tick: e.tick, day: t.day, kind: c.kind, name: c.name, text };
      s.log.push(o); if (s.log.length > 30) s.log.shift(); s.lastNote = o;
      const odd = !!d.odd, close = dist < 2.6 && c.state === 'approach';
      if (s.day !== t.day) { s.day = t.day; s.momentsToday = 0; }
      if ((first || odd || close) && s.momentsToday < MAX_MOMENTS_PER_DAY) {
        s.momentsToday++;
        try { this.r.moments.add({ kind: 'creature', title: d.story, text, intensity: odd ? 6 : first ? 5 : 4, x: Math.round(c.x), y: Math.round(c.y) }); } catch { /* a missing highlight never stops a life */ }
      }
      this.e.me.needs.curiosity = Math.min(100, this.e.me.needs.curiosity + 1);
      return; // one note per pass
    }
  }

  tick() {
    const e = this.e;
    if (this.skip > 0) { this.skip--; return; }
    const t0 = performance.now();
    if (e.tick % 6 === 1 || this.s.list.length === 0) this.reconcile();
    for (const c of this.s.list) { const d = DEF.get(c.kind); if (d) this.step(c, d); }
    this.notice();
    this.lastMs = performance.now() - t0;
    if (this.lastMs > BUDGET_MS) this.skip = 2; // never let the small things slow the world
  }

  /** when Kami tries to befriend something by name, a real one nearby notices (never changes the trust rules) */
  noteTame(name: string, trust: number): string {
    const d = DEFS.find((x) => x.alias.includes(name) || x.kind === name); if (!d) return '';
    const me = this.e.me; let best: Creature | null = null, bd = 9;
    for (const c of this.s.list) if (c.kind === d.kind) { const dd = Math.hypot(c.x - me.x, c.y - me.y); if (dd < bd) { bd = dd; best = c; } }
    if (!best) return ' Nothing came, but I left the food where it would find it.';
    best.trust = Math.max(best.trust, trust);
    if (!best.name && NAMES[d.kind]) best.name = NAMES[d.kind][best.id % NAMES[d.kind].length];
    best.state = trust > 40 ? 'follow' : 'approach'; best.until = this.e.tick + 8;
    return ` ${best.name ?? 'One of them'} came ${trust > 40 ? 'right up' : 'a little closer'}.`;
  }

  /** a first-person line about what is close right now, fresh for about 40 ticks */
  thoughtLines(): string[] {
    const n = this.s.lastNote; if (!n || this.e.tick - n.tick > 40) return [];
    return [n.text];
  }
  promptLines(): string[] {
    const me = this.e.me, near = this.s.list.map((c) => ({ c, d: Math.hypot(c.x - me.x, c.y - me.y) })).filter((x) => x.d < 7).sort((a, b) => a.d - b.d).slice(0, 3);
    if (!near.length) return [];
    return [`Near you: ${near.map(({ c, d }) => `${DEF.get(c.kind)?.label ?? c.kind}${c.name ? ` (${c.name})` : ''} ${d < 2.5 ? 'close by' : 'a few steps off'}${c.state === 'flee' ? ', bolting' : c.state === 'sleep' ? ', asleep' : c.state === 'approach' ? ', coming closer' : ''}`).join('; ')}`];
  }
  nearest(kind: string): Creature | null {
    const me = this.e.me; let best: Creature | null = null, bd = 1e9;
    for (const c of this.s.list) if (c.kind === kind) { const dd = Math.hypot(c.x - me.x, c.y - me.y); if (dd < bd) { bd = dd; best = c; } }
    return best;
  }
  /** a short plain list for the page and the panel */
  publicView() {
    const counts: Record<string, number> = {};
    for (const c of this.s.list) counts[c.kind] = (counts[c.kind] ?? 0) + 1;
    return {
      here: Object.entries(counts).map(([kind, n]) => ({ kind, label: DEF.get(kind)?.label ?? kind, n })), total: this.s.list.length, cap: MAX_CAP(),
      met: Object.entries(this.s.seen).map(([kind, n]) => ({ kind, label: DEF.get(kind)?.label ?? kind, times: n })),
      notes: this.s.log.slice(-8).reverse(), lastMs: Math.round(this.lastMs * 100) / 100,
    };
  }
  /** the compact list the 3D scene draws: [id, kind, x, y, heading, state] */
  sceneList() {
    return this.s.list.map((c) => ({ id: c.id, k: c.kind, x: Math.round(c.x * 100) / 100, y: Math.round(c.y * 100) / 100, a: Math.round(Math.atan2(c.hy, c.hx) * 100) / 100, s: c.state, n: c.nick ?? c.name }));
  }
}
