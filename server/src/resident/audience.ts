import type { Resident } from './resident.js';
import { Rng, hashString } from '../util/rng.js';
import { screenText } from './safety.js';

/**
 * A real part for the audience. Watchers can suggest a name for a place or a creature (it may accept or refuse), and vote on what it tries
 * next (the options are written by the server from what it really could do). Suggestions are DATA: a name is checked, cut down to a few
 * letters and never reaches a model as an instruction. One suggestion per person every few hours, a daily cap, and the people who matter
 * are named in the story when it keeps their name.
 */
export interface Suggestion { id: number; who: string; kind: 'place' | 'creature'; target: string; targetLabel: string; name: string; tick: number; status: 'pending' | 'accepted' | 'refused'; reply?: string }
interface AudState { list: Suggestion[]; nextId: number; day: string; today: number; credits: Array<{ day: number; who: string; what: string }>; places: Array<{ name: string; who: string; x: number; y: number; day: number; of: string }> }
const NONE = (): AudState => ({ list: [], nextId: 1, day: '', today: 0, credits: [], places: [] });
const COOLDOWN_MS = 3 * 3_600_000, DAILY_CAP = 24, MAX_PENDING = 4;
const OK_NAME = /^[\p{L}][\p{L} '’-]{1,19}$/u;
const ACCEPT = ['I tried it out loud. It fits. It stays.', 'Yes. I said it twice, to be sure, and both times it sounded right.', 'That is a good name. I will use it every chance I get.'];
const REFUSE = ['I tried it out loud and it did not fit. Maybe another name, another day.', 'It is a lovely thought, but it does not sound like them to me.', 'I said it to the wind and the wind shrugged. Not this one.'];

export class Audience {
  private last = new Map<string, number>();
  constructor(private r: Resident, private now: () => number = () => Date.now()) { r.engine.state.flags.spectators ??= NONE(); for (const [k, v] of Object.entries(NONE())) (this.s as any)[k] ??= v; }
  get s(): AudState { return this.r.engine.state.flags.spectators as AudState; }

  /** what can be named right now: places it has named (to give a second name) and wild ones close by that have no name yet */
  targets() {
    const e = this.r.engine, me = e.me;
    const places = Object.keys(me.places ?? {}).slice(-6).map((p) => ({ id: `place:${p}`, label: p, kind: 'place' as const }));
    const wild = this.r.creatures.s.list.filter((c) => !c.name).sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y)).slice(0, 5)
      .map((c) => ({ id: `creature:${c.id}`, label: `the ${c.kind === 'mistwalker' ? 'pale walker' : c.kind} ${Math.hypot(c.x - me.x, c.y - me.y) < 8 ? 'close by' : 'out there'}`, kind: 'creature' as const }));
    return [...wild, ...places];
  }

  suggest(key: string, who: string, kind: string, target: string, rawName: string): { ok: boolean; reply?: string; why?: string } {
    const s = this.s, t = this.now(), day = new Date(t).toISOString().slice(0, 10);
    if (s.day !== day) { s.day = day; s.today = 0; }
    const sc = screenText(String(rawName), 40);
    const name = sc.text.replace(/\s+/g, ' ').trim();
    if (!sc.ok || sc.severity >= 1 || sc.distress || !OK_NAME.test(name)) return { ok: false, why: 'Names are two to twenty letters, nothing fancy.' };
    const w = screenText(String(who ?? ''), 24); const display = (w.ok && w.severity === 0 ? w.text.replace(/[<>&"]/g, '').trim() : '').slice(0, 20) || 'a watcher';
    if (kind !== 'place' && kind !== 'creature') return { ok: false, why: 'unknown thing to name' };
    const tg = this.targets().find((x) => x.id === target && x.kind === kind); if (!tg) return { ok: false, why: 'That one is not around to be named right now.' };
    if (t - (this.last.get(key) ?? 0) < COOLDOWN_MS) return { ok: false, why: 'One name every few hours per person, so each one counts.' };
    if (s.today >= DAILY_CAP) return { ok: false, why: 'Plenty of names for today. Try again tomorrow.' };
    if (s.list.filter((x) => x.status === 'pending').length >= MAX_PENDING) return { ok: false, why: 'It already has a few names to think about.' };
    this.last.set(key, t); if (this.last.size > 500) this.last.clear(); s.today++;
    s.list.push({ id: s.nextId++, who: display, kind: kind as 'place' | 'creature', target, targetLabel: tg.label, name, tick: this.r.engine.tick, status: 'pending' });
    if (s.list.length > 40) s.list.shift();
    return { ok: true, reply: 'Sent. It will think about it and decide.' };
  }

  /** every few ticks: it makes up its mind about names that have waited a little */
  tick() {
    const e = this.r.engine, s = this.s;
    for (const x of s.list) {
      if (x.status !== 'pending' || e.tick - x.tick < 6) continue;
      const rng = new Rng(hashString(`name:${e.state.seed}:${x.id}`));
      const p = 0.5 + e.me.mood.valence * 0.25 + (x.name.length >= 3 && x.name.length <= 10 ? 0.12 : 0) + (x.name.includes(' ') ? -0.1 : 0);
      const yes = rng.chance(Math.max(0.15, Math.min(0.9, p)));
      x.status = yes ? 'accepted' : 'refused'; x.reply = yes ? rng.pick(ACCEPT) : rng.pick(REFUSE);
      if (!yes) continue;
      const t = e.time;
      // a watcher's words never go into a model prompt or its own thoughts: the name lives on the page, the story and the scene label only
      if (x.kind === 'place') { const [, pl] = x.target.split(/:(.*)/s); const spot = e.me.places[pl]; if (spot) { s.places.push({ name: x.name, who: x.who, x: spot.x, y: spot.y, day: t.day, of: pl }); if (s.places.length > 20) s.places.shift(); } }
      else { const c = this.r.creatures.s.list.find((q) => `creature:${q.id}` === x.target); if (c) { c.nick = x.name; c.trust = Math.max(c.trust, 20); } }
      s.credits.push({ day: t.day, who: x.who, what: `named ${x.kind === 'place' ? 'a place' : x.targetLabel} “${x.name}”` }); if (s.credits.length > 30) s.credits.shift();
      try { this.r.moments.add({ kind: 'audience', title: `Took a name from ${x.who}: ${x.name}`, text: `${x.who} suggested the name “${x.name}” for ${x.targetLabel}. ${x.reply}`, intensity: 5 }); } catch { /* best effort */ }
      try { this.r.mem.addEpisode({ tick: e.tick, day: t.day, kind: 'naming', text: 'Someone watching gave something here a name, and I kept it.', topics: ['naming', 'watchers'], valence: 0.5, importance: 4 }); } catch { /* best effort */ }
    }
  }

  /** two or three honest options for "what should I try next", written by the server from what it really could do */
  tryOptions(): Array<[string, string]> {
    const r = this.r, out: Array<[string, string]> = [];
    for (const x of r.ladder.upcoming(3)) out.push([`rung:${x.id}`, x.title]);
    if (out.length < 3 && r.wonders.openMysteryTitles().length) out.push(['mystery', `Chase the mystery of ${r.wonders.openMysteryTitles()[0]}`]);
    if (out.length < 3 && r.neighbors.here().length) out.push(['visit', `Go and sit with ${r.neighbors.here()[0].id[0].toUpperCase()}${r.neighbors.here()[0].id.slice(1)}`]);
    return out.slice(0, 3);
  }

  promptLines(): string[] {
    const e = this.r.engine; return this.s.list.some((x) => x.status === 'accepted' && e.tick - x.tick < 300) ? ['Someone watching gave something here a name lately, and you kept it.'] : [];
  }
  publicView() {
    const s = this.s;
    return { targets: this.targets(), recent: s.list.slice(-8).reverse().map((x) => ({ id: x.id, who: x.who, what: x.targetLabel, name: x.name, status: x.status, reply: x.reply ?? null })), credits: s.credits.slice(-8).reverse(), places: s.places.slice(-6).reverse().map((x) => ({ name: x.name, who: x.who, of: x.of, day: x.day })) };
  }
}
