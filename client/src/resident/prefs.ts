import { store } from './net';

/** Settings kept on this phone only (nothing is sent anywhere). */
export interface Prefs { text: 's' | 'm' | 'l'; reduce: boolean; sound: boolean; haptics: boolean; pop: { moments: boolean; finds: boolean; news: boolean; polls: boolean }; quiet: { on: boolean; from: number; to: number } }
const DEF: Prefs = { text: 'm', reduce: false, sound: false, haptics: true, pop: { moments: true, finds: true, news: true, polls: true }, quiet: { on: false, from: 22, to: 8 } };
const KEY = 'resident.prefs';
const load = (): Prefs => { try { const j = JSON.parse(localStorage.getItem(KEY) || '{}'); return { ...DEF, ...j, pop: { ...DEF.pop, ...(j.pop || {}) }, quiet: { ...DEF.quiet, ...(j.quiet || {}) } }; } catch { return DEF; } };
export const prefs = store<Prefs>(load());
export function applyPrefs() {
  const r = document.documentElement, p = prefs.value;
  r.classList.toggle('ts-s', p.text === 's'); r.classList.toggle('ts-l', p.text === 'l'); r.classList.toggle('rm', p.reduce);
}
export function setPrefs(p: Partial<Prefs>) { prefs.value = { ...prefs.value, ...p }; try { localStorage.setItem(KEY, JSON.stringify(prefs.value)); } catch { /* private mode */ } applyPrefs(); }
/** inside the owner's quiet hours? then no pop-ups, chimes or buzzes */
export function quietNow(): boolean { const q = prefs.value.quiet; if (!q.on) return false; const h = new Date().getHours(); return q.from <= q.to ? h >= q.from && h < q.to : h >= q.from || h < q.to; }
export function buzz(ms: number | number[]) { if (prefs.value.haptics && !quietNow()) { try { navigator.vibrate?.(ms); } catch { /* not supported */ } } }
