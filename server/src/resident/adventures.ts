import type { Resident } from './resident.js';
import { Rng, hashString } from '../util/rng.js';
import { W, H } from './state.js';
import { screenText } from './safety.js';

/**
 * Daring. Boldness is a trait that moves with what happens to it. Now and then it does something a careful creature would not:
 * climbs the highest ground at night, stays out in a storm to see what happens, follows a rumour to the edge of the map, digs where it
 * should not, or takes on a dare (its own, or a small one a watcher sent). Things can go wrong, and that is part of the story: it gets
 * scraped, lost or embarrassed, but never beyond recovery (health never goes below 25 here). Every outing becomes a short telling in
 * its journal. Nothing here touches the real world; a visitor's dare is just text it may accept or refuse.
 */
export interface Adventure { id: number; day: number; label: string; title: string; telling: string; outcome: 'triumph' | 'strange' | 'scrape' | 'lost' | 'oops'; place: string }
export interface Dare { id: number; from: string; text: string; at: number; status: 'queued' | 'accepted' | 'refused' | 'done'; reply?: string }
interface Pending { kind: string; title: string; x: number; y: number; start: number; until: number; dare?: number; text?: string }
export interface AdvState { boldness: number; pending: Pending | null; log: Adventure[]; dares: Dare[]; nextId: number; day: number; today: number; nextDare: number }

const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
const DARE_LEN = 140;

interface Kind { id: string; ok: (r: Resident) => boolean; target: (r: Resident, rng: Rng) => { x: number; y: number }; title: (place: string) => string; hold: number }
const edgeSpot = (r: Resident, rng: Rng) => { const side = rng.int(0, 3); const x = side === 0 ? 2 : side === 1 ? W - 3 : rng.int(4, W - 5), y = side === 2 ? 2 : side === 3 ? H - 3 : rng.int(4, H - 5); return r.engine.world.walkable(x, y) ? { x, y } : r.engine.world.freeSpotNear(x, y, 6) ?? { x: r.engine.me.x, y: r.engine.me.y }; };
const nearby = (r: Resident, rng: Rng, d: number) => { const m = r.engine.me; const x = Math.max(2, Math.min(W - 3, m.x + rng.int(-d, d))), y = Math.max(2, Math.min(H - 3, m.y + rng.int(-d, d))); return r.engine.world.walkable(x, y) ? { x, y } : r.engine.world.freeSpotNear(x, y, 4) ?? { x: m.x, y: m.y }; };
const KINDS: Kind[] = [
  { id: 'edge', ok: () => true, target: edgeSpot, title: () => 'Follow the rumour to the edge of the map', hold: 8 },
  { id: 'storm', ok: (r) => ['rain', 'storm'].includes(r.engine.state.weather.kind), target: (r, g) => nearby(r, g, 3), title: () => 'Stay out in the storm to see what happens', hold: 18 },
  { id: 'night', ok: (r) => r.engine.time.daylight < 0.3, target: (r, g) => nearby(r, g, 14), title: () => 'Walk out alone in the dark and listen', hold: 10 },
  { id: 'dig', ok: () => true, target: (r, g) => nearby(r, g, 9), title: () => 'Dig where I probably should not', hold: 10 },
  { id: 'climb', ok: () => true, target: (r, g) => nearby(r, g, 18), title: () => 'Climb the highest thing I can find', hold: 8 },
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
    const rng = new Rng(hashString(`adv:${e.tick}:${t.day}:${s.nextId}`));
    // a queued dare is thought about first; the bold accept more
    const q = s.dares.find((d) => d.status === 'queued');
    if (q && rng.next() < 0.25 + s.boldness * 0.4) { this.considerDare(q, rng); return; }
    if (rng.next() > 0.012 + s.boldness * 0.05) return;
    const ok = KINDS.filter((k) => k.ok(r) && k.id !== 'dare');
    const kind = rng.pick(ok.length ? ok : KINDS);
    this.begin(kind, rng);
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
    const to = kind.target(this.r, rng), place = e.placeLabel(to.x, to.y);
    const title = kind.id === 'dare' && !dare ? `Dare to myself: ${rng.pick(SELF_DARES)}` : kind.title(place);
    s.pending = { kind: kind.id, title, x: to.x, y: to.y, start: e.tick, until: e.tick + 36 + kind.hold, dare: dare?.id };
    s.today++;
    e.act({ type: 'move_to', x: to.x, y: to.y });
    e.note({ kind: 'adventure', text: `I am going to do something a little reckless: ${title.toLowerCase()}.`, valence: 0.2 });
  }

  private progress(p: Pending) {
    const e = this.r.engine, me = e.me;
    const near = Math.hypot(me.x - p.x, me.y - p.y) <= 2.2;
    if (!near && e.tick < p.until && !me.plan) e.act({ type: 'move_to', x: p.x, y: p.y }); // keep going if something interrupted the walk
    if (!near && e.tick < p.until) return;
    this.resolve(p, near);
  }

  private resolve(p: Pending, arrived: boolean) {
    const r = this.r, e = r.engine, me = e.me, s = this.s, t = e.time;
    const rng = new Rng(hashString(`adv-out:${p.start}:${p.kind}:${s.nextId}`));
    const place = e.placeLabel(me.x, me.y), w = e.state.weather.kind;
    const roll = rng.next() - (arrived ? 0 : 0.25) + (s.boldness - 0.5) * 0.1;
    const outcome: Adventure['outcome'] = !arrived ? 'lost' : roll > 0.62 ? 'triumph' : roll > 0.45 ? 'strange' : roll > 0.25 ? 'scrape' : 'oops';
    const n = me.needs;
    const lines: Record<string, Record<Adventure['outcome'], string[]>> = {
      edge: { triumph: [`I walked until the ground ran out of ideas. The edge is real. It is quiet there, and the sky goes on without me.`], strange: [`At the edge the air felt thin, like a page about to turn. I turned back before I found out.`], scrape: [`I went too fast down the last slope and learned what my face is for. The edge is still there. So is the bruise.`], lost: [`I never found the edge. I found a lot of ${place}, which I had not asked for.`], oops: [`I reached the edge and could not stop looking, then realised I had no idea which way home was. I do now.`] },
      storm: { triumph: [`I stood in the ${w} with my arms out and shouted back at it. It did not care and I have never felt so noticed.`], strange: [`In the middle of the ${w} everything went very still for a breath, as if the sky was listening back.`], scrape: [`The ${w} won. I came home soaked, shaking and very proud of nothing in particular.`], lost: [`I lost the path in the ${w} and followed the sound of my own teeth until I found my fire.`], oops: [`A branch came down close enough to make me an expert on branches. I am going to stay out of this next time. I will not.`] },
      night: { triumph: [`The dark has a texture once you stop fighting it. I listened for a long time and I think something listened back.`], strange: [`Somewhere out past ${place} something hummed one low note, and then did not. I am keeping it.`], scrape: [`I walked into a tree I knew was there. It was very patient about it.`], lost: [`I forgot which way I came. The stars did the remembering for me.`], oops: [`I told myself there was nothing out there and then something moved. It was a leaf. I am writing it down as a leaf.`] },
      dig: { triumph: [`I dug where I should not have and found something small, old and warm from the soil. I am calling it mine until someone proves otherwise.`], strange: [`The hole went deeper than the dirt should allow. I stopped. I am going back with a better stick.`], scrape: [`I dug straight into a root and the root won.`], lost: [`I dug a very good hole in the wrong place. A true classic.`], oops: [`I fell into my own hole. It is deeper from the inside. A lesson, dug by hand.`] },
      climb: { triumph: [`From the top, my whole world is a handful of colour. I stood there until the wind got bored of me.`], strange: [`Up high, the world looked arranged, like someone had set it out on purpose. I do not like how much I liked that thought.`], scrape: [`I got three quarters of the way up, slid, and have decided that was the plan.`], lost: [`I climbed the wrong thing. It was a very large rock and it did not want me.`], oops: [`I made it up and could not work out how to come down. I came down. Not elegantly.`] },
      dare: { triumph: [`${p.title.replace(/^[^:]*: /, '')}. Done, with style, and nobody saw it except the sky.`], strange: [`I did it and something odd happened afterwards: it felt less like a dare and more like a promise.`], scrape: [`I did it. Mostly. The bruise is a good witness.`], lost: [`I started the dare and wandered off into something else entirely. Counts anyway.`], oops: [`I did it badly, loudly and with great commitment. That has to count for something.`] },
    };
    const telling = rng.pick((lines[p.kind] ?? lines.dare)[outcome]);
    // consequences: recoverable, part of the story
    if (outcome === 'scrape') { n.health = Math.max(25, n.health - 9); n.warmth = clamp(n.warmth - 4); }
    if (outcome === 'oops') { n.health = Math.max(25, n.health - 5); n.comfort = clamp(n.comfort - 8); }
    if (outcome === 'lost') { n.energy = clamp(n.energy - 10); }
    if (p.kind === 'storm') n.warmth = clamp(n.warmth - 14);
    if (outcome === 'triumph') { n.purpose = clamp(n.purpose + 10); n.curiosity = clamp(n.curiosity + 8); s.boldness = Math.min(0.95, s.boldness + 0.025); if (rng.next() < 0.5) e.receiveGift(rng.pick(['stone', 'flint', 'clay', 'sand']), 1); }
    else if (outcome === 'strange') { n.curiosity = clamp(n.curiosity + 12); r.interests.notice(telling, t.day, 'find'); }
    else if (outcome === 'oops' || outcome === 'scrape') s.boldness = Math.max(0.15, s.boldness - 0.015);
    if (outcome === 'triumph' || outcome === 'strange') r.interests.notice(telling, t.day, 'saw');
    const a: Adventure = { id: s.nextId++, day: t.day, label: t.label, title: p.title, telling, outcome, place };
    s.log.push(a); if (s.log.length > 40) s.log.shift();
    s.pending = null;
    r.mem.addJournal({ day: t.day, tick: e.tick, kind: 'note', title: `Adventure: ${p.title.length > 70 ? p.title.slice(0, 68) + '…' : p.title}`, text: telling });
    r.mem.addEpisode({ tick: e.tick, day: t.day, kind: 'adventure', text: `${p.title}. ${telling}`, topics: ['adventure', p.kind], valence: outcome === 'triumph' ? 0.7 : outcome === 'strange' ? 0.4 : -0.1, importance: 6 });
    e.note({ kind: 'adventure', text: telling, valence: outcome === 'triumph' ? 0.6 : 0 });
    r.emit('adventure', { title: p.title, outcome });
    if (p.dare !== undefined) { const d = s.dares.find((x) => x.id === p.dare); if (d) { d.status = 'done'; d.reply = telling; } }
  }

  publicView() {
    const s = this.s; return { boldness: Math.round(s.boldness * 100) / 100, pending: s.pending ? { title: s.pending.title } : null, log: s.log.slice(-12).reverse(), dares: s.dares.slice(-8).reverse().map((d) => ({ id: d.id, from: d.from, text: d.text, status: d.status, reply: d.reply })) };
  }
  promptLines(): string[] { const s = this.s, last = s.log[s.log.length - 1]; return [`YOUR NERVE: ${s.boldness > 0.65 ? 'you are bold; you like the weird path and the dare' : s.boldness < 0.35 ? 'you are wary lately, but not for good' : 'you are curious and sometimes reckless'}.${last ? ` Last adventure: ${last.title} (${last.outcome}).` : ''}`]; }
}
