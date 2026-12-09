import type { Newspaper } from '@town/shared';
import type { World } from './world.js';

export function newspaperList(w: World): Array<{ day: number; headline: string }> {
  if (!w.db) return [];
  return w.db.db.prepare('SELECT day, headline FROM newspapers ORDER BY day DESC').all() as Array<{ day: number; headline: string }>;
}

export function newspaperFor(w: World, date: string): Newspaper | null {
  if (!w.db) return null;
  let day: number;
  if (date === 'latest') {
    const r = w.db.db.prepare('SELECT MAX(day) d FROM newspapers').get() as { d: number | null };
    if (r.d === null) return null;
    day = r.d;
  } else day = Number(date);
  if (!Number.isFinite(day)) return null;
  const row = w.db.db.prepare('SELECT json FROM newspapers WHERE day=?').get(day) as { json: string } | undefined;
  return row ? (JSON.parse(row.json) as Newspaper) : null;
}
