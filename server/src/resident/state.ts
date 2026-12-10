import { Rng } from '../util/rng.js';

export const W = 56;
export const H = 56;
export const START = { x: 28, y: 28 };
export const TICKS_PER_DAY = 144; // one tick = 10 game minutes
export const MINUTES_PER_TICK = 10;
export const DAYS_PER_SEASON = 7;
export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export const SEASONS: Season[] = ['spring', 'summer', 'autumn', 'winter'];

export enum T { Grass = 0, Forest = 1, Water = 2, Shore = 3, Rock = 4, Clay = 5 }
export type NodeKind = 'tree' | 'berry_bush' | 'fruit_tree' | 'nut_tree' | 'mushroom' | 'herb' | 'grain' | 'reeds' | 'fish_spot' | 'rock' | 'flint' | 'clay_pit' | 'sand';

export interface ResNode { id: number; kind: NodeKind; x: number; y: number; amount: number; max: number; logs?: number }
export interface NodeDelta { a: number; d?: number; l?: number }

export interface GameTime { tick: number; day: number; hour: number; minute: number; dayOfYear: number; season: Season; year: number; label: string; daylight: number; minuteOfDay: number }
export function timeAt(tick: number): GameTime {
  const startMinute = 6 * 60; // the world wakes at dawn on day 0
  const total = startMinute + tick * MINUTES_PER_TICK;
  const day = Math.floor(total / 1440);
  const minuteOfDay = total % 1440;
  const hour = Math.floor(minuteOfDay / 60);
  const dayOfYear = day % (DAYS_PER_SEASON * 4);
  const season = SEASONS[Math.floor(dayOfYear / DAYS_PER_SEASON)];
  const h = minuteOfDay / 60;
  const daylight = Math.max(0, Math.min(1, (Math.sin(((h - 6) / 24) * Math.PI * 2) + 0.35) / 1.1));
  return { tick, day, hour, minute: minuteOfDay % 60, dayOfYear, season, year: Math.floor(day / 28), minuteOfDay, daylight, label: `Day ${day + 1} ${String(hour).padStart(2, '0')}:${String(minuteOfDay % 60).padStart(2, '0')}` };
}

export interface Needs {
  hunger: number; thirst: number; energy: number; warmth: number; health: number;
  curiosity: number; social: number; creativity: number; comfort: number; purpose: number;
}
export const SURVIVAL = ['hunger', 'thirst', 'energy', 'warmth', 'health'] as const;
export const INNER = ['curiosity', 'social', 'creativity', 'comfort', 'purpose'] as const;

export interface Temperament {
  curiosity: number; sociability: number; caution: number; energyRhythm: number; sensitivity: number;
  /** vague aesthetic leanings (not tastes): 0..1 */
  lean: { warm: number; wild: number; order: number; light: number };
}

export interface Form { shape: 'round' | 'tall' | 'long' | 'squat'; color: string; accent: string; feature: string; why: string }

export type PlanKind = 'move' | 'gather' | 'build' | 'craft' | 'cook' | 'rest' | 'sleep' | 'practice' | 'make' | 'wander' | 'plant' | 'harvest' | 'fish' | 'drink' | 'eat' | 'observe' | 'repair' | 'write';
export interface Plan { kind: PlanKind; ticks: number; total: number; label: string; target?: { x: number; y: number }; data?: any }

export interface Blueprint { name: string; version: number; pieces: Array<{ kind: string; dx: number; dy: number }>; note?: string; day: number }
export interface Piece { id: number; kind: string; x: number; y: number; hp: number; maxHp: number; day: number; fuel?: number; label?: string; store?: Record<string, number> }
export interface Crop { id: number; x: number; y: number; seed: string; planted: number; stage: number; watered: number; weeds: number }
export interface GroundItem { x: number; y: number; item: string; n: number }
export interface Creation { id: number; kind: string; title: string; text: string; day: number; skill: string; quality: number; placedAt?: number }

export interface ResidentCore {
  x: number; y: number;
  needs: Needs;
  inventory: Record<string, number>;
  status: 'idle' | 'walking' | 'working' | 'sleeping' | 'resting' | 'collapsed';
  plan: Plan | null;
  name: string | null;
  form: Form | null;
  temperament: Temperament;
  mood: { word: string; valence: number };
  known: Record<string, { day: number; how: string; story: string }>;
  hints: Record<string, string>;
  blueprints: Record<string, Blueprint>;
  places: Record<string, { x: number; y: number; day: number }>;
  collapses: number[];
  sleptDay: number;
  lastTurnTick: number;
  lastAction: string;
  facing: number;
}

export interface ResidentState {
  seed: number;
  tick: number;
  rng: number;
  me: ResidentCore;
  nodeDelta: Record<number, NodeDelta>;
  extraNodes: ResNode[];
  structures: Piece[];
  ground: GroundItem[];
  crops: Crop[];
  creations: Creation[];
  weather: { kind: 'clear' | 'cloudy' | 'rain' | 'storm' | 'fog' | 'snow'; until: number };
  nextId: number;
  flags: Record<string, any>;
  stats: Record<string, number>;
}

export function newNeeds(): Needs {
  return { hunger: 78, thirst: 80, energy: 90, warmth: 72, health: 100, curiosity: 70, social: 60, creativity: 55, comfort: 50, purpose: 50 };
}

/** The temperament seed: vague tendencies only. No name, no tastes, no favourites. */
export function rollTemperament(rng: Rng): Temperament {
  const r = (lo = 0.2, hi = 0.9) => Math.round((lo + rng.next() * (hi - lo)) * 100) / 100;
  return { curiosity: r(), sociability: r(), caution: r(), energyRhythm: r(), sensitivity: r(), lean: { warm: r(0, 1), wild: r(0, 1), order: r(0, 1), light: r(0, 1) } };
}

export function newState(seed: number): ResidentState {
  const rng = new Rng(seed ^ 0x9e3779b9);
  return {
    seed, tick: 0, rng: rng.state,
    me: {
      x: START.x, y: START.y, needs: newNeeds(), inventory: {}, status: 'idle', plan: null, name: null, form: null,
      temperament: rollTemperament(rng), mood: { word: 'curious', valence: 0.1 }, known: {}, hints: {}, blueprints: {}, places: {}, collapses: [], sleptDay: -1,
      lastTurnTick: -99, lastAction: 'waking up in a bare clearing', facing: 0,
    },
    nodeDelta: {}, extraNodes: [], structures: [], ground: [], crops: [], creations: [],
    weather: { kind: 'clear', until: 20 }, nextId: 100000, flags: {}, stats: {},
  };
}

export const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
