import { clamp } from '../util/text.js';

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
