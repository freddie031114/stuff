import type { PrefTable } from '../sim/state.js';
import { clamp } from '../util/text.js';

export type PrefKind = keyof PrefTable;

/**
 * Preferences emerge from experience: whenever something feels good (or bad) at a
 * place / with an object / around a topic, the character's affinity for it moves.
 */
export function reward(prefs: PrefTable, kind: PrefKind, key: string, amount: number) {
  if (!key) return;
  const t = prefs[kind];
  t[key] = clamp(Math.round(((t[key] ?? 0) + amount) * 1000) / 1000, -3, 3);
}

export function decayPrefs(prefs: PrefTable) {
  for (const kind of ['places', 'objects', 'topics'] as const) {
    const t = prefs[kind];
    for (const k of Object.keys(t)) {
      t[k] = Math.round(t[k] * 0.97 * 1000) / 1000;
      if (Math.abs(t[k]) < 0.05) delete t[k];
    }
  }
}

export function top(table: Record<string, number>, n: number, positive = true): string[] {
  return Object.entries(table)
    .filter(([, v]) => (positive ? v > 0.3 : v < -0.3))
    .sort((a, b) => (positive ? b[1] - a[1] : a[1] - b[1]))
    .slice(0, n)
    .map(([k]) => k);
}
