import type { World } from './world.js';

export interface DiaryRow {
  day: number;
  text: string;
}

/** Diaries newest first. Written nightly in stage 10. */
export function diariesFor(w: World, charId: string): DiaryRow[] {
  if (!w.db) return ((w.state.flags.diaries as Record<string, DiaryRow[]> | undefined)?.[charId] ?? []).slice().reverse();
  const rows = w.db.db.prepare('SELECT day, text FROM diaries WHERE char_id=? ORDER BY day DESC LIMIT 30').all(charId) as DiaryRow[];
  return rows;
}
