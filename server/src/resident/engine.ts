import { Rng } from '../util/rng.js';
import { ResidentWorld, NODE_ITEM, generateWorld, type Generated } from './world.js';
import { newState, timeAt, clamp, START, TICKS_PER_DAY, W, H, T, SEASONS, type ResidentState, type NodeKind, type Plan, type Piece, type GameTime, type Blueprint } from './state.js';
import { PIECES, RECIPES, RECIPE_BY_ID, FOODS, BASE_ITEMS, describeInventory, type Recipe } from './data.js';
import type { Action } from './actions.js';

export type Difficulty = 'gentle' | 'normal';
export interface Outcome { tick: number; day: number; kind: string; text: string; topics: string[]; valence: number; arousal: number; importance: number; place: string | null; skill?: string; practice?: number; data?: any }
export interface Result { ok: boolean; msg: string }
export interface EngineEvent { type: 'sleep_start' | 'slept' | 'day' | 'collapse' | 'discovery' | 'built' | 'blueprint' | 'named_place' | 'made' | 'mercy' | 'question' | 'say' | 'goal'; tick: number; day: number; data?: any }

type Step =
  | { t: 'walk'; path: Array<{ x: number; y: number }> }
  | { t: 'work'; n: number; fx: string; a?: any };

const ITEM_TO_KIND: Record<string, NodeKind> = Object.fromEntries(Object.entries(NODE_ITEM).map(([k, v]) => [v, k as NodeKind]));
ITEM_TO_KIND.log = 'tree';
const SEE = 10;
export const BASE_CARRY = 12;

const DIRS = ['E', 'SE', 'S', 'SW', 'W', 'NW', 'N', 'NE'];
export function dirText(dx: number, dy: number): string {
  const a = Math.atan2(dy, dx);
  return DIRS[((Math.round(a / (Math.PI / 4)) % 8) + 8) % 8];
}
const BULKY = new Set([...BASE_ITEMS, ...Object.keys(FOODS)]);
export const carryCount = (inv: Record<string, number>) => Object.entries(inv).reduce((a, [k, n]) => a + (BULKY.has(k) ? n : 0), 0);

export class ResidentEngine {
  readonly world: ResidentWorld;
  readonly state: ResidentState;
  difficulty: Difficulty;
  outcomes: Outcome[] = [];
  events: EngineEvent[] = [];
  recent: string[] = [];
  private seen: Set<number>;
  private lastSeenAt = { x: -1, y: -1 };
  /** how far it sees after dark (a lit lamp widens it); set by what it carries, reset each morning */
  nightSight = 5;

  constructor(opts: { seed: number; difficulty?: Difficulty; state?: ResidentState; gen?: Generated }) {
    this.state = opts.state ?? newState(opts.seed);
    this.world = new ResidentWorld(this.state, opts.gen ?? generateWorld(this.state.seed));
    this.difficulty = opts.difficulty ?? 'gentle';
    this.seen = new Set<number>((this.state.flags.seen as number[]) ?? []);
    this.updateSeen(true);
  }
  get me() { return this.state.me; }
  get tick() { return this.state.tick; }
  get time(): GameTime { return timeAt(this.state.tick); }
  get rng(): Rng { return this.world.rng; }
  private get f() { return this.difficulty === 'gentle' ? 0.7 : 1; }

  // ------------------------------------------------------------------ perception
  private updateSeen(force = false) {
    const { x, y } = this.me;
    if (!force && x === this.lastSeenAt.x && y === this.lastSeenAt.y) return;
    this.lastSeenAt = { x, y };
    const cells = (this.state.flags.cells ??= []) as number[];
    const cell = Math.floor(y / 7) * 10 + Math.floor(x / 7);
    if (!cells.includes(cell)) cells.push(cell);
    const r = this.time.daylight > 0.25 ? SEE : this.nightSight;
    for (const n of this.world.nodesNear(x, y, r)) this.seen.add(n.id);
  }
  /** The nearest 7x7 patch of the world not yet walked through (a place worth exploring), or null. */
  unexploredTarget(): { x: number; y: number } | null {
    const cells = new Set((this.state.flags.cells ?? []) as number[]);
    let best: { x: number; y: number } | null = null, bd = 1e9;
    for (let cy = 0; cy < H / 7; cy++) for (let cx = 0; cx < W / 7; cx++) {
      if (cells.has(cy * 10 + cx)) continue;
      const x = cx * 7 + 3, y = cy * 7 + 3;
      const spot = this.world.walkable(x, y) ? { x, y } : this.world.freeSpotNear(x, y, 3);
      if (!spot) continue;
      const d = Math.hypot(spot.x - this.me.x, spot.y - this.me.y);
      if (d < bd) { bd = d; best = spot; }
    }
    return best;
  }
  seenNodes() {
    return [...this.seen].map((id) => this.world.node(id)).filter((n): n is NonNullable<typeof n> => !!n && !n.dead);
  }
  placeLabel(x: number, y: number): string {
    for (const [name, p] of Object.entries(this.me.places)) if (Math.hypot(p.x - x, p.y - y) <= 4) return name;
    if (this.world.isWaterAdjacent(x, y)) return 'pond';
    const t = this.world.terrainAt(Math.round(x), Math.round(y));
    if (t === T.Forest) return 'forest';
    if (t === T.Rock) return 'hills';
    if (t === T.Clay) return 'clay flats';
    if (t === T.Shore) return 'shore';
    if (Math.hypot(x - START.x, y - START.y) < 6) return 'clearing';
    return 'meadow';
  }

  // ------------------------------------------------------------------ outcomes / events
  private out(o: Partial<Outcome> & { kind: string; text: string }) {
    const t = this.time;
    const full: Outcome = { tick: this.tick, day: t.day, topics: [], valence: 0, arousal: 0.3, importance: 3, place: this.placeLabel(this.me.x, this.me.y), ...o };
    this.outcomes.push(full);
    this.recent.push(full.text);
    if (this.recent.length > 14) this.recent.shift();
  }
  private ev(type: EngineEvent['type'], data?: any) { this.events.push({ type, tick: this.tick, day: this.time.day, data }); }
  /** For the orchestrator: record something that happened outside the engine's own rules. */
  note(o: Partial<Outcome> & { kind: string; text: string }) { this.out(o); }
  drainOutcomes(): Outcome[] { const o = this.outcomes; this.outcomes = []; return o; }
  drainEvents(): EngineEvent[] { const e = this.events; this.events = []; return e; }

  // ------------------------------------------------------------------ the tick
  /** Advance the world one tick (10 game minutes). Pure engine code: survival is never up to the model. */
  step() {
    const before = this.time.day;
    this.state.tick++;
    const t = this.time;
    if (t.day !== before) this.dailyUpdate(t);
    this.updateWeather(t);
    this.runPlan();
    this.decay(t);
    this.updateSeen();
    this.burnFires();
    this.checkCollapse();
    this.world.syncRng();
  }

  /** set by the optional real-weather mirror; null = the world's own weather */
  forcedWeather: 'clear' | 'cloudy' | 'rain' | 'storm' | 'fog' | 'snow' | null = null;

  private updateWeather(t: GameTime) {
    const w = this.state.weather;
    if (this.forcedWeather) { if (w.kind !== this.forcedWeather) this.state.weather = { kind: this.forcedWeather, until: this.tick + 6 }; else w.until = this.tick + 6; return; }
    if (this.tick < w.until) return;
    const r = this.rng;
    const p: Record<string, Array<[typeof w.kind, number]>> = {
      spring: [['clear', 4], ['cloudy', 3], ['rain', 3], ['fog', 1]],
      summer: [['clear', 7], ['cloudy', 2], ['rain', 1], ['storm', 1]],
      autumn: [['clear', 3], ['cloudy', 3], ['rain', 3], ['fog', 2], ['storm', 1]],
      winter: [['clear', 3], ['cloudy', 3], ['snow', 4], ['fog', 1]],
    };
    const kind = r.weighted(p[t.season].map(([k]) => k), p[t.season].map(([, wt]) => wt));
    this.state.weather = { kind, until: this.tick + r.int(8, 36) };
  }

  private awakeWorking() { const s = this.me.status; return s === 'working' ? 1.25 : s === 'walking' ? 1.1 : 1; }
  private decay(t: GameTime) {
    const me = this.me, n = me.needs, f = this.f;
    const asleep = me.status === 'sleeping';
    const sheltered = this.world.sheltered(Math.round(me.x), Math.round(me.y));
    const fire = !!this.world.fireNear(me.x, me.y, 3);
    const bed = !!this.world.stationNear('bed', me.x, me.y, 2);
    const exposed = !sheltered && ['rain', 'storm', 'snow'].includes(this.state.weather.kind);
    const sick = (this.state.flags.sickUntil ?? 0) > this.tick;
    // survival (engine-driven)
    n.hunger = clamp(n.hunger - 0.55 * f * (asleep ? 0.5 : this.awakeWorking()));
    const hot = t.season === 'summer' && t.hour >= 11 && t.hour <= 16 ? 1.25 : 1;
    n.thirst = clamp(n.thirst - 0.9 * f * hot * (asleep ? 0.5 : 1));
    if (asleep) n.energy = clamp(n.energy + 1.4 * (bed ? 1.25 : 1) * (sheltered || fire ? 1 : 0.75) * (n.warmth < 25 ? 0.6 : 1));
    else n.energy = clamp(n.energy - 0.35 * f * (me.status === 'working' ? 1.3 : me.status === 'walking' ? 1.1 : 1));
    const ambient = this.world.ambientTemp() * 100;
    const target = ambient + (sheltered ? 22 : 0) + (fire ? 30 : 0) + (bed ? 5 : 0) - (exposed ? 10 : 0);
    n.warmth = clamp(n.warmth + (target - n.warmth) * 0.12);
    let dmg = 0;
    if (n.hunger <= 0) dmg += 0.6; if (n.thirst <= 0) dmg += 1.0; if (n.warmth < 15) dmg += 0.5; if (n.energy <= 0) dmg += 0.2; if (sick) dmg += 0.3;
    if (dmg > 0) n.health = clamp(n.health - dmg * f);
    else if (n.hunger > 35 && n.thirst > 35 && n.warmth > 30 && !sick) n.health = clamp(n.health + (asleep ? 0.8 : 0.35));
    // inner needs drift; each action refills its own
    n.curiosity = clamp(n.curiosity - 0.16 * (0.6 + me.temperament.curiosity));
    n.social = clamp(n.social - 0.1 * (0.5 + me.temperament.sociability));
    n.creativity = clamp(n.creativity - 0.12);
    n.purpose = clamp(n.purpose - 0.08);
    const comfortTarget = 25 + (sheltered ? 22 : 0) + (bed ? 12 : 0) + (fire ? 10 : 0) + (n.warmth > 50 ? 8 : -12) + (n.hunger > 50 ? 5 : -10) + (n.health < 50 ? -12 : 0) + (exposed ? -15 : 0);
    n.comfort = clamp(n.comfort + (clamp(comfortTarget) - n.comfort) * 0.05);
    // mood: smoothed word
    const satisfied = (n.hunger + n.thirst + n.energy + n.warmth + n.comfort + n.purpose) / 600;
    me.mood.valence = me.mood.valence * 0.97 + (satisfied * 2 - 1) * 0.03;
    me.mood.word = moodWord(me.mood.valence, n);
    if (sheltered && !asleep && me.status === 'idle' && t.hour >= 20 && this.tick % 12 === 0) n.purpose = clamp(n.purpose + 0.5);
  }

  private burnFires() {
    for (const p of this.state.structures) {
      if (PIECES[p.kind]?.fn !== 'fire' || p.hp <= 0) continue;
      if (Math.hypot(p.x - this.me.x, p.y - this.me.y) > 4) continue;
      p.fuel = Math.max(0, (p.fuel ?? 0) - 0.25);
      if (p.fuel < 2 && (this.me.inventory.branch ?? 0) > 0) { this.me.inventory.branch--; p.fuel += 6; }
    }
  }

  private checkCollapse() {
    const me = this.me;
    if (me.needs.health > 0) return;
    const cause = me.needs.thirst <= 0 ? 'thirst' : me.needs.hunger <= 0 ? 'hunger' : me.needs.warmth < 15 ? 'the cold' : 'exhaustion';
    const t = this.time;
    for (const [item, n] of Object.entries(me.inventory)) if (n > 0) this.state.ground.push({ x: Math.round(me.x), y: Math.round(me.y), item, n });
    const lost = describeInventory(me.inventory);
    me.inventory = {};
    const bed = this.state.structures.find((p) => PIECES[p.kind]?.fn === 'bed' && this.world.sheltered(p.x, p.y));
    const spot = bed ? this.world.freeSpotNear(bed.x, bed.y, 3) ?? { x: START.x, y: START.y } : this.world.freeSpotNear(START.x, START.y, 4) ?? { x: START.x, y: START.y };
    me.x = spot.x; me.y = spot.y; me.plan = null; me.status = 'idle';
    me.needs.health = 30; me.needs.hunger = Math.max(me.needs.hunger, 40); me.needs.thirst = Math.max(me.needs.thirst, 45); me.needs.energy = Math.max(me.needs.energy, 40); me.needs.warmth = Math.max(me.needs.warmth, 45);
    me.collapses.push(this.tick);
    this.state.stats.collapses = (this.state.stats.collapses ?? 0) + 1;
    this.out({ kind: 'collapse', text: `Collapsed from ${cause} and woke up ${bed ? 'by the bed' : 'back in the clearing'}, weak and shaken. What I was carrying (${lost}) was left where I fell.`, topics: ['collapse', cause], valence: -0.9, arousal: 0.9, importance: 9 });
    this.ev('collapse', { cause });
    const week = me.collapses.filter((c) => this.tick - c <= 7 * TICKS_PER_DAY);
    if (week.length >= 3) {
      for (let i = 0; i < 2; i++) {
        const s = this.world.freeSpotNear(spot.x, spot.y, 5);
        if (s) this.state.extraNodes.push({ id: this.state.nextId++, kind: i ? 'nut_tree' : 'berry_bush', x: s.x, y: s.y, amount: 6, max: 6 });
      }
      me.collapses = [];
      this.out({ kind: 'mercy', text: 'Woke to find a patch of berries and a nut tree that had somehow grown right beside me. A lucky find.', topics: ['luck', 'berries'], valence: 0.6, arousal: 0.5, importance: 6 });
      this.ev('mercy');
    }
    void t;
  }

  private dailyUpdate(t: GameTime) {
    this.world.regrow();
    const rainy = ['rain', 'storm', 'snow'].includes(this.state.weather.kind) ? 1 : 0;
    for (const p of this.state.structures) {
      const roofed = this.world.sheltered(p.x, p.y);
      p.hp = Math.max(0, p.hp - (roofed ? 0.25 : 0.6 + 0.6 * rainy + (t.season === 'winter' ? 0.4 : 0)));
    }
    this.state.structures = this.state.structures.filter((p) => p.hp > 0 || PIECES[p.kind]?.fn === 'floor' || true);
    // crops
    for (const c of this.state.crops) {
      if (t.season === 'winter') continue;
      const wet = rainy || this.world.isWaterAdjacent(c.x, c.y) || !!this.world.stationNear('well', c.x, c.y, 5) || this.nearWater(c.x, c.y, 6);
      c.watered = wet ? 1 : 0;
      if (wet || this.rng.chance(0.4)) c.stage = Math.min(3, c.stage + (this.rng.chance(0.7) ? 1 : 0));
    }
    // dropped items go off
    this.state.ground = this.state.ground.filter((g) => !FOODS[g.item] || FOODS[g.item].keeps || this.rng.chance(0.5));
    this.ev('day', { day: t.day });
  }
  private nearWater(x: number, y: number, r: number) {
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) { const nx = x + dx, ny = y + dy; if (nx >= 0 && ny >= 0 && nx < W && ny < H && this.world.terrainAt(nx, ny) === T.Water) return true; }
    return false;
  }

  // ------------------------------------------------------------------ plans
  get busy(): boolean { return !!this.me.plan; }
  /** True when the Resident needs to decide something (idle, or something urgent interrupted it). */
  needsDecision(heartbeatTicks: number): boolean {
    const me = this.me;
    if (me.plan) return !!this.urgent() && me.status !== 'sleeping' && this.tick - me.lastTurnTick >= 1 && !!me.plan.data?.interruptible;
    return this.tick - me.lastTurnTick >= heartbeatTicks;
  }
  urgent(): string | null {
    const n = this.me.needs;
    if (n.thirst < 8) return 'thirst'; if (n.hunger < 6) return 'hunger'; if (n.health < 25) return 'health'; if (n.warmth < 12) return 'cold';
    return null;
  }
  private setPlan(kind: Plan['kind'], label: string, queue: Step[], extra: Record<string, any> = {}, interruptible = true) {
    const total = queue.reduce((a, s) => a + (s.t === 'walk' ? Math.ceil(s.path.length / 3) : s.n), 0);
    this.me.plan = { kind, ticks: 0, total: Math.max(1, total), label, data: { q: queue, interruptible, ...extra } };
    this.me.status = kind === 'sleep' ? 'sleeping' : kind === 'rest' ? 'resting' : 'working';
  }
  /** stand and do something for a few ticks (fishing, digging, out on the raft): the body shows the work, and needs can still call it back */
  pose(label: string, ticks: number) { this.setPlan('observe', label, [{ t: 'work', n: Math.max(1, ticks), fx: 'pose' }], {}, true); }
  cancelPlan(why = 'changed my mind') { if (this.me.plan && this.me.status !== 'sleeping') { this.recent.push(`stopped ${this.me.plan.label} (${why})`); this.me.plan = null; this.me.status = 'idle'; } }

  private runPlan() {
    const me = this.me;
    const plan = me.plan;
    if (!plan) { if (me.status !== 'collapsed') me.status = 'idle'; return; }
    plan.ticks++;
    const q: Step[] = plan.data.q;
    const step = q[0];
    if (!step) { this.finishPlan(); return; }
    if (step.t === 'walk') {
      me.status = 'walking';
      for (let i = 0; i < 3 && step.path.length; i++) {
        const nx = step.path[0];
        if (!this.world.walkable(nx.x, nx.y)) { this.out({ kind: 'blocked', text: 'My way was blocked, so I stopped.', valence: -0.1 }); me.plan = null; me.status = 'idle'; return; }
        me.facing = Math.atan2(nx.y - me.y, nx.x - me.x);
        me.x = nx.x; me.y = nx.y; step.path.shift();
      }
      if (!step.path.length) q.shift();
      return;
    }
    me.status = plan.kind === 'sleep' ? 'sleeping' : plan.kind === 'rest' ? 'resting' : 'working';
    const done = this.workTick(step, plan);
    step.n--;
    if (done === 'abort') { me.plan = null; me.status = 'idle'; return; }
    if (step.n <= 0) {
      q.shift();
      const r = this.workDone(step, plan);
      if (r === 'abort') { me.plan = null; me.status = 'idle'; return; }
    }
    if (!q.length) this.finishPlan();
  }
  private finishPlan() {
    const plan = this.me.plan;
    if (plan?.kind === 'sleep') { this.me.sleptDay = this.time.day; this.ev('slept'); }
    this.me.plan = null;
    this.me.status = 'idle';
  }

  // ------------------------------------------------------------------ per-tick work
  private workTick(step: Extract<Step, { t: 'work' }>, plan: Plan): 'abort' | void {
    const me = this.me, n = me.needs;
    switch (step.fx) {
      case 'gather': {
        const node = this.world.node(step.a.id);
        if (!node || node.dead || (node.amount < 1 && !(node.kind === 'tree' && (node.logs ?? 0) > 0 && step.a.item === 'log'))) { this.out({ kind: 'gather_fail', text: `The ${step.a.item.replace(/_/g, ' ')} was used up before I finished.`, valence: -0.15, topics: [step.a.item] }); return 'abort'; }
        if (carryCount(me.inventory) >= this.carryCap()) { this.out({ kind: 'full', text: 'My hands were full, so I stopped.', valence: -0.1, topics: ['carrying'] }); return 'abort'; }
        const item: string = step.a.item;
        let ok = true;
        if (item === 'fish' && !this.world.hasTool(me.inventory, 'spear') && !this.rng.chance(0.3)) ok = false;
        if (ok) {
          if (item === 'log') this.world.setAmount(node.id, node.amount, Math.max(0, (node.logs ?? 0) - 1));
          else this.world.setAmount(node.id, Math.max(0, node.amount - 1), node.logs);
          me.inventory[item] = (me.inventory[item] ?? 0) + 1;
          step.a.got = (step.a.got ?? 0) + 1;
          if (step.a.got >= step.a.want) step.n = 1;
        }
        n.curiosity = clamp(n.curiosity + 0.3);
        break;
      }
      case 'sleep': {
        if (n.energy >= 97 && this.time.daylight > 0.3) { step.n = 1; break; }
        if (n.warmth < 12 && !this.world.fireNear(me.x, me.y, 3)) { this.out({ kind: 'cold_wake', text: 'The cold woke me up shivering; I could not sleep.', topics: ['cold'], valence: -0.5, arousal: 0.6, importance: 5 }); return 'abort'; }
        break;
      }
      case 'rest': n.energy = clamp(n.energy + 2.2); n.comfort = clamp(n.comfort + 0.4); break;
      case 'drink': n.thirst = clamp(n.thirst + 45); step.n = n.thirst >= 98 ? 1 : step.n; break;
      case 'observe': n.curiosity = clamp(n.curiosity + 2.5); break;
      case 'prep': n.purpose = clamp(n.purpose + 0.4); n.creativity = clamp(n.creativity + (plan.kind === 'make' ? 1.5 : 0.3)); break;
      default: break;
    }
    void plan;
  }

  private workDone(step: Extract<Step, { t: 'work' }>, plan: Plan): 'abort' | void {
    const me = this.me, n = me.needs, a = step.a ?? {};
    const t = this.time;
    switch (step.fx) {
      case 'gather': {
        const got = a.got ?? 0;
        const item = a.item as string;
        const node = this.world.node(a.id);
        if (got > 0) {
          const hard = item === 'log' ? 0.25 : 0;
          const topics = [item, 'foraging', this.placeLabel(me.x, me.y)];
          this.out({ kind: 'gather', text: `Gathered ${got} ${item.replace(/_/g, ' ')} at the ${this.placeLabel(me.x, me.y)}.${node && node.amount < 1 && node.kind !== 'tree' ? ' It looks stripped bare.' : ''}`, topics, valence: 0.15 + hard * 0, arousal: 0.25, importance: 2, skill: item === 'fish' ? 'fishing' : 'foraging', practice: 0.3 });
        } else this.out({ kind: 'gather_fail', text: `Tried to gather ${item.replace(/_/g, ' ')} but came away with nothing.`, topics: [item], valence: -0.2, importance: 2, skill: item === 'fish' ? 'fishing' : 'foraging', practice: 0.15 });
        break;
      }
      case 'pickup': {
        const g = this.state.ground.find((x) => x.x === a.x && x.y === a.y && x.item === a.item);
        if (g) {
          const k = Math.min(g.n, this.carryCap() - carryCount(me.inventory));
          if (k > 0) { g.n -= k; this.addItem(g.item, k); this.out({ kind: 'gather', text: `Picked up ${k} ${g.item.replace(/_/g, ' ')}.`, topics: [g.item], valence: 0.2, importance: 2 }); }
          this.state.ground = this.state.ground.filter((x) => x.n > 0);
        }
        break;
      }
      case 'drink': {
        this.out({ kind: 'drink', text: `Drank from the ${this.world.stationNear('well', me.x, me.y, 2) ? 'well' : 'pond'}${n.thirst > 90 ? ' until I was full' : ''}.`, topics: ['water', 'drinking', 'pond'], valence: 0.35, arousal: 0.2, importance: 2 });
        break;
      }
      case 'observe': return this.finishObserve();
      case 'rest': this.out({ kind: 'rest', text: 'Sat down and rested for a while.', topics: ['resting'], valence: 0.2, arousal: 0.1, importance: 1 }); break;
      case 'sleep': {
        const bed = this.world.stationNear('bed', me.x, me.y, 2);
        const sh = this.world.sheltered(Math.round(me.x), Math.round(me.y));
        this.out({ kind: 'sleep', text: `Slept ${bed ? 'in my bed' : sh ? 'under a roof' : 'out in the open'}${n.warmth < 30 ? ' but it was cold' : ''}. ${n.energy >= 90 ? 'I woke rested.' : 'I woke only half rested.'}`, topics: ['sleep', bed ? 'bed' : 'sleeping outside'], valence: n.energy >= 90 && n.warmth >= 30 ? 0.4 : -0.2, arousal: 0.1, importance: 3 });
        n.comfort = clamp(n.comfort + 6);
        break;
      }
      case 'craft': return this.finishCraft(a.recipe, a.how);
      case 'place': return this.finishPlace(a);
      case 'repair': { const p = this.state.structures.find((s) => s.id === a.id); if (p) { p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.6); this.out({ kind: 'repair', text: `Repaired the ${p.kind.replace(/_/g, ' ')}.`, topics: ['repair', 'building'], valence: 0.3, importance: 3, skill: 'building', practice: 0.8 }); } break; }
      case 'plant': {
        this.state.crops.push({ id: this.state.nextId++, x: a.x, y: a.y, seed: a.seed, planted: t.day, stage: 0, watered: 0, weeds: 0 });
        this.out({ kind: 'plant', text: 'Planted seeds in a garden bed and hoped.', topics: ['farming', 'planting', 'garden'], valence: 0.35, arousal: 0.3, importance: 4, skill: 'farming', practice: 1 });
        n.purpose = clamp(n.purpose + 6);
        break;
      }
      case 'harvest': {
        const c = this.state.crops.find((c) => c.id === a.id);
        if (c) {
          this.state.crops = this.state.crops.filter((x) => x !== c);
          const grain = this.rng.int(3, 5), seeds = this.rng.int(1, 2);
          this.addItem('grain', grain); this.addItem('seeds', seeds);
          this.out({ kind: 'harvest', text: `Harvested my first crop: ${grain} grain and ${seeds} seeds.`, topics: ['farming', 'harvest', 'grain', 'garden'], valence: 0.7, arousal: 0.5, importance: 6, skill: 'farming', practice: 2 });
          n.purpose = clamp(n.purpose + 10);
          this.state.stats.harvests = (this.state.stats.harvests ?? 0) + 1;
        }
        break;
      }
      case 'practice': n.purpose = clamp(n.purpose + 14); this.out({ kind: 'practice', text: `Practised ${a.skill}.`, topics: [a.skill, 'practising'], valence: 0.2, arousal: 0.3, importance: 2, skill: a.skill, practice: 1 }); break;
      case 'make': {
        const q = clamp(a.quality ?? 40);
        const id = this.state.nextId++;
        // two works never share a title: a second "Autumn Fog" becomes "Autumn Fog II"
        const taken = new Set(this.state.creations.map((c) => c.title));
        const ROMAN = ['II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'];
        let title = a.title; for (let k = 0; taken.has(title) && k < ROMAN.length; k++) title = `${a.title} ${ROMAN[k]}`;
        this.state.creations.push({ id, kind: a.what, title: title, text: a.text ?? '', day: t.day, skill: a.skill, quality: q });
        this.out({ kind: 'make', text: `Made a ${a.what}: "${title}".`, topics: [a.what, 'creating', a.skill], valence: 0.5, arousal: 0.4, importance: 5, skill: a.skill, practice: 1.2, data: { creation: id } });
        this.ev('made', { id, title });
        n.purpose = clamp(n.purpose + 4); n.creativity = clamp(n.creativity + 28);
        break;
      }
      case 'store': case 'take': this.finishStore(step.fx, a); break;
      default: break;
    }
    void plan;
  }

  private addItem(item: string, n: number) { this.me.inventory[item] = (this.me.inventory[item] ?? 0) + n; }
  private takeItems(cost: Record<string, number>): boolean {
    for (const [k, v] of Object.entries(cost)) if ((this.me.inventory[k] ?? 0) < v) return false;
    for (const [k, v] of Object.entries(cost)) { this.me.inventory[k] -= v; if (this.me.inventory[k] <= 0) delete this.me.inventory[k]; }
    return true;
  }
  carryCap(): number { return BASE_CARRY + ((this.me.inventory.basket ?? 0) > 0 ? 12 : 0); }

  private finishObserve(): void {
    const me = this.me, t = this.time;
    const w = this.state.weather.kind;
    const lean = me.temperament.lean;
    let valence = 0.15, topic = 'quiet', text = 'Stood still and watched the world.';
    if (t.hour >= 17 && t.hour <= 19) { topic = 'sunset'; text = 'Watched the sun go down over the hills.'; valence = 0.25 + lean.warm * 0.45; }
    else if (t.hour >= 5 && t.hour <= 7) { topic = 'dawn'; text = 'Watched the light come up.'; valence = 0.25 + lean.light * 0.45; }
    else if (t.hour >= 21 || t.hour <= 3) { topic = 'stars'; text = 'Looked up at the night sky.'; valence = 0.2 + (lean.wild - 0.3) * 0.6; }
    else if (w === 'rain') { topic = 'rain'; text = 'Listened to the rain.'; valence = (lean.wild - 0.45) * 0.9; }
    else if (w === 'fog') { topic = 'fog'; text = 'Watched fog drift through the trees.'; valence = (lean.order - 0.5) * -0.6 + (lean.wild - 0.5) * 0.4; }
    else if (w === 'snow') { topic = 'snow'; text = 'Watched snow settle on everything.'; valence = (lean.light - 0.4) * 0.9; }
    else if (w === 'storm') { topic = 'storm'; text = 'Watched the storm roll in.'; valence = (lean.wild - 0.6) * 1.0; }
    else { topic = this.placeLabel(me.x, me.y); text = `Looked around the ${topic}.`; }
    // a chance to notice a clue about how things fit together
    let hintMsg = '';
    const cand = RECIPES.filter((r) => !me.known[r.id] && !me.hints[r.id] && Object.keys(r.inputs).every((k) => (me.inventory[k] ?? 0) > 0 || (this.seenNodes().some((n) => NODE_ITEM[n.kind] === k))));
    if (cand.length && this.rng.chance(0.18)) { const r = this.rng.pick(cand); me.hints[r.id] = `Noticed that ${Object.keys(r.inputs).join(' and ').replace(/_/g, ' ')} might be put together somehow.`; hintMsg = ' Had a faint idea about how some things I own might fit together.'; }
    this.out({ kind: 'observe', text: text + hintMsg, topics: [topic, 'observing'], valence, arousal: 0.3, importance: 2, skill: 'observing', practice: 0.3 });
  }

  // ------------------------------------------------------------------ crafting
  private findRecipeByItems(items: string[]): { r?: Recipe; near?: Recipe } {
    const have = new Map<string, number>();
    for (const i of items) have.set(i, (have.get(i) ?? 0) + 1);
    const keys = [...have.keys()];
    let near: Recipe | undefined;
    for (const r of RECIPES) {
      const rk = Object.keys(r.inputs);
      if (rk.length === keys.length && rk.every((k) => have.get(k) === r.inputs[k])) return { r };
      if (!near && keys.some((k) => rk.includes(k)) && keys.length >= 1) near = r;
    }
    return { near };
  }
  private reqOk(r: Recipe): string | null {
    const me = this.me;
    if (r.requires?.tool && !this.world.hasTool(me.inventory, r.requires.tool)) return `needs a ${r.requires.tool.replace(/_/g, ' ')}`;
    if (r.requires?.station === 'fire_pit' && !this.world.fireNear(me.x, me.y, 3)) return 'needs a lit fire close by';
    return null;
  }
  private finishCraft(id: string, how: string) {
    const r = RECIPE_BY_ID.get(id)!, me = this.me, t = this.time;
    if (this.reqOk(r) || !this.takeItems(r.inputs)) { this.out({ kind: 'craft_fail', text: `Could not finish making ${id.replace(/_/g, ' ')}; something was missing.`, valence: -0.2, topics: [id], importance: 2 }); return 'abort' as const; }
    for (const [k, v] of Object.entries(r.out)) this.addItem(k, v);
    const first = !me.known[id];
    const outName = Object.keys(r.out)[0].replace(/_/g, ' ');
    if (first) {
      me.known[id] = { day: t.day, how, story: r.hint };
      this.state.stats.recipes = (this.state.stats.recipes ?? 0) + 1;
      this.out({ kind: 'discovery', text: `Discovered how to make ${outName}! ${r.hint}`, topics: [outName.replace(/ /g, '_'), 'discovery', 'crafting'], valence: 0.85, arousal: 0.8, importance: 7, skill: r.skill, practice: 1.5, data: { recipe: id, how } });
      this.ev('discovery', { recipe: id, how });
      me.needs.purpose = clamp(me.needs.purpose + 8); me.needs.curiosity = clamp(me.needs.curiosity + 12);
    } else this.out({ kind: 'craft', text: `Made ${Object.entries(r.out).map(([k, v]) => `${v} ${k.replace(/_/g, ' ')}`).join(', ')}.`, topics: [outName.replace(/ /g, '_'), r.skill === 'cooking' ? 'cooking' : 'crafting'], valence: 0.3, arousal: 0.3, importance: 3, skill: r.skill, practice: 0.9 });
  }

  private finishPlace(a: { piece: string; x: number; y: number; bp?: string; last?: boolean }): 'abort' | void {
    const me = this.me, def = PIECES[a.piece];
    if (!def || !this.canPlace(a.piece, a.x, a.y).ok || (def.tool && !this.world.hasTool(me.inventory, def.tool))) { this.out({ kind: 'build_fail', text: `Could not place the ${a.piece.replace(/_/g, ' ')} there.`, valence: -0.2, topics: ['building'], importance: 2 }); return 'abort'; }
    const cost = { ...def.cost };
    const extra: Record<string, number> = {};
    for (const nd of def.needs ?? []) extra[nd] = 1;
    if (!this.takeItems({ ...cost })) { this.out({ kind: 'build_fail', text: `Ran out of materials for the ${a.piece.replace(/_/g, ' ')}.`, valence: -0.25, topics: ['building'], importance: 3 }); return 'abort'; }
    if (Object.keys(extra).length) { for (const k of Object.keys(extra)) if ((me.inventory[k] ?? 0) > 0 && k === 'flint') { me.inventory[k]--; if (me.inventory[k] <= 0) delete me.inventory[k]; } }
    const piece: Piece = { id: this.state.nextId++, kind: a.piece, x: a.x, y: a.y, hp: def.durability, maxHp: def.durability, day: this.time.day };
    if (def.fn === 'fire') piece.fuel = 10;
    this.state.structures.push(piece);
    this.state.stats.pieces = (this.state.stats.pieces ?? 0) + 1;
    me.needs.purpose = clamp(me.needs.purpose + 1.5);
    const sh = this.world.sheltered(a.x, a.y);
    this.out({ kind: 'build', text: `Built a ${a.piece.replace(/_/g, ' ')}${a.bp ? ` (part of "${a.bp}")` : ''}.${sh && !this.state.flags.firstShelter ? ' It now makes a real shelter!' : ''}`, topics: ['building', def.fn === 'fire' ? 'fire' : a.piece, this.placeLabel(a.x, a.y)], valence: 0.35, arousal: 0.35, importance: sh && !this.state.flags.firstShelter ? 8 : a.last ? 5 : 2, skill: 'building', practice: 0.6 });
    if (sh && !this.state.flags.firstShelter) { this.state.flags.firstShelter = this.tick; this.ev('built', { first: 'shelter' }); }
    if (def.fn === 'fire' && !this.state.flags.firstFire) { this.state.flags.firstFire = this.tick; this.ev('built', { first: 'fire' }); }
  }
  canPlace(piece: string, x: number, y: number): { ok: boolean; why?: string } {
    const def = PIECES[piece];
    if (!def) return { ok: false, why: `there is no piece called "${piece}"` };
    if (x < 0 || y < 0 || x >= W || y >= H) return { ok: false, why: 'outside the map' };
    const terr = this.world.terrainAt(x, y);
    if (def.fn === 'bridge') { if (terr !== T.Water) return { ok: false, why: 'a bridge goes over water' }; }
    else if (terr === T.Water) return { ok: false, why: 'that is water' };
    if (this.world.allNodes().some((n) => n.x === x && n.y === y && !n.dead)) return { ok: false, why: 'something is growing there' };
    const same = this.world.piecesAt(x, y);
    const layer = (fn: string) => (fn === 'floor' || fn === 'path' || fn === 'bridge' ? 'ground' : fn === 'roof' ? 'roof' : 'solid');
    if (same.some((p) => layer(PIECES[p.kind].fn) === layer(def.fn))) return { ok: false, why: 'that tile is already used' };
    if (def.fn === 'garden' && !(terr === T.Grass || terr === T.Clay)) return { ok: false, why: 'a garden bed needs soil' };
    return { ok: true };
  }

  private finishStore(fx: string, a: { item: string; n: number; id: number }) {
    const p = this.state.structures.find((s) => s.id === a.id);
    if (!p) return;
    p.store ??= {};
    if (fx === 'store') { const k = Math.min(a.n, this.me.inventory[a.item] ?? 0); if (k <= 0) return; this.me.inventory[a.item] -= k; if (!this.me.inventory[a.item]) delete this.me.inventory[a.item]; p.store[a.item] = (p.store[a.item] ?? 0) + k; this.out({ kind: 'store', text: `Stored ${k} ${a.item.replace(/_/g, ' ')} in the chest.`, topics: ['storing', 'chest'], valence: 0.15, importance: 2 }); }
    else { const k = Math.min(a.n, p.store[a.item] ?? 0, this.carryCap() - carryCount(this.me.inventory)); if (k <= 0) return; p.store[a.item] -= k; if (!p.store[a.item]) delete p.store[a.item]; this.addItem(a.item, k); this.out({ kind: 'take', text: `Took ${k} ${a.item.replace(/_/g, ' ')} from the chest.`, topics: ['storing'], valence: 0.1, importance: 1 }); }
  }

  // ------------------------------------------------------------------ acting
  private approach(tx: number, ty: number, anyAdjacent = true): Array<{ x: number; y: number }> | null {
    const me = this.me;
    const start = { x: Math.round(me.x), y: Math.round(me.y) };
    if (Math.max(Math.abs(tx - start.x), Math.abs(ty - start.y)) <= 1 && anyAdjacent) return [];
    let best: Array<{ x: number; y: number }> | null = null;
    const cands: Array<{ x: number; y: number }> = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { if (!anyAdjacent && (dx || dy)) continue; const x = tx + dx, y = ty + dy; if (this.world.walkable(x, y)) cands.push({ x, y }); }
    cands.sort((a, b) => Math.hypot(a.x - start.x, a.y - start.y) - Math.hypot(b.x - start.x, b.y - start.y));
    for (const c of cands.slice(0, 3)) { const p = this.world.path(start, c); if (p && (!best || p.length < best.length)) best = p; }
    return best;
  }
  private walkStep(path: Array<{ x: number; y: number }>): Step[] { return path.length ? [{ t: 'walk', path }] : []; }

  /** Start an action. Returns immediately with whether it was accepted; the work then runs over the following ticks. */
  act(a: Action): Result {
    const me = this.me, t = this.time;
    me.lastTurnTick = this.tick;
    if (me.plan && me.status !== 'sleeping') this.cancelPlan();
    if (me.status === 'sleeping' && me.plan) return { ok: false, msg: 'I am asleep.' };
    const fail = (msg: string): Result => { this.out({ kind: 'cannot', text: msg, valence: -0.1, importance: 1, topics: [] }); return { ok: false, msg }; };
    me.lastAction = a.type;
    switch (a.type) {
      case 'think': return { ok: true, msg: 'thought' };
      case 'write_journal': return { ok: true, msg: 'wrote' };
      case 'say': this.ev('say', { text: a.text, to: a.to }); me.needs.social = clamp(me.needs.social + 2); return { ok: true, msg: 'said' };
      case 'venture': case 'invent': case 'use_invention': case 'wish': case 'browse': case 'computer': case 'draft': case 'publish': case 'request_account': case 'list_for_sale': case 'request_spend': return { ok: true, msg: 'outside' }; // handled by the orchestrator
      case 'pursue_goal': this.state.flags.goal = { text: a.goal, day: t.day }; this.ev('goal', { goal: a.goal }); me.needs.purpose = clamp(me.needs.purpose + 3); return { ok: true, msg: 'goal set' };
      case 'ask_a_question': this.ev('question', { question: a.question }); me.needs.curiosity = clamp(me.needs.curiosity + 3); return { ok: true, msg: 'question noted' };
      case 'observe': this.setPlan('observe', 'looking around', [{ t: 'work', n: 2, fx: 'observe' }]); return { ok: true, msg: 'observing' };
      case 'rest': this.setPlan('rest', 'resting', [{ t: 'work', n: 4, fx: 'rest' }]); return { ok: true, msg: 'resting' };
      case 'sleep': {
        if (me.needs.energy > 88 && t.daylight > 0.4) return fail('I am not tired enough to sleep.');
        const spot = this.world.stationNear('bed', me.x, me.y, 2) ? [] : this.bedPath();
        this.setPlan('sleep', 'sleeping', [...this.walkStep(spot), { t: 'work', n: 70, fx: 'sleep' }], {}, false);
        this.ev('sleep_start');
        return { ok: true, msg: 'sleeping' };
      }
      case 'drink': {
        const here = this.world.isWaterAdjacent(Math.round(me.x), Math.round(me.y)) || !!this.world.stationNear('well', me.x, me.y, 2);
        let walk: Step[] = [];
        if (!here) {
          const w = this.world.nearestWater(me.x, me.y);
          const path = w ? this.world.path({ x: Math.round(me.x), y: Math.round(me.y) }, w) : null;
          if (!path) return fail('I cannot find any water to drink.');
          walk = this.walkStep(path);
        }
        this.setPlan('drink', 'drinking', [...walk, { t: 'work', n: 2, fx: 'drink' }]);
        return { ok: true, msg: 'going to drink' };
      }
      case 'eat': return this.eat(a.item);
      case 'move_to': {
        let tx = a.x, ty = a.y;
        if (a.place) { const p = me.places[a.place]; if (!p) return fail(`I do not know a place called ${a.place}.`); tx = p.x; ty = p.y; }
        if (tx === undefined || ty === undefined) return fail('Where?');
        const path = this.world.path({ x: Math.round(me.x), y: Math.round(me.y) }, { x: tx, y: ty });
        if (!path) { const cells = (this.state.flags.cells ??= []) as number[]; const c = Math.floor(ty / 7) * 10 + Math.floor(tx / 7); if (!cells.includes(c)) cells.push(c); return fail('I cannot get there.'); }
        if (!path.length) return { ok: true, msg: 'already there' };
        this.setPlan('move', `walking to (${tx},${ty})`, this.walkStep(path));
        return { ok: true, msg: 'walking' };
      }
      case 'wander': {
        const r = this.rng;
        for (let i = 0; i < 12; i++) {
          const ang = r.next() * Math.PI * 2, dist = r.int(6, 14);
          const x = Math.round(me.x + Math.cos(ang) * dist), y = Math.round(me.y + Math.sin(ang) * dist);
          const path = this.world.path({ x: Math.round(me.x), y: Math.round(me.y) }, { x, y }, 2500);
          if (path && path.length > 3) { this.setPlan('wander', 'wandering', [...this.walkStep(path), { t: 'work', n: 1, fx: 'observe' }]); return { ok: true, msg: 'wandering' }; }
        }
        return fail('I could not find anywhere to wander.');
      }
      case 'gather': return this.gather(a.what, a.count ?? 3);
      case 'combine': return this.combine(a.items);
      case 'craft': case 'cook': return this.craft(a.recipe, a.type === 'cook');
      case 'design_blueprint': return this.design(a);
      case 'build': return this.build(a);
      case 'repair': return this.repair(a.x, a.y);
      case 'plant': return this.plant(a);
      case 'harvest': return this.harvest();
      case 'store': case 'take': return this.storeAct(a.type, a.item, a.n ?? 1);
      case 'practice': {
        const skill = a.skill.toLowerCase().replace(/[^a-z0-9_ ]/g, '').slice(0, 24) || 'crafting';
        this.setPlan('practice', `practising ${skill}`, [{ t: 'work', n: 3, fx: 'prep' }, { t: 'work', n: 1, fx: 'practice', a: { skill } }]);
        return { ok: true, msg: 'practising' };
      }
      case 'make': {
        const what = a.what.toLowerCase();
        const skill = /poem|story|letter|writ/.test(what) ? 'writing' : /song|music|tune|hum/.test(what) ? 'music' : /draw|paint|sketch|pic/.test(what) ? 'drawing' : /carv|sculpt/.test(what) ? 'carving' : 'crafting';
        const lvl = this.skillHint[skill] ?? 0;
        const mat = skill === 'drawing' ? ((me.inventory.ink ?? 0) > 0 || (me.inventory.pigment ?? 0) > 0 ? 15 : 0) : 0;
        if (skill === 'drawing' && mat) { if ((me.inventory.ink ?? 0) > 0) me.inventory.ink--; else me.inventory.pigment--; }
        const quality = clamp(15 + lvl * 0.7 + mat + this.rng.int(0, 15));
        this.setPlan('make', `making a ${what}`, [{ t: 'work', n: 3, fx: 'prep' }, { t: 'work', n: 1, fx: 'make', a: { what, title: a.title, text: a.text ?? '', skill, quality } }]);
        return { ok: true, msg: 'making' };
      }
      case 'name_place': {
        const name = a.name.slice(0, 40);
        me.places[name] = { x: Math.round(me.x), y: Math.round(me.y), day: t.day };
        this.out({ kind: 'name_place', text: `Named this spot "${name}".`, topics: [name, 'naming'], valence: 0.4, arousal: 0.3, importance: 4 });
        this.ev('named_place', { name });
        me.needs.purpose = clamp(me.needs.purpose + 2);
        return { ok: true, msg: 'named' };
      }
    }
  }
  /** Skill levels are injected by the orchestrator (memory lives elsewhere). */
  skillHint: Record<string, number> = {};

  private bedPath(): Array<{ x: number; y: number }> {
    const bed = this.state.structures.filter((p) => PIECES[p.kind]?.fn === 'bed' && p.hp > 0 && this.world.sheltered(p.x, p.y)).sort((a, b) => Math.hypot(a.x - this.me.x, a.y - this.me.y) - Math.hypot(b.x - this.me.x, b.y - this.me.y))[0];
    if (!bed) return [];
    return this.approach(bed.x, bed.y) ?? [];
  }

  private eat(itemRaw: string): Result {
    const me = this.me;
    const item = itemRaw.toLowerCase().replace(/ /g, '_');
    if ((me.inventory[item] ?? 0) <= 0) { this.out({ kind: 'cannot', text: `I have no ${item.replace(/_/g, ' ')} to eat.`, valence: -0.1, importance: 1 }); return { ok: false, msg: 'none' }; }
    const food = FOODS[item];
    if (!food) { this.out({ kind: 'cannot', text: `I cannot eat ${item.replace(/_/g, ' ')}.`, valence: -0.1, importance: 1 }); return { ok: false, msg: 'not food' }; }
    me.inventory[item]--; if (!me.inventory[item]) delete me.inventory[item];
    const hungry = me.needs.hunger;
    me.needs.hunger = clamp(hungry + food.hunger);
    if (food.health) me.needs.health = clamp(me.needs.health + food.health);
    const name = item.replace(/_/g, ' ');
    const sick = !!food.risk && this.rng.chance(food.risk * (this.difficulty === 'gentle' ? 0.6 : 1));
    if (sick) {
      this.state.flags.sickUntil = this.tick + 18; me.needs.health = clamp(me.needs.health - 12); me.needs.energy = clamp(me.needs.energy - 10);
      this.out({ kind: 'sick', text: `Ate ${name} and soon felt very ill. Something about it did not agree with me.`, topics: [item, 'sickness', 'eating'], valence: -0.8, arousal: 0.7, importance: 7, data: { food: item } });
    } else {
      const good = hungry < 45;
      this.out({ kind: 'eat', text: `Ate ${name}${good ? ' and felt much better' : ''}.`, topics: [item, 'eating'], valence: (good ? 0.55 : 0.2) + (food.hunger > 28 ? 0.15 : 0), arousal: 0.3, importance: good ? 3 : 2, data: { food: item } });
    }
    this.setPlan('eat', 'eating', [{ t: 'work', n: 1, fx: 'eat' }]);
    return { ok: true, msg: 'ate' };
  }

  private gather(whatRaw: string, count: number): Result {
    const me = this.me;
    let what = whatRaw.toLowerCase().replace(/ /g, '_');
    if (what === 'water') return this.act({ type: 'drink' });
    if (what === 'wood' || what === 'sticks' || what === 'twigs') what = 'branch';
    if (what === 'rocks' || what === 'stones') what = 'stone';
    const fail = (msg: string): Result => { this.out({ kind: 'cannot', text: msg, valence: -0.1, importance: 1 }); return { ok: false, msg }; };
    // things lying on the ground first
    const g = this.state.ground.filter((x) => x.item === what).sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y))[0];
    if (g && Math.hypot(g.x - me.x, g.y - me.y) < 30) {
      const path = this.approach(g.x, g.y, false) ?? this.approach(g.x, g.y);
      if (path) { this.setPlan('gather', `picking up ${what}`, [...this.walkStep(path), { t: 'work', n: 1, fx: 'pickup', a: { x: g.x, y: g.y, item: what } }]); return { ok: true, msg: 'picking up' }; }
    }
    const kind = ITEM_TO_KIND[what] ?? (Object.keys(NODE_ITEM).includes(what) ? (what as NodeKind) : undefined);
    if (!kind) return fail(`I do not know how to gather "${whatRaw}".`);
    const item = NODE_ITEM[kind] === 'branch' && what === 'log' ? 'log' : NODE_ITEM[kind];
    if (item === 'log' && !this.world.hasTool(me.inventory, 'stone_axe')) return fail('I cannot cut logs without something sharp and heavy.');
    if (carryCount(me.inventory) >= this.carryCap()) return fail('My hands are full.');
    const cands = this.seenNodes().filter((n) => n.kind === kind && (item === 'log' ? (n.logs ?? 0) > 0 : n.amount >= 1)).sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y));
    if (!cands.length) return fail(`I do not know where to find any ${item.replace(/_/g, ' ')}. I should look around.`);
    for (const node of cands.slice(0, 4)) {
      const path = this.approach(node.x, node.y);
      if (!path) continue;
      const want = Math.max(1, Math.min(count, item === 'log' ? node.logs ?? 1 : Math.ceil(node.amount), this.carryCap() - carryCount(me.inventory)));
      this.setPlan('gather', `gathering ${item.replace(/_/g, ' ')}`, [...this.walkStep(path), { t: 'work', n: want + (item === 'fish' ? 3 : 0), fx: 'gather', a: { id: node.id, item, want } }]);
      return { ok: true, msg: 'gathering' };
    }
    return fail(`I cannot reach any ${item.replace(/_/g, ' ')}.`);
  }
  private combine(items: string[]): Result {
    const me = this.me;
    const norm = items.map((i) => i.toLowerCase().replace(/ /g, '_'));
    const need: Record<string, number> = {};
    for (const i of norm) need[i] = (need[i] ?? 0) + 1;
    for (const [k, v] of Object.entries(need)) if ((me.inventory[k] ?? 0) < 1) { this.out({ kind: 'cannot', text: `I do not have ${k.replace(/_/g, ' ')} to try that with.`, valence: -0.1, importance: 1 }); return { ok: false, msg: 'missing' }; } else void v;
    const { r, near } = this.findRecipeByItems(norm);
    if (r) {
      const missing = Object.entries(r.inputs).filter(([k, v]) => (me.inventory[k] ?? 0) < v).map(([k, v]) => `${v} ${k.replace(/_/g, ' ')}`);
      if (missing.length) { me.hints[r.id] = `These seem to fit together, but I would need more: ${missing.join(', ')}.`; this.out({ kind: 'experiment', text: `Tried combining ${norm.join(' + ').replace(/_/g, ' ')}. They seem to fit together, but I need ${missing.join(', ')}.`, topics: ['experimenting'], valence: 0.2, arousal: 0.5, importance: 3 }); return { ok: false, msg: 'need more' }; }
      const why = this.reqOk(r);
      if (why) { me.hints[r.id] = `Something could be made from ${Object.keys(r.inputs).join(' and ').replace(/_/g, ' ')}, but it ${why}.`; this.out({ kind: 'experiment', text: `Tried combining ${norm.join(' + ').replace(/_/g, ' ')}; it feels like something could be made, but it ${why}.`, topics: ['experimenting'], valence: 0.3, arousal: 0.5, importance: 4 }); return { ok: false, msg: why }; }
      this.setPlan('craft', `experimenting with ${norm.join(' and ').replace(/_/g, ' ')}`, [{ t: 'work', n: r.ticks, fx: 'craft', a: { recipe: r.id, how: 'experiment' } }]);
      return { ok: true, msg: 'experimenting' };
    }
    if (near && Object.keys(near.inputs).every((k) => norm.includes(k)) && norm.length < Object.values(near.inputs).reduce((a, b) => a + b, 0)) me.hints[near.id] ??= `Putting ${Object.keys(near.inputs).join(' and ').replace(/_/g, ' ')} together seemed to almost work; maybe it needs more of them.`;
    this.out({ kind: 'experiment', text: near ? `Tried combining ${norm.join(' + ').replace(/_/g, ' ')}. Nothing happened, though it felt close to something.` : `Tried combining ${norm.join(' + ').replace(/_/g, ' ')}. Nothing happened.`, topics: ['experimenting'], valence: -0.05, arousal: 0.3, importance: 2, skill: 'crafting', practice: 0.1 });
    // remember dead ends, so the Resident is told what it has already tried instead of repeating it
    const flags = this.state.flags as Record<string, any>; const tried: Record<string, number> = (flags.tried ??= {}); const k = [...norm].sort().join('+'); tried[k] = (tried[k] ?? 0) + 1;
    me.needs.curiosity = clamp(me.needs.curiosity + 2);
    return { ok: true, msg: 'nothing happened' };
  }

  private craft(id: string, cooking: boolean): Result {
    const me = this.me;
    const key = id.toLowerCase().replace(/ /g, '_');
    const r = RECIPE_BY_ID.get(key);
    const fail = (msg: string): Result => { this.out({ kind: 'cannot', text: msg, valence: -0.1, importance: 1 }); return { ok: false, msg }; };
    if (!r || !me.known[key]) return fail(`I do not know how to make "${id}" yet. I could experiment by combining things.`);
    if (cooking && r.skill !== 'cooking') return fail('That is not cooking.');
    const missing = Object.entries(r.inputs).filter(([k, v]) => (me.inventory[k] ?? 0) < v).map(([k, v]) => `${v} ${k.replace(/_/g, ' ')}`);
    if (missing.length) return fail(`To make ${key.replace(/_/g, ' ')} I need ${missing.join(', ')}.`);
    const why = this.reqOk(r);
    if (why) return fail(`Making ${key.replace(/_/g, ' ')} ${why}.`);
    this.setPlan('craft', `making ${key.replace(/_/g, ' ')}`, [{ t: 'work', n: r.ticks, fx: 'craft', a: { recipe: r.id, how: 'known' } }]);
    return { ok: true, msg: 'crafting' };
  }

  /** Validate a design: the engine, not the model, decides what stands up. */
  validateBlueprint(pieces: Array<{ kind: string; dx: number; dy: number }>): { ok: boolean; why?: string; cost: Record<string, number> } {
    const cost: Record<string, number> = {};
    const used = new Map<string, string>();
    const layer = (fn: string) => (fn === 'floor' || fn === 'path' || fn === 'bridge' ? 'ground' : fn === 'roof' ? 'roof' : 'solid');
    for (const p of pieces) {
      const def = PIECES[p.kind];
      if (!def) return { ok: false, why: `unknown piece "${p.kind}"`, cost };
      const k = `${p.dx},${p.dy},${layer(def.fn)}`;
      if (used.has(k)) return { ok: false, why: `two pieces overlap at (${p.dx},${p.dy})`, cost };
      used.set(k, p.kind);
      for (const [i, n] of Object.entries(def.cost)) cost[i] = (cost[i] ?? 0) + n;
    }
    return { ok: true, cost };
  }
  private design(a: Extract<Action, { type: 'design_blueprint' }>): Result {
    const me = this.me;
    const v = this.validateBlueprint(a.pieces);
    if (!v.ok) { this.out({ kind: 'cannot', text: `That design does not work: ${v.why}.`, valence: -0.15, importance: 2, topics: ['designing'] }); return { ok: false, msg: v.why! }; }
    const name = a.name.slice(0, 40);
    const prev = me.blueprints[name];
    const bp: Blueprint = { name, version: (prev?.version ?? 0) + 1, pieces: a.pieces, note: a.note, day: this.time.day };
    me.blueprints[name] = bp;
    this.state.stats.blueprints = (this.state.stats.blueprints ?? 0) + (prev ? 0 : 1);
    this.out({ kind: 'design', text: `${prev ? 'Revised' : 'Drew up'} a design for "${name}" (${a.pieces.length} pieces; needs ${Object.entries(v.cost).map(([k, n]) => `${n} ${k.replace(/_/g, ' ')}`).join(', ')}).`, topics: ['designing', 'building', name], valence: 0.45, arousal: 0.4, importance: 5, skill: 'designing', practice: 1.2, data: { blueprint: name } });
    this.ev('blueprint', { name, version: bp.version });
    me.needs.creativity = clamp(me.needs.creativity + 8); me.needs.purpose = clamp(me.needs.purpose + 3);
    return { ok: true, msg: 'designed' };
  }

  private build(a: Extract<Action, { type: 'build' }>): Result {
    const me = this.me;
    const fail = (msg: string): Result => { this.out({ kind: 'cannot', text: msg, valence: -0.1, importance: 1, topics: ['building'] }); return { ok: false, msg }; };
    let list: Array<{ piece: string; x: number; y: number }> = [];
    let bpName: string | undefined;
    if (a.blueprint) {
      const bp = me.blueprints[a.blueprint];
      if (!bp) return fail(`I have no design called "${a.blueprint}".`);
      bpName = bp.name;
      const order = (k: string) => { const fn = PIECES[k].fn; return fn === 'floor' || fn === 'path' ? 0 : fn === 'wall' || fn === 'fence' ? 1 : fn === 'roof' ? 3 : 2; };
      list = [...bp.pieces].sort((p, q) => order(p.kind) - order(q.kind)).map((p) => ({ piece: p.kind, x: a.x + p.dx, y: a.y + p.dy }));
    } else if (a.piece) list = [{ piece: a.piece.toLowerCase().replace(/ /g, '_'), x: a.x, y: a.y }];
    else return fail('Build what?');
    for (const p of list) { const c = this.canPlace(p.piece, p.x, p.y); if (!c.ok) return fail(`I cannot build a ${p.piece.replace(/_/g, ' ')} at (${p.x},${p.y}): ${c.why}.`); }
    const first = PIECES[list[0].piece];
    if (first.tool && !this.world.hasTool(me.inventory, first.tool)) return fail(`Building a ${list[0].piece.replace(/_/g, ' ')} needs a ${first.tool.replace(/_/g, ' ')}.`);
    for (const nd of first.needs ?? []) if ((me.inventory[nd] ?? 0) < 1) return fail(`A ${list[0].piece.replace(/_/g, ' ')} needs ${nd}.`);
    const miss = Object.entries(first.cost).filter(([k, v]) => (me.inventory[k] ?? 0) < v).map(([k, v]) => `${v} ${k.replace(/_/g, ' ')}`);
    if (miss.length) return fail(`I need ${miss.join(', ')} to build a ${list[0].piece.replace(/_/g, ' ')}.`);
    const q: Step[] = [];
    let cur = { x: Math.round(me.x), y: Math.round(me.y) };
    list.forEach((p, i) => {
      if (Math.max(Math.abs(p.x - cur.x), Math.abs(p.y - cur.y)) > 3 || (p.x === cur.x && p.y === cur.y)) {
        const path = this.approach(p.x, p.y);
        if (path && path.length) { q.push({ t: 'walk', path }); cur = path[path.length - 1]; }
      }
      q.push({ t: 'work', n: PIECES[p.piece].ticks, fx: 'place', a: { piece: p.piece, x: p.x, y: p.y, bp: bpName, last: i === list.length - 1 } });
    });
    this.setPlan('build', bpName ? `building "${bpName}"` : `building a ${list[0].piece.replace(/_/g, ' ')}`, q);
    return { ok: true, msg: 'building' };
  }

  private repair(x?: number, y?: number): Result {
    const me = this.me;
    const worn = this.state.structures.filter((p) => p.hp < p.maxHp * 0.7 && (x === undefined || (p.x === x && p.y === y))).sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y));
    const p = worn[0];
    if (!p) { this.out({ kind: 'cannot', text: 'Nothing needs repairing.', valence: 0, importance: 1 }); return { ok: false, msg: 'nothing' }; }
    const def = PIECES[p.kind];
    const mat = Object.keys(def.cost)[0];
    if ((me.inventory[mat] ?? 0) < 1) { this.out({ kind: 'cannot', text: `I need some ${mat.replace(/_/g, ' ')} to repair the ${p.kind.replace(/_/g, ' ')}.`, valence: -0.1, importance: 1 }); return { ok: false, msg: 'no material' }; }
    me.inventory[mat]--; if (!me.inventory[mat]) delete me.inventory[mat];
    const path = this.approach(p.x, p.y);
    if (!path) return { ok: false, msg: 'unreachable' };
    this.setPlan('repair', `repairing the ${p.kind.replace(/_/g, ' ')}`, [...this.walkStep(path), { t: 'work', n: 2, fx: 'repair', a: { id: p.id } }]);
    return { ok: true, msg: 'repairing' };
  }

  private plant(a: Extract<Action, { type: 'plant' }>): Result {
    const me = this.me;
    const fail = (msg: string): Result => { this.out({ kind: 'cannot', text: msg, valence: -0.1, importance: 1, topics: ['farming'] }); return { ok: false, msg }; };
    const seed = (a.seed ?? 'seeds').toLowerCase();
    if ((me.inventory[seed] ?? 0) < 1) return fail('I have no seeds to plant.');
    if (this.time.season === 'winter') return fail('Nothing will grow in this cold.');
    let bed = a.x !== undefined ? this.state.structures.find((p) => p.x === a.x && p.y === a.y && PIECES[p.kind].fn === 'garden') : undefined;
    bed ??= this.state.structures.filter((p) => PIECES[p.kind].fn === 'garden' && p.hp > 0 && !this.state.crops.some((c) => c.x === p.x && c.y === p.y)).sort((p, q) => Math.hypot(p.x - me.x, p.y - me.y) - Math.hypot(q.x - me.x, q.y - me.y))[0];
    if (!bed) return fail('I need a garden bed (and a digging stick to make one) to plant in.');
    if (this.state.crops.some((c) => c.x === bed!.x && c.y === bed!.y)) return fail('Something is already growing there.');
    const path = this.approach(bed.x, bed.y);
    if (!path) return fail('I cannot reach the garden bed.');
    me.inventory[seed]--; if (!me.inventory[seed]) delete me.inventory[seed];
    this.setPlan('plant', 'planting', [...this.walkStep(path), { t: 'work', n: 2, fx: 'plant', a: { x: bed.x, y: bed.y, seed } }]);
    return { ok: true, msg: 'planting' };
  }
  private harvest(): Result {
    const me = this.me;
    const ripe = this.state.crops.filter((c) => c.stage >= 3).sort((p, q) => Math.hypot(p.x - me.x, p.y - me.y) - Math.hypot(q.x - me.x, q.y - me.y))[0];
    if (!ripe) { this.out({ kind: 'cannot', text: this.state.crops.length ? 'Nothing is ripe yet.' : 'I have not planted anything.', valence: -0.05, importance: 1, topics: ['farming'] }); return { ok: false, msg: 'nothing ripe' }; }
    const path = this.approach(ripe.x, ripe.y);
    if (!path) return { ok: false, msg: 'unreachable' };
    this.setPlan('harvest', 'harvesting', [...this.walkStep(path), { t: 'work', n: 2, fx: 'harvest', a: { id: ripe.id } }]);
    return { ok: true, msg: 'harvesting' };
  }
  private storeAct(kind: 'store' | 'take', item: string, n: number): Result {
    const me = this.me;
    const chest = this.state.structures.filter((p) => PIECES[p.kind].fn === 'storage' && p.hp > 0).sort((p, q) => Math.hypot(p.x - me.x, p.y - me.y) - Math.hypot(q.x - me.x, q.y - me.y))[0];
    if (!chest) { this.out({ kind: 'cannot', text: 'I have no chest.', valence: -0.1, importance: 1 }); return { ok: false, msg: 'no chest' }; }
    const path = this.approach(chest.x, chest.y);
    if (!path) return { ok: false, msg: 'unreachable' };
    this.setPlan('make', kind === 'store' ? 'storing things' : 'fetching things', [...this.walkStep(path), { t: 'work', n: 1, fx: kind, a: { item: item.toLowerCase().replace(/ /g, '_'), n, id: chest.id } }]);
    return { ok: true, msg: kind };
  }

  // ------------------------------------------------------------------ gifts (visitors)
  /** A small gift lands on the ground near the Resident. Capped per day by the caller. */
  receiveGift(item: string, n: number): boolean {
    if (!(FOODS[item] || BASE_ITEMS_SET.has(item))) return false;
    const s = this.world.freeSpotNear(this.me.x, this.me.y, 3) ?? { x: Math.round(this.me.x), y: Math.round(this.me.y) };
    this.state.ground.push({ x: s.x, y: s.y, item, n });
    return true;
  }

  // ------------------------------------------------------------------ observation for the mind
  describe() {
    const me = this.me, t = this.time;
    const nearby: Array<{ what: string; kind: string; dist: number; dir: string; amount: number; x: number; y: number }> = [];
    for (const n of this.seenNodes()) {
      const d = Math.hypot(n.x - me.x, n.y - me.y);
      nearby.push({ what: n.kind.replace(/_/g, ' '), kind: n.kind, dist: Math.round(d), dir: dirText(n.x - me.x, n.y - me.y), amount: Math.round(n.amount * 10) / 10, x: n.x, y: n.y });
    }
    nearby.sort((a, b) => a.dist - b.dist);
    const grouped = new Map<string, { what: string; n: number; nearest: number; dir: string; amount: number }>();
    for (const n of nearby) { const g = grouped.get(n.kind); if (!g) grouped.set(n.kind, { what: n.what, n: 1, nearest: n.dist, dir: n.dir, amount: n.amount }); else { g.n++; g.amount += n.amount; } }
    const here = { x: Math.round(me.x), y: Math.round(me.y) };
    return {
      time: t, weather: this.state.weather.kind, here, place: this.placeLabel(me.x, me.y), sheltered: this.world.sheltered(here.x, here.y), fire: !!this.world.fireNear(me.x, me.y, 3), water: this.world.isWaterAdjacent(here.x, here.y),
      needs: { ...me.needs }, mood: me.mood, inventory: { ...me.inventory }, carry: `${carryCount(me.inventory)}/${this.carryCap()}`,
      resources: [...grouped.values()].slice(0, 14), nearby, known: Object.keys(me.known), hints: Object.values(me.hints), blueprints: Object.keys(me.blueprints),
      places: me.places, structures: this.state.structures.length, crops: this.state.crops.map((c) => ({ x: c.x, y: c.y, stage: c.stage })), ground: this.state.ground.filter((g) => Math.hypot(g.x - me.x, g.y - me.y) < 14),
      goal: this.state.flags.goal?.text ?? null, urgent: this.urgent(), sick: (this.state.flags.sickUntil ?? 0) > this.tick, recent: [...this.recent], stations: this.state.structures.filter((p) => Math.hypot(p.x - me.x, p.y - me.y) < 8).map((p) => `${p.kind.replace(/_/g, ' ')} (${p.x},${p.y})${p.fuel !== undefined ? ` fuel ${Math.round(p.fuel)}` : ''}${p.hp < p.maxHp * 0.5 ? ' worn' : ''}`),
    };
  }
  /** Persist only what changed from the generated world. */
  snapshot(): ResidentState { this.state.flags.seen = [...this.seen].slice(-600); this.world.syncRng(); return this.state; }
  /** Any standing pieces by function (for the policy / UI) */
  piecesByFn(fn: string) { return this.state.structures.filter((p) => PIECES[p.kind]?.fn === fn && p.hp > 0); }
  hasFn(fn: string) { return this.piecesByFn(fn).length > 0; }
  seasonName() { return SEASONS[Math.floor(this.time.dayOfYear / 7)]; }
}

const BASE_ITEMS_SET = new Set(BASE_ITEMS);

export function moodWord(v: number, n: { hunger: number; thirst: number; energy: number; warmth: number; health: number; curiosity: number; social: number; creativity: number; purpose: number; comfort: number }): string {
  if (n.health < 35) return 'unwell';
  if (n.thirst < 20) return 'parched';
  if (n.hunger < 20) return 'famished';
  if (n.warmth < 22) return 'cold';
  if (n.energy < 20) return 'exhausted';
  if (v > 0.35) return n.creativity > 60 ? 'inspired' : 'content';
  if (v > 0.12) return n.curiosity > 60 ? 'curious' : 'calm';
  if (v > -0.08) return n.social < 30 ? 'lonely' : 'restless';
  if (v > -0.3) return 'uneasy';
  return 'low';
}
