import type { Newspaper } from '@town/shared';
import type { World } from './world.js';

export function newspaperList(w: World): Array<{ day: number; headline: string }> {
  if (!w.db) return ((w.state.flags.papers as Newspaper[] | undefined) ?? []).map((p) => ({ day: p.day, headline: p.headline })).reverse();
  return w.db.db.prepare('SELECT day, headline FROM newspapers ORDER BY day DESC').all() as Array<{ day: number; headline: string }>;
}

export function newspaperFor(w: World, date: string): Newspaper | null {
  if (!w.db) {
    const papers = (w.state.flags.papers as Newspaper[] | undefined) ?? [];
    if (date === 'latest') return papers[papers.length - 1] ?? null;
    return papers.find((p) => p.day === Number(date)) ?? null;
  }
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
