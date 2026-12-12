import type { Resident } from './resident.js';
import { Rng, hashString } from '../util/rng.js';
import { W, H, T } from './state.js';
import { screenText } from './safety.js';
import { z } from 'zod';
import { DEFS } from './creatures.js';
import { compose, titleFor, fixCtx, type TellCtx } from './tellings.js';
const OUTSIDE = /\b(AI|A\.I\.|simulation|simulated|artificial|language model|the model|the server|the owner|tokens?|programme?d?|chatbot|algorithm|computers?|software|internet|google|gemini|openai)\b/i;

/**
 * Daring. Boldness is a trait that moves with what happens to it. Now and then it does something a careful creature would not:
 * climbs the highest ground at night, stays out in a storm to see what happens, follows a rumour to the edge of the map, digs where it
 * should not, or takes on a dare (its own, or a small one a watcher sent). Things can go wrong, and that is part of the story: it gets
 * scraped, lost or embarrassed, but never beyond recovery (health never goes below 25 here). Every outing becomes a short telling in
 * its journal. Nothing here touches the real world; a visitor's dare is just text it may accept or refuse.
 */
export interface Adventure { id: number; kind?: string; day: number; label: string; title: string; telling: string; outcome: 'triumph' | 'strange' | 'scrape' | 'lost' | 'oops'; place: string; momentId?: number }
export interface Dare { id: number; from: string; text: string; at: number; status: 'queued' | 'accepted' | 'refused' | 'done'; reply?: string }
interface Pending { waiting?: number; extra?: { creature?: string; lamp?: string; fear?: string; who?: string }; kind: string; title: string; x: number; y: number; start: number; until: number; dare?: number; text?: string }
export interface AdvState { llmKey?: string; llmN?: number; boldness: number; pending: Pending | null; log: Adventure[]; dares: Dare[]; nextId: number; day: number; today: number; nextDare: number }

const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
const DARE_LEN = 140;

interface Kind { id: string; ok: (r: Resident) => boolean; target: (r: Resident, rng: Rng) => { x: number; y: number }; title: (place: string) => string; hold: number }
const edgeSpot = (r: Resident, rng: Rng) => { const side = rng.int(0, 3); const x = side === 0 ? 2 : side === 1 ? W - 3 : rng.int(4, W - 5), y = side === 2 ? 2 : side === 3 ? H - 3 : rng.int(4, H - 5); return r.engine.world.walkable(x, y) ? { x, y } : r.engine.world.freeSpotNear(x, y, 6) ?? { x: r.engine.me.x, y: r.engine.me.y }; };
const nearby = (r: Resident, rng: Rng, d: number) => { const m = r.engine.me; const x = Math.max(2, Math.min(W - 3, m.x + rng.int(-d, d))), y = Math.max(2, Math.min(H - 3, m.y + rng.int(-d, d))); return r.engine.world.walkable(x, y) ? { x, y } : r.engine.world.freeSpotNear(x, y, 4) ?? { x: m.x, y: m.y }; };
const FEARS = ['deep water', 'the high ledge', 'the dark under the roots', 'the loud rock where thunder lands', 'the fox\'s long stare', 'the very cold pond'];
/** a spot in a place it has not been to lately: it tries several, and takes the first whose name is not among the last six outings (else the least recent) */
export function freshSpot(r: Resident, rng: Rng, pick: (g: Rng) => { x: number; y: number }): { x: number; y: number } {
  const recent = (r.adventures.s.log.slice(-6)).map((a) => a.place), e = r.engine; let best: { x: number; y: number } | null = null, bestRank = 99;
  for (let i = 0; i < 14; i++) { const sp = pick(rng), label = e.placeLabel(sp.x, sp.y), k = recent.lastIndexOf(label), rank = k < 0 ? -1 : k; if (rank < bestRank) { best = sp; bestRank = rank; } if (rank < 0) break; }
  return best ?? pick(rng);
}
const lampOf = (r: Resident) => r.inventions.s.list.find((i) => i.status === 'kept' && ((i.found ?? i.props).light ?? 0) >= 1 && i.kind !== 'verb')?.name;
const nearCreature = (r: Resident) => { const me = r.engine.me; return r.creatures.s.list.map((c) => ({ c, d: Math.hypot(c.x - me.x, c.y - me.y) })).filter((x) => x.d < 30).sort((a, b) => a.d - b.d)[0]?.c; };
const waterSpot = (r: Resident, g: Rng) => { const me = r.engine.me; return r.engine.world.nearestWater(me.x + g.int(-8, 8), me.y + g.int(-8, 8)) ?? { x: me.x, y: me.y }; };
/** a walkable spot beside the nearest tile of a terrain (high ground for a climb, trees for the dark under the roots) */
const terrainSpot = (r: Resident, g: Rng, terrain: T, fallback: (r: Resident, g: Rng) => { x: number; y: number }) => {
  const me = r.engine.me, w = r.engine.world; const cands: { x: number; y: number; d: number }[] = [];
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) if (w.terrainAt(x, y) === terrain) { const d = Math.hypot(x - me.x, y - me.y); if (d < 26) cands.push({ x, y, d }); }
  if (!cands.length) return fallback(r, g);
  const c = cands[g.int(0, cands.length - 1)]; return w.walkable(c.x, c.y) ? { x: c.x, y: c.y } : w.freeSpotNear(c.x, c.y, 4) ?? fallback(r, g);
};
/** where each fear lives, so the telling and the place agree */
const fearSpot = (fear: string, r: Resident, g: Rng) => /water|pond/.test(fear) ? waterSpot(r, g) : /ledge|thunder/.test(fear) ? terrainSpot(r, g, T.Rock, (a, b) => nearby(a, b, 12)) : /roots/.test(fear) ? terrainSpot(r, g, T.Forest, (a, b) => nearby(a, b, 12)) : nearby(r, g, 12);
const beaconSpot = (r: Resident, g: Rng) => { const b = r.verbs.s.beacons[r.verbs.s.beacons.length - 1]; return b ? (r.engine.world.walkable(b.x, b.y) ? { x: b.x, y: b.y } : r.engine.world.freeSpotNear(b.x, b.y, 3) ?? waterSpot(r, g)) : waterSpot(r, g); };
const bridgeSpot = (r: Resident, g: Rng) => { const b = r.projects.s.bridges[0]; return b ? { x: b.ax, y: b.ay } : waterSpot(r, g); };
/** the scenes the wonders ladder asks for (act two): never picked at random, only launched by act2.ts at the right moment */
const KINDS: Kind[] = [
  { id: 'lookback', ok: () => false, target: waterSpot, title: () => 'Look back at my own light', hold: 12 },
  { id: 'vigil', ok: () => false, target: beaconSpot, title: () => 'Spend the night at the beacon', hold: 24 },
  { id: 'bridgewalk', ok: () => false, target: bridgeSpot, title: () => 'Cross the rope bridge', hold: 8 },
  { id: 'bottle', ok: () => false, target: waterSpot, title: () => 'Leave a message in a bottle', hold: 8 },
  { id: 'shorenight', ok: () => false, target: waterSpot, title: () => 'Spend a night on the other shore', hold: 26 },
  { id: 'expedition', ok: (r) => r.engine.time.daylight < 0.35 && !!lampOf(r), target: (r, g) => nearby(r, g, 16), title: () => 'Take the lamp out into the dark', hold: 12 },
  { id: 'tracks', ok: (r) => !!nearCreature(r), target: (r, g) => { const c = nearCreature(r); return c ? { x: Math.round(c.x), y: Math.round(c.y) } : nearby(r, g, 10); }, title: () => 'Follow the tracks', hold: 10 },
  { id: 'trade', ok: (r) => r.neighbors?.here().length > 0, target: (r, g) => nearby(r, g, 4), title: () => 'Trade a story', hold: 6 },
  { id: 'cross2', ok: (r) => r.verbs.s.raft && r.voyage.s.stage === 'done' && r.engine.time.day - r.voyage.s.doneDay >= 3 && r.verbs.s.regions.filter((g) => g.biome === 'second shore').length < 2 && r.engine.time.daylight > 0.4, target: waterSpot, title: () => 'Cross the water again', hold: 14 },
  { id: 'fear', ok: (r) => r.engine.me.needs.health >= 55 && r.engine.time.daylight > 0.3, target: (r, g) => nearby(r, g, 12), title: () => 'Do the thing I am afraid of', hold: 10 },
  { id: 'edge', ok: () => true, target: edgeSpot, title: () => 'Follow the rumour to the edge of the map', hold: 8 },
  { id: 'storm', ok: (r) => ['rain', 'storm'].includes(r.engine.state.weather.kind), target: (r, g) => nearby(r, g, 3), title: () => 'Stay out in the storm to see what happens', hold: 18 },
  { id: 'night', ok: (r) => r.engine.time.daylight < 0.3, target: (r, g) => nearby(r, g, 14), title: () => 'Walk out alone in the dark and listen', hold: 10 },
  { id: 'dig', ok: () => true, target: (r, g) => nearby(r, g, 9), title: () => 'Dig where I probably should not', hold: 10 },
  { id: 'climb', ok: () => true, target: (r, g) => terrainSpot(r, g, T.Rock, (a, b) => nearby(a, b, 18)), title: () => 'Climb the highest thing I can find', hold: 8 },
  { id: 'dare', ok: () => true, target: (r, g) => nearby(r, g, 12), title: () => 'Do the thing I dared myself to do', hold: 6 },
];
const SELF_DARES = ['say good morning to the fox, out loud, like a neighbour', 'jump the widest gap I can find', 'sing at the top of my voice until something answers', 'balance on the oldest log and not fall', 'carry something heavy to the highest spot, for no reason', 'follow the first animal tracks I see until they stop', 'shout my own name at the hills and wait for the echo'];

export class Adventures {
  constructor(private r: Resident) {
    const e = r.engine, t = e.me.temperament;
    e.state.flags.adventure ??= { boldness: Math.round(((1 - t.caution) * 0.6 + t.curiosity * 0.4) * 100) / 100, pending: null, log: [], dares: [], nextId: 1, day: -1, today: 0, nextDare: 1 } satisfies AdvState;
  }
  get s(): AdvState { return this.r.engine.state.flags.adventure as AdvState; }
  get boldness() { return this.s.boldness; }

  // ------------------------------------------------------------------ dares from watchers (text is data; it may refuse)
  addDare(from: string, text: string): { ok: boolean; why?: string; reply?: string } {
    const t = text.replace(/\s+/g, ' ').trim().slice(0, DARE_LEN);
    if (t.length < 4) return { ok: false, why: 'say a little more' };
    const sc = screenText(t); if (sc.severity >= 2 || sc.distress) return { ok: false, why: 'it would rather not hear that one' };
    if (this.s.dares.filter((d) => d.status === 'queued').length >= 6) return { ok: false, why: 'it already has a pile of dares to think about' };
    const d: Dare = { id: this.s.nextDare++, from: from.replace(/[<>&"]/g, '').slice(0, 24) || 'someone', text: t, at: Date.now(), status: 'queued' };
    this.s.dares.push(d); if (this.s.dares.length > 30) this.s.dares.shift();
    return { ok: true, reply: 'Sent. It will decide if it dares.' };
  }

  // ------------------------------------------------------------------ the tick (every few ticks)
  tick() {
    const r = this.r, e = r.engine, me = e.me, s = this.s, t = e.time;
    if (s.day !== t.day) { s.day = t.day; s.today = 0; }
    if (me.status === 'sleeping' || me.status === 'collapsed' || r.killed) return;
    if (s.pending) { this.progress(s.pending); return; }
    if (me.needs.health < 40 || me.needs.energy < 25 || e.urgent()) return;
    if (s.today >= (s.boldness > 0.65 ? 3 : 2)) return;
    // a bold life has an outing or two most days: the later it gets without one, the likelier it goes
    const hour = t.hour, late = s.today === 0 && hour >= 13 && hour <= 20, owed = s.today === 0 && hour >= 9 && hour <= 20;
    const rng = new Rng(hashString(`adv:${e.tick}:${t.day}:${s.nextId}`));
    // a queued dare is thought about first; the bold accept more
    const q = s.dares.find((d) => d.status === 'queued');
    if (q && rng.next() < 0.25 + s.boldness * 0.4) { this.considerDare(q, rng); return; }
    if (rng.next() > (owed ? 0.07 : 0.015) + s.boldness * 0.08 + (late ? 0.18 : 0)) return;
    const ok = KINDS.filter((k) => k.ok(r) && k.id !== 'dare');
    // a different shape of outing from the last three whenever it can be; the rarer, richer shapes (a lamp night, tracks, a trade, a crossing, a fear) are favoured when they are possible
    const lastKinds = s.log.slice(-3).map((a) => a.kind), fresh = ok.filter((k) => !lastKinds.includes(k.id));
    const pool = fresh.length ? fresh : ok, rich = pool.filter((k) => ['expedition', 'tracks', 'trade', 'cross2', 'fear'].includes(k.id));
    const kind = rng.pick(rich.length && rng.chance(0.6) ? rich : pool.length ? pool : KINDS);
    this.begin(kind, rng);
  }

  /** start one of the scenes the wonders ladder asks for (act two), now: only when idle, awake and well */
  launch(id: string): boolean {
    const r = this.r, e = r.engine, me = e.me, kind = KINDS.find((k) => k.id === id);
    if (!kind || this.s.pending || me.status === 'sleeping' || me.status === 'collapsed' || r.killed || me.needs.health < 45 || me.needs.energy < 30 || e.urgent()) return false;
    this.begin(kind, new Rng(hashString(`launch:${id}:${e.tick}`))); return true;
  }

  private considerDare(d: Dare, rng: Rng) {
    const s = this.s, me = this.r.engine.me;
    const accept = rng.next() < 0.45 + s.boldness * 0.45 - (me.needs.energy < 35 ? 0.3 : 0);
    if (!accept) {
      d.status = 'refused'; d.reply = rng.pick([`${d.from}, no. Not that one. I have standards, and also knees.`, `I read “${d.text}” twice and decided I like my afternoon the way it is.`, `Nice try, ${d.from}. Ask me again when I am feeling reckless.`]);
      this.r.mem.addJournal({ day: this.r.engine.time.day, tick: this.r.engine.tick, kind: 'note', title: 'A dare I turned down', text: `${d.from} dared me: “${d.text}”. ${d.reply}` });
      return;
    }
    d.status = 'accepted';
    this.begin({ id: 'dare', ok: () => true, target: (r, g) => nearby(r, g, 12), title: () => `Dare from ${d.from}: ${d.text}`, hold: 6 }, rng, d);
  }

  private begin(kind: Kind, rng: Rng, dare?: Dare) {
    const e = this.r.engine, s = this.s;
    const fear = kind.id === 'fear' ? rng.pick(FEARS) : undefined;
    const to = ['tracks', 'cross2', 'lookback', 'vigil', 'bridgewalk', 'bottle', 'shorenight'].includes(kind.id) ? kind.target(this.r, rng) : freshSpot(this.r, rng, (g) => (fear ? fearSpot(fear, this.r, g) : kind.target(this.r, g))), place = e.placeLabel(to.x, to.y);
    const t = e.time, recent = s.log.filter((a) => a.day >= t.day - 14).map((a) => a.title);
    const extra: NonNullable<Pending['extra']> = {};
    if (kind.id === 'expedition') extra.lamp = lampOf(this.r);
    if (kind.id === 'tracks') { const c = nearCreature(this.r); if (c) extra.creature = DEFS.find((d) => d.kind === c.kind)?.label ?? c.kind; }
    if (kind.id === 'trade') { const n = this.r.neighbors.here()[0]; if (n) extra.who = n.id[0].toUpperCase() + n.id.slice(1); }
    if (fear) extra.fear = fear;
    const ctx0 = { ...this.ctx(place), ...extra };
    const title = dare ? `Dare from ${dare.from}: ${dare.text}` : kind.id === 'dare' ? `Dare to myself: ${rng.pick(SELF_DARES)}` : titleFor(kind.id, ctx0, rng, recent);
    s.pending = { kind: kind.id, title, x: to.x, y: to.y, start: e.tick, until: e.tick + 36 + kind.hold, dare: dare?.id, extra };
    s.today++;
    e.act({ type: 'move_to', x: to.x, y: to.y });
    e.note({ kind: 'adventure', text: `I am going to do something a little reckless: ${title.toLowerCase()}.`, valence: 0.2 });
  }

  private progress(p: Pending) {
    const e = this.r.engine, me = e.me;
    if (p.waiting) { if (e.tick - p.waiting > 40) p.waiting = 0; else return; } // a model telling is being written
    const near = Math.hypot(me.x - p.x, me.y - p.y) <= 2.2;
    if (!near && e.tick < p.until && !me.plan) e.act({ type: 'move_to', x: p.x, y: p.y }); // keep going if something interrupted the walk
    if (!near && e.tick < p.until) return;
    this.resolve(p, near);
  }

  private ctx(place: string): TellCtx {
    const e = this.r.engine, t = e.time, h = t.hour;
    const part = h < 5 ? 'night' : h < 9 ? 'early morning' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : h < 21 ? 'evening' : 'night';
    const held = Object.entries(e.me.inventory).filter(([, n]) => n > 0).map(([k]) => k.replace(/_/g, ' '));
    const nb = this.r.neighbors?.here()[0]; const me = e.me;
    const near = this.r.creatures?.s.list.map((c) => ({ c, d: Math.hypot(c.x - me.x, c.y - me.y) })).filter((x) => x.d < 9).sort((a, b) => a.d - b.d)[0];
    return { place, weather: e.state.weather.kind, part, season: t.season, interest: this.r.interests.top()?.name, carrying: held[0], mood: e.me.mood.word, company: nb ? nb.id[0].toUpperCase() + nb.id.slice(1) : undefined, creature: near ? (DEFS.find((d) => d.kind === near.c.kind)?.label ?? near.c.kind) : undefined };
  }

  private resolve(p: Pending, arrived: boolean) {
    const r = this.r, e = r.engine, me = e.me, s = this.s, t = e.time;
    const rng = new Rng(hashString(`adv-out:${p.start}:${p.kind}:${s.nextId}`));
    const place = fixCtx(p.kind, { ...this.ctx(e.placeLabel(me.x, me.y)), ...(p.extra ?? {}) }).place, w = e.state.weather.kind; // the place agrees with the shape (a water fear is at the shore)
    const roll = rng.next() - (arrived ? 0 : 0.25) + (s.boldness - 0.5) * 0.1;
    const outcome: Adventure['outcome'] = !arrived ? 'lost' : roll > 0.62 ? 'triumph' : roll > 0.45 ? 'strange' : roll > 0.25 ? 'scrape' : 'oops';
    const n = me.needs;
    // what it finds is decided first so the telling can name it
    const find = p.kind === 'dig' && outcome === 'triumph' ? rng.pick(['stone', 'flint', 'clay', 'sand', 'bent copper ring', 'flat blue pebble']) : undefined;
    const dareText = p.kind === 'dare' ? p.title.replace(/^[^:]*: /, '') : undefined;
    const recent = s.log.filter((a) => a.day >= t.day - 14).map((a) => a.telling);
    const telling = compose(p.kind, outcome, { ...this.ctx(place), ...(p.extra ?? {}), find: find?.replace(/_/g, ' '), dare: dareText }, rng, recent);
    // consequences: recoverable, part of the story
    if (outcome === 'scrape') { n.health = Math.max(25, n.health - 9); n.warmth = clamp(n.warmth - 4); }
    if (outcome === 'oops') { n.health = Math.max(25, n.health - 5); n.comfort = clamp(n.comfort - 8); }
    if (outcome === 'lost') { n.energy = clamp(n.energy - 10); }
    if (p.kind === 'storm') n.warmth = clamp(n.warmth - 14);
    if (outcome === 'triumph') { n.purpose = clamp(n.purpose + 10); n.curiosity = clamp(n.curiosity + 8); s.boldness = Math.min(0.95, s.boldness + 0.025); if (find && ['stone', 'flint', 'clay', 'sand'].includes(find)) e.receiveGift(find, 1); }
    else if (outcome === 'strange') { n.curiosity = clamp(n.curiosity + 12); }
    else if (outcome === 'oops' || outcome === 'scrape') s.boldness = Math.max(0.15, s.boldness - 0.015);
    const facts = `${p.title}. Outcome: ${outcome}. Place: ${place}. Weather: ${w}, ${this.ctx(place).part}, ${t.season}.${find ? ` It found: ${find.replace(/_/g, ' ')}.` : ''}${this.ctx(place).company ? ` ${this.ctx(place).company} was along.` : ''}${this.ctx(place).creature ? ` ${this.ctx(place).creature} was near.` : ''}`;
    if (this.llmOk()) {
      p.waiting = e.tick; this.s.llmN = (this.s.llmN ?? 0) + 1;
      void this.modelTelling(p, facts, telling, recent).then((txt) => this.finish(p, outcome, place, txt ?? telling, txt ? 'model' : 'script'));
    } else this.finish(p, outcome, place, telling, 'script');
  }

  private llmOk(): boolean {
    const s = this.s, key = new Date().toISOString().slice(0, 10);
    if (s.llmKey !== key) { s.llmKey = key; s.llmN = 0; }
    return (s.llmN ?? 0) < Number(process.env.RESIDENT_ADVENTURE_LLM_PER_DAY ?? 6) && this.r.llm.live && !this.r.llm.resting && !this.r.killed;
  }
  /** the telling written by a small routine-chain call (a few a day; the composed telling stands when no model answers or the answer is not good) */
  private async modelTelling(p: Pending, facts: string, composed: string, recent: string[]): Promise<string | null> {
    try {
      const res = await this.r.llm.call<{ telling: string }>({
        role: 'routine', kind: 'adventure', chain: 'routine', effort: 'off', maxTokens: 220,
        stable: 'You are Kami, a curious, slightly reckless wanderer on a small wild island. You tell what just happened in two or three short sentences, first person, past tense, concrete and a little funny. Name the real place, weather or creature given. Never start with "I". You know nothing outside this island. Reply ONLY JSON: {"telling":"..."}',
        dynamic: `What happened: ${facts}\nA plainer version, for reference only (do not copy it): ${composed}`,
        schema: z.object({ telling: z.string().trim().min(30).max(420) }), mock: () => ({ telling: composed }),
      });
      if (res.mocked) return null;
      const txt = res.value.telling.replace(/\s+/g, ' ').trim(), n8 = (x: string) => x.toLowerCase().replace(/[^a-z ]/g, '').split(/\s+/).slice(0, 8).join(' ');
      if (OUTSIDE.test(txt) || /legs have opinions|recommend neither|forbidden dirt/i.test(txt) || /^i\b/i.test(txt) || recent.some((x) => n8(x) === n8(txt))) return null;
      return txt;
    } catch { return null; }
  }

  private finish(p: Pending, outcome: Adventure['outcome'], place: string, telling: string, via: string) {
    const r = this.r, e = r.engine, me = e.me, s = this.s, t = e.time;
    if (!s.pending || s.pending !== p && s.pending.start !== p.start) return;
    if (outcome === 'strange') r.interests.notice(telling, t.day, 'find');
    if (outcome === 'triumph' || outcome === 'strange') r.interests.notice(telling, t.day, 'saw');
    const a: Adventure = { id: s.nextId++, kind: p.kind, day: t.day, label: t.label, title: p.title, telling, outcome, place };
    try { a.momentId = r.moments.add({ kind: 'adventure', title: p.title.slice(0, 78), text: telling, intensity: outcome === 'triumph' || outcome === 'strange' ? 7 : 5, x: me.x, y: me.y }).id; } catch { /* a missing highlight never stops a life */ }
    s.log.push(a); if (s.log.length > 40) s.log.shift();
    s.pending = null;
    if (p.kind === 'cross2' && outcome !== 'lost') this.newShore(t.day);
    r.mem.addJournal({ day: t.day, tick: e.tick, kind: 'note', title: `Adventure: ${p.title.length > 70 ? p.title.slice(0, 68) + '…' : p.title}`, text: telling });
    r.mem.addEpisode({ tick: e.tick, day: t.day, kind: 'adventure', text: `${p.title}. ${telling}`, topics: ['adventure', p.kind], valence: outcome === 'triumph' ? 0.7 : outcome === 'strange' ? 0.4 : -0.1, importance: 6 });
    e.note({ kind: 'adventure', text: telling, valence: outcome === 'triumph' ? 0.6 : 0 });
    r.emit('adventure', { title: p.title, outcome });
    try { r.act2?.onAdventure(p.kind, outcome); } catch { /* a ladder rung never stops a life */ }
    if (p.dare !== undefined) { const d = s.dares.find((x) => x.id === p.dare); if (d) { d.status = 'done'; d.reply = telling; } }
  }

  /** a second crossing finds a new shore: a named region with a creature of its own (at most two this way) */
  private newShore(day: number) {
    const r = this.r, v = r.verbs.s, rng = new Rng(hashString(`shore:${day}:${r.engine.state.seed}`));
    const NAMES = ['Gull\'s Lean', 'the Salt Doorstep', 'Driftwood Reach', 'the Quiet Spit', 'Low Tide Hill', 'Sandpiper Row'], taken = new Set(v.regions.map((g) => g.name));
    const name = rng.pick(NAMES.filter((n) => !taken.has(n)).length ? NAMES.filter((n) => !taken.has(n)) : NAMES);
    const CREATURES = [['sand otter', 'an otter that wore the beach like a coat'], ['stilt heron', 'a heron on legs far too long for its dignity'], ['shell hermit', 'a crab in a shell far too big, steering like a ship']];
    const [kind] = rng.pick(CREATURES), find = rng.pick(['a ring of driftwood set up like seats', 'a rusty bell half-buried in sand', 'a line of white stones leading nowhere', 'a pool that held the whole sky']);
    v.regions.push({ id: v.nextId++, name, biome: 'second shore', day, features: [find, `${kind}s`], visited: 1, named: true } as any);
    if (v.creatures.length < 20 && !v.creatures.some((c) => c.name === kind)) v.creatures.push({ name: kind, trust: 0, fed: 0, first: day, note: 'only seen on the second shore' });
    r.moments.add({ kind: 'venture', title: `Found a new shore: ${name}`, text: `Across the water again, and this time I found ${name}: ${find}.`, intensity: 6 });
  }

  publicView() {
    const s = this.s; return { boldness: Math.round(s.boldness * 100) / 100, pending: s.pending ? { title: s.pending.title } : null, log: s.log.slice(-12).reverse(), dares: s.dares.slice(-8).reverse().map((d) => ({ id: d.id, from: d.from, text: d.text, status: d.status, reply: d.reply })) };
  }
  promptLines(): string[] { const s = this.s, last = s.log[s.log.length - 1]; return [`YOUR NERVE: ${s.boldness > 0.65 ? 'you are bold; you like the weird path and the dare' : s.boldness < 0.35 ? 'you are wary lately, but not for good' : 'you are curious and sometimes reckless'}.${last ? ` Last adventure: ${last.title} (${last.outcome}).` : ''}`]; }
}
