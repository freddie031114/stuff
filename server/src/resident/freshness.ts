/**
 * Keeps what it thinks from repeating. A thought is a repeat of an earlier one when it ends in the same few words, or when it makes the same
 * joke (most of its meaningful words are shared) even if the opening words differ. A joke may be used at most once per game day, and
 * nothing is repeated against the last 30 thoughts. Pure functions plus a tiny per-day memory; no model call.
 */
const STOP = new Set('the a an and or but of to in on at for with from by is are was were be been am i me my we you it its this that there then so as if not no do did does have has had will would should could can just about into over under again still very much more some any all out up down here now what why how who when'.split(' '));
const words = (t: string) => t.toLowerCase().replace(/[^a-z' ]+/g, ' ').split(/\s+/).filter(Boolean);
/** the last n words, lower-case, letters only */
export function tailOf(t: string, n = 4): string { const w = words(t); return w.slice(-n).join(' '); }
/** the meaningful words of a thought */
export function keyWords(t: string): Set<string> { return new Set(words(t).filter((w) => w.length > 3 && !STOP.has(w))); }
/** same ending, or the same joke told with different opening words */
export function sameThought(a: string, b: string): boolean {
  if (!a || !b) return false;
  if (a.toLowerCase() === b.toLowerCase()) return true;
  const ta = tailOf(a), tb = tailOf(b);
  if (ta.split(' ').length >= 3 && ta === tb) return true;
  const ka = keyWords(a), kb = keyWords(b); if (ka.size < 3 || kb.size < 3) return false;
  let both = 0; for (const w of ka) if (kb.has(w)) both++;
  return both / Math.min(ka.size, kb.size) >= 0.6;
}
/** is `candidate` a repeat of any of the last `window` thoughts or of a joke already used on this game day? */
export function isRepeat(candidate: string, recent: string[], todays: string[] = [], window = 30): boolean {
  return recent.slice(-window).some((r) => sameThought(candidate, r)) || todays.some((r) => sameThought(candidate, r));
}
/** per-game-day list of thoughts told, kept in the saved world state */
export interface DayThoughts { day: number; told: string[] }
export function todaysTold(flags: Record<string, unknown>, day: number): string[] {
  const d = (flags.thoughtDay ??= { day, told: [] }) as DayThoughts;
  if (d.day !== day) { d.day = day; d.told = []; }
  return d.told;
}
export function noteTold(flags: Record<string, unknown>, day: number, t: string) { const told = todaysTold(flags, day); told.push(t); if (told.length > 80) told.shift(); }
