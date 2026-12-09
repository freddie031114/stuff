import { clamp } from '../util/text.js';
import { clash } from './temperament.js';

export interface Relationship {
  affinity: number; // -100..100
  trust: number; // 0..100
  familiarity: number; // 0..100
  note: string;
  interactions: number;
  lastTick: number;
}

export const relKey = (from: string, to: string) => `${from}>${to}`;

export function blankRel(): Relationship {
  return { affinity: 0, trust: 20, familiarity: 0, note: '', interactions: 0, lastTick: 0 };
}

export type RelTable = Record<string, Relationship>;

export function getRel(rels: RelTable, from: string, to: string): Relationship | null {
  return rels[relKey(from, to)] ?? null;
}

export function ensureRel(rels: RelTable, from: string, to: string): Relationship {
  const k = relKey(from, to);
  return (rels[k] ??= blankRel());
}

export interface RelDelta {
  affinity?: number;
  trust?: number;
  familiarity?: number;
}

export function adjustRel(rels: RelTable, from: string, to: string, d: RelDelta, tick: number, note?: string): Relationship {
  const r = ensureRel(rels, from, to);
  r.affinity = clamp(Math.round((r.affinity + (d.affinity ?? 0)) * 10) / 10, -100, 100);
  r.trust = clamp(Math.round((r.trust + (d.trust ?? 0)) * 10) / 10, 0, 100);
  r.familiarity = clamp(Math.round((r.familiarity + (d.familiarity ?? 0)) * 10) / 10, 0, 100);
  r.interactions++;
  r.lastTick = tick;
  if (note) r.note = note;
  return r;
}

export function relationshipLabel(r: Relationship | null): string {
  if (!r || r.familiarity < 5) return 'barely knows';
  if (r.affinity >= 60) return 'close friend';
  if (r.affinity >= 30) return 'friend';
  if (r.affinity >= 10) return 'friendly acquaintance';
  if (r.affinity <= -50) return 'bitter rival';
  if (r.affinity <= -25) return 'rival';
  if (r.affinity <= -8) return 'wary of';
  return 'acquaintance';
}

const hash01 = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return (h >>> 0) / 4294967295;
};

/**
 * How well two people are naturally suited, -45..70: shared traits help, clashing ones hurt, and a stable per-pair
 * "chemistry" term (plus a little asymmetry) makes every relationship its own thing. Affinity is pulled towards
 * this level over time, so a long-running town keeps its friendships, rivalries and lukewarm pairs instead of
 * everyone slowly becoming best friends.
 */
export function naturalAffinity(a: { id: string; traits: string[] }, b: { id: string; traits: string[] }): number {
  const shared = a.traits.filter((t) => b.traits.includes(t)).length;
  const chemistry = (hash01([a.id, b.id].sort().join('+')) - 0.5) * 56;
  const lean = (hash01(`${a.id}>${b.id}`) - 0.5) * 16;
  return clamp(8 + 12 * Math.min(2, shared) - 75 * clash(a.traits, b.traits) + chemistry + lean, -45, 70);
}
