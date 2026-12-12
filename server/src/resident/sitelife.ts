import type { Resident } from './resident.js';
import { cutWords } from './text.js';
import type { WsView } from './workstation/types.js';
import { Rng, hashString } from '../util/rng.js';
import { pickHit } from './outside/learn.js';
import { checkUrl } from './outside/hardno.js';
import { isMeta, isWallPage, catsFor, pickPlace, placeAction, syntheticHost, postcard, thingFrom, windowThing, PLACES, type Cat, type Place } from './places.js';

/**
 * Its life on the internet. The internet is a set of windows onto far-off places. Several times a day it goes "out" for a stretch
 * (an outing): it starts from something it is into, follows links from page to page like a rabbit hole, and comes back with finds and
 * opinions. It remembers which places it likes, which it dislikes, which it visits by habit and which it avoids. The owner decides,
 * per site, how much it may do with an account it has there (read only, may post, may also message); the default is read only.
 * Everything here runs without a model call: reading is Tier 0, the pages are untrusted data, and no outing step logs in or submits.
 */
export type Trust = 'read' | 'post' | 'message';
export interface Site { host: string; visits: number; firstDay: number; lastDay: number; days: number[]; feeling: number; titles: string[]; loginWall: number; note?: string }
interface Stop { host: string; title: string; url: string; len: number }
interface Outing { id: number; day: number; startTick: number; endTick: number; seed: string; trail: Stop[]; lastHop: number; why: string; cat?: Cat; place?: string; second?: boolean }
interface Done { day: number; label: string; seed: string; stops: { host: string; title: string }[]; summary: string; liked?: string; disliked?: string; place?: string; cat?: Cat; postcard?: string }
export interface Card { day: number; label: string; text: string; host: string; cat: Cat }
export interface Act { day: number; label: string; site: string; what: string; url?: string }
interface State { backoff?: Record<string, number>; sites: Record<string, Site>; trust: Record<string, Trust>; outing: Outing | null; done: Done[]; slots: Record<string, number>; day: number; nextId: number; acts: Act[]; posts: Record<string, { day: number; n: number }>; cards?: Card[]; lastSkip?: { tick: number; why: string } }

const SLOTS: Array<[number, number]> = [[8, 11], [13, 16], [19, 21]];
const MAX_HOPS = 7, OUTING_TICKS = 20, HOP_EVERY = 2, POST_PER_DAY = 3;
const NAV = /^(log ?in|sign ?(in|up)|register|cookie|privacy|terms|contact|about us|subscribe|share|donate|advert|skip|menu|home|next|previous|top)$/i;
const NEG = /(subscribe to continue|accept all cookies|we use cookies|sign in to (continue|read)|log in to (continue|read)|paywall|advertisement|sponsored|newsletter|enable javascript)/gi;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const hostOf = (u: string) => { try { return new URL(u).hostname.toLowerCase().replace(/^www\./, ''); } catch { return ''; } };
const WONDERS = ['owls', 'tides', 'moss', 'lighthouses', 'bees', 'comets', 'bridges', 'lakes', 'kites', 'clocks'];

export class SiteLife {
  constructor(private r: Resident) {
    r.engine.state.flags.sitelife ??= { sites: {}, trust: {}, outing: null, done: [], slots: {}, day: -1, nextId: 1, acts: [], posts: {} } satisfies State;
    const st = r.engine.state.flags.sitelife as State; st.cards ??= [];
    for (const h of Object.keys(st.sites)) if (isMeta(`https://${h}/`) || /^(auth|login|foundation)\./.test(h) || h === 'wikimediafoundation.org') delete st.sites[h]; // not places: login, auth and donation hosts
    // walls were once counted as places (Cloudflare's "Just a moment..." became a liked, daily habit): forget them, idempotently
    for (const h of Object.keys(st.sites)) if (st.sites[h].titles.length && st.sites[h].titles.every((t) => isWallPage(t))) delete st.sites[h];
    for (const d of st.done) d.stops = d.stops.filter((x) => !isWallPage(x.title) && !isMeta(`https://${x.host}/`));
    for (const c of st.cards ?? []) void c;
    st.backoff ??= {};
  }
  get s(): State { return this.r.engine.state.flags.sitelife as State; }

  // ------------------------------------------------------------------ what it thinks of places
  /** called for every page it reads (the text is already screened; it is only counted, never obeyed) */
  observe(v: Pick<WsView, 'url' | 'title' | 'text'>) {
    const synth = !/^https?:/i.test(v.url); const host = synth ? syntheticHost(v.url) : hostOf(v.url); if (!host || (!synth && !checkUrl(v.url).ok)) return;
    if (!synth && isWallPage(v.title, v.text)) { this.wall(host); return; } // a challenge or block page is a failure to read, not a visit
    if (!synth && isMeta(v.url, v.title)) return; // a revision history, talk page, login or donation page is not a place
    const e = this.r.engine, day = e.time.day, s = this.s;
    const st = (s.sites[host] ??= { host, visits: 0, firstDay: day, lastDay: day, days: [], feeling: 0, titles: [], loginWall: 0 });
    st.visits++; st.lastDay = day; if (!st.days.includes(day)) { st.days.push(day); if (st.days.length > 20) st.days.shift(); }
    const t = cutWords(v.title || '', 80); if (t && !st.titles.includes(t)) { st.titles.push(t); if (st.titles.length > 4) st.titles.shift(); }
    const neg = (v.text.match(NEG) ?? []).length;
    if (/sign in to|log in to/i.test(v.text.slice(0, 800)) && v.text.length < 900) st.loginWall++;
    st.feeling = clamp(st.feeling * 0.88 + (v.text.length > 1200 ? 0.16 : -0.04) - 0.12 * Math.min(3, neg) - (st.loginWall > 1 ? 0.05 : 0), -1, 1);
    const keys = Object.keys(s.sites); if (keys.length > 60) { const drop = keys.sort((a, b) => s.sites[a].lastDay - s.sites[b].lastDay)[0]; delete s.sites[drop]; }
    const o = s.outing; if (o) o.trail.push({ host, title: t || host, url: v.url, len: v.text.length });
  }
  /** a site showed a wall: it is left alone for a day (no visit, no feeling, no habit) */
  wall(host: string) { const s = this.s; (s.backoff ??= {})[host] = this.r.engine.time.day + 1; this.act(host, 'the window showed a wall, so I will leave it alone for a day'); }
  backedOff(host: string): boolean { const b = this.s.backoff?.[host.replace(/^www\./, '')]; return b !== undefined && this.r.engine.time.day < b; }
  tag(st: Site): 'like' | 'dislike' | 'avoid' | 'fine' { return st.visits >= 3 && st.feeling < -0.45 ? 'avoid' : st.visits >= 2 && st.feeling < -0.15 ? 'dislike' : st.visits >= 3 && st.feeling > 0.3 ? 'like' : 'fine'; }
  habit(st: Site, day: number): 'daily' | 'weekly' | 'now and then' { const w = st.days.filter((d) => day - d < 7).length; return w >= 4 ? 'daily' : st.days.filter((d) => day - d < 14).length >= 2 ? 'weekly' : 'now and then'; }
  avoided(): string[] { return Object.values(this.s.sites).filter((x) => this.tag(x) === 'avoid').map((x) => x.host); }
  private line(st: Site, day: number): string {
    const tg = this.tag(st), h = this.habit(st, day), rng = new Rng(hashString(st.host));
    if (tg === 'like') return rng.pick([`I like ${st.host}: there is always something to read. I go ${h === 'now and then' ? 'when I can' : h}.`, `${st.host} feels like a quiet room full of books. I come ${h === 'now and then' ? 'back' : h}.`]);
    if (tg === 'avoid') return rng.pick([`I keep away from ${st.host}. It nags and asks me to sign in.`, `${st.host} is too loud for me, so I stay away.`]);
    if (tg === 'dislike') return `${st.host} is not for me, I think, though I have not made up my mind.`;
    return `${st.host}: I have been ${st.visits} time${st.visits === 1 ? '' : 's'}${st.titles.length ? `; I remember “${st.titles[st.titles.length - 1]}”` : ''}.`;
  }
  favourites() {
    const day = this.r.engine.time.day;
    return Object.values(this.s.sites).sort((a, b) => (b.feeling * 3 + b.visits) - (a.feeling * 3 + a.visits)).slice(0, 14).map((x) => ({ host: x.host, visits: x.visits, feeling: Math.round(x.feeling * 100) / 100, tag: this.tag(x), habit: this.habit(x, day), line: this.line(x, day), trust: this.trustOf(x.host), since: x.firstDay + 1 }));
  }

  // ------------------------------------------------------------------ the owner's say on what it may do at a site with its own account
  trustOf(host: string): Trust { return this.s.trust[host.replace(/^www\./, '').toLowerCase()] ?? 'read'; }
  setTrust(host: string, level: string): boolean {
    const h = host.replace(/^www\./, '').toLowerCase().trim(); if (!/^[a-z0-9.-]{3,80}$/.test(h) || !['read', 'post', 'message'].includes(level)) return false;
    if (level === 'read') delete this.s.trust[h]; else this.s.trust[h] = level as Trust;
    this.act(h, `the owner set what it may do here: ${level === 'read' ? 'read only' : level === 'post' ? 'may post as its own account' : 'may post and message'}`);
    return true;
  }
  /** may it post (post=true) or message at this site right now? Enforces the level, the daily rate and that it has an account there. */
  may(host: string, what: 'post' | 'message', hasAccount: boolean): { ok: boolean; why?: string } {
    if (!hasAccount) return { ok: false, why: 'I have no account there that my keeper approved.' };
    const lv = this.trustOf(host);
    if (what === 'post' && lv === 'read') return { ok: false, why: 'my keeper has only let me read there.' };
    if (what === 'message' && lv !== 'message') return { ok: false, why: 'my keeper has not let me message people there.' };
    const day = this.r.engine.time.day, p = (this.s.posts[host] ??= { day, n: 0 }); if (p.day !== day) { p.day = day; p.n = 0; }
    if (p.n >= POST_PER_DAY) return { ok: false, why: 'I have posted enough there today.' };
    return { ok: true };
  }
  countPost(host: string) { const p = this.s.posts[host]; if (p) p.n++; }
  act(site: string, what: string, url?: string) { const t = this.r.engine.time; this.s.acts.push({ day: t.day, label: t.label, site, what: what.slice(0, 160), url }); if (this.s.acts.length > 80) this.s.acts.shift(); }

  // ------------------------------------------------------------------ outings
  /** where this trip starts: a window chosen by what it is into (never Wikipedia first), or a question it is following */
  private seedTopic(rng: Rng): { q: string; why: string; place?: Place; cat?: Cat } {
    const r = this.r, ints = r.interests.active.slice(0, 3), top = r.interests.top(), f = r.follow?.s?.topic;
    const recent = this.s.done.slice(-8).map((d) => d.place ?? '');
    // every third outing is an "odd one out" window it has not seen in the last 10 outings (and any host over 35% of the last 20 outings sits out)
    const odd = this.oddWindow(rng); if (odd) return { q: odd.cat, why: 'I felt like looking somewhere I had not looked in a while', place: odd, cat: odd.cat };
    // a goal whose next step is a trip to a window steers the trip toward what the goal is about
    try { const g = r.inner.active[0]; if (g && r.inner.status(g).step.kind === 'window' && rng.next() < 0.6) { const topic = g.text.toLowerCase().replace(/^(to |go deeper into |learn about |find out about |understand )/, '').replace(/[.!]+$/, '').slice(0, 40); const cats = catsFor(topic), place = pickPlace(cats, rng, recent); return { q: topic, why: `I want to get on with my goal about ${topic}`, place, cat: place.cat }; } } catch { /* the goal is only a nudge */ }
    if (top && rng.next() < 0.75) {
      // two or three interests take turns, so the windows are not always the strongest one's
      const pickI = ints.length > 1 && rng.chance(0.4) ? rng.pick(ints) : top;
      const cats = catsFor(pickI.name), place = pickPlace(cats, rng, recent);
      return { q: pickI.name.replace(/ and .*/, ''), why: `I am drawn to ${pickI.name}`, place, cat: place.cat };
    }
    const open = r.mem.questions('open')[0]?.question; if (open && rng.next() < 0.5) return { q: open, why: 'a question has been following me' };
    if (f) return { q: f, why: `I am following ${f} this week` };
    const place = pickPlace(['odd', 'life', 'sky'], rng, recent);
    return { q: place.cat, why: 'I just want to see what is out there', place, cat: place.cat };
  }
  /** the host an outing mostly read from */
  private mainHost(d: Done): string { const p = d.place ? PLACES.find((x) => x.id === d.place) : undefined; return p?.host ?? d.stops[0]?.host ?? ''; }
  /** the odd-one-out window for this outing, or null when it is not the odd turn: two of three follow the weekly topic, the third goes somewhere new, read-only */
  oddWindow(rng: Rng): Place | null {
    const done = this.s.done, last20 = done.slice(-20).map((d) => this.mainHost(d)).filter(Boolean);
    const share = (h: string) => last20.length ? last20.filter((x) => x === h).length / last20.length : 0;
    const wikiHeavy = share('en.wikipedia.org') > 0.35;
    if (done.length % 3 !== 2 && !wikiHeavy) return null;
    const seen = done.slice(-10).map((d) => d.place).filter(Boolean);
    const pool = PLACES.filter((p) => !/wikipedia\.org$/.test(p.host) && !seen.includes(p.id) && share(p.host) <= 0.35);
    return pool.length ? rng.pick(pool) : null;
  }
  private slotKey(): string | null { const t = this.r.engine.time; const i = SLOTS.findIndex(([a, b]) => t.hour >= a && t.hour < b); return i < 0 ? null : `${t.day}:${i}`; }
  private skip(why: string) { this.s.lastSkip = { tick: this.r.engine.tick, why }; }

  /** run each game tick (cheap). It never calls a model and never logs in, submits or posts. */
  tick() {
    const r = this.r, e = r.engine, ws = r.workstation, s = this.s, t = e.time;
    if (s.day !== t.day) { s.day = t.day; for (const k of Object.keys(s.slots)) if (!k.startsWith(`${t.day}:`)) delete s.slots[k]; }
    if (!ws || r.killed || ws.frozen || (r.outside?.tools.mode('computer') ?? 'auto') !== 'auto') { if (s.outing) this.finish('the window went dark'); return; }
    const o = s.outing;
    if (o) {
      const n = e.me.needs; const tired = n.hunger < 25 || n.thirst < 25 || n.energy < 20 || n.health < 40 || e.urgent() || e.me.status === 'sleeping';
      if (tired) return this.finish('my body called me back');
      if (e.tick >= o.endTick || o.trail.length >= MAX_HOPS) return this.finish(o.trail.length >= MAX_HOPS ? 'I had read enough for one trip' : 'the trip ran out of time');
      if (ws.queue.length || e.tick - o.lastHop < HOP_EVERY) return;
      o.lastHop = e.tick; this.hop(o);
      return;
    }
    // at least one trip every day while awake: when the usual slots passed with none, a catch-up trip may start in the afternoon with gentler limits
    const key = this.slotKey(), catchKey = `${t.day}:c`;
    const none = !s.done.some((d) => d.day === t.day);
    const useCatch = none && !s.slots[catchKey] && t.hour >= 14 && t.hour < 22 && !(key && !s.slots[key]);
    const useSlot = !!key && !s.slots[key];
    if (!useSlot && !useCatch) return;
    if (ws.queue.length) return;
    const n = e.me.needs, lim = useSlot ? { h: 40, t: 40, en: 35, hp: 50 } : { h: 22, t: 22, en: 22, hp: 35 };
    if (e.me.status === 'sleeping') return;
    if (n.hunger < lim.h || n.thirst < lim.t || n.energy < lim.en || n.health < lim.hp || e.urgent()) { this.skip(`too tired, hungry or hurt to go out (${useSlot ? 'slot' : 'catch-up'})`); return; }
    s.slots[useSlot ? key! : catchKey] = 1;
    const rng = new Rng(hashString(`out:${t.day}:${key ?? 'c'}:${s.nextId}`)); const seed = this.seedTopic(rng);
    s.outing = { id: s.nextId++, day: t.day, startTick: e.tick, endTick: e.tick + OUTING_TICKS, seed: seed.q, trail: [], lastHop: e.tick - HOP_EVERY, why: seed.why, cat: seed.cat, place: seed.place?.id };
    e.note({ kind: 'outing', text: seed.place ? `${seed.why}. I am going to look into ${seed.place.look}.` : `${seed.why}. I am going to look out of the window for a while: ${seed.q}.`, valence: 0.3, topics: ['internet', 'window'] });
    if (seed.place) ws.enqueue(placeAction(seed.place, t.day));
    else ws.enqueue(/\?$/.test(seed.q) || seed.q.includes(' ') ? { do: 'search', query: seed.q.slice(0, 120) } : { do: 'wiki', title: seed.q });
    this.act('(start)', `went out to look at: ${seed.q}${seed.place ? ` (${seed.place.host})` : ''}`);
  }

  private hop(o: Outing) {
    const r = this.r, ws = r.workstation!, v = ws.view; if (!v) return;
    if (isWallPage(v.title, v.text)) { this.finish('the window showed a wall'); return; }
    const rng = new Rng(hashString(`hop:${o.id}:${o.trail.length}:${r.engine.tick}`)), avoid = new Set(this.avoided());
    const seen = new Set(o.trail.map((x) => x.url)), here = hostOf(v.url) || syntheticHost(v.url), sameCount = o.trail.filter((x) => x.host === here).length;
    // after a first stop, a second window of the same kind (a different host) makes the trip wider than one site
    if (o.cat && !o.second && o.trail.length >= 2 && rng.chance(0.5)) {
      o.second = true; const p = pickPlace([o.cat], rng, this.s.done.slice(-8).map((d) => d.place ?? '').concat(o.place ?? ''), here);
      if (p.host !== here) { ws.enqueue(placeAction(p, r.engine.time.day)); return; }
    }
    const cands = v.links.filter((l) => {
      const h = hostOf(l.href); if (!h || avoid.has(h) || this.backedOff(h) || seen.has(l.href) || NAV.test(l.text.trim()) || l.text.trim().length < 4 || l.text.length > 70) return false;
      if (isMeta(l.href, l.text)) return false;
      if (h === here && sameCount >= 3) return false; // do not stay on one site forever
      return !!pickHit([{ url: l.href, title: l.text }]);
    });
    if (!cands.length) { this.finish('the page led nowhere new'); return; }
    // prefer a host it has not stood on in this trip
    const newHost = cands.filter((c) => !o.trail.some((x) => x.host === hostOf(c.href)));
    const pool = newHost.length ? newHost : cands;
    const pick = pool[rng.int(0, Math.min(pool.length - 1, 12))];
    ws.enqueue({ do: 'open', url: pick.href });
  }

  private finish(why: string) {
    const r = this.r, e = r.engine, s = this.s, o = s.outing; if (!o) return; s.outing = null;
    const t = e.time; const stops = o.trail.filter((x, i, a) => a.findIndex((y) => y.url === x.url) === i);
    if (stops.length < 1) return;
    const real = stops.filter((x) => !isMeta(x.url, x.title));
    const best = [...(real.length ? real : stops)].sort((a, b) => b.len - a.len)[0];
    const liked = Object.values(s.sites).filter((x) => stops.some((p) => p.host === x.host) && x.feeling > 0.15).sort((a, b) => b.feeling - a.feeling)[0];
    const bad = Object.values(s.sites).filter((x) => stops.some((p) => p.host === x.host) && x.feeling < -0.15).sort((a, b) => a.feeling - b.feeling)[0];
    // the postcard: one line in its own words about one specific thing, never a pasted title
    const cat: Cat = o.cat ?? catsFor(o.seed)[0];
    const titles = [best, ...real.filter((x) => x !== best)].map((x) => x.title);
    const wt = windowThing(best.host, best.title);
    const card = postcard(cat, titles, new Rng(hashString(`card:${o.id}:${t.day}`)), (s.cards ?? []).slice(-14).map((c) => c.text), wt ? [wt] : []);
    const hosts = [...new Set(stops.map((x) => x.host))].slice(0, 3);
    const where = hosts.length > 1 ? `${hosts.slice(0, -1).join(', ')} and ${hosts[hosts.length - 1]}` : hosts[0];
    const text = `${o.why[0].toUpperCase()}${o.why.slice(1)}, so I looked out of the window${where ? `, at ${where}` : ''}. ${card ?? 'I read for a while and did not find the one thing to bring home.'}${liked ? ` I liked ${liked.host}.` : ''}${bad ? ` ${[`${bad.host} was not for me today.`, `I did not warm to ${bad.host}, and that is allowed.`, `${bad.host} had nothing for me this time.`][hashString(`bad:${bad.host}:${t.day}`) % 3]}` : ''}`;
    s.done.push({ day: o.day, label: t.label, seed: o.seed, stops: stops.map((x) => ({ host: x.host, title: x.title })).slice(0, 8), summary: text, liked: liked?.host, disliked: bad?.host, place: o.place, cat, postcard: card ?? undefined }); if (s.done.length > 30) s.done.shift();
    if (card) { (s.cards ??= []).push({ day: t.day, label: t.label, text: card, host: best.host, cat }); if (s.cards.length > 30) s.cards.shift(); }
    r.mem.addJournal({ day: t.day, tick: e.tick, kind: 'note', title: `Out at the window: ${o.seed}`.slice(0, 80), text });
    r.mem.addEpisode({ tick: e.tick, day: t.day, kind: 'learned', text: text.slice(0, 460), topics: ['internet', 'window', 'reading', ...o.seed.split(/\s+/).slice(0, 2)], valence: bad ? 0.1 : 0.5, arousal: 0.4, importance: 4 });
    const thing = thingFrom(best.title); if (thing) r.interests.notice(thing, t.day, 'read');
    const rd = s.done.filter((d) => d.day === t.day).length;
    if (card && rd <= 2) r.moments.add({ kind: 'learned', title: 'A postcard from the window', text: card, intensity: rd === 1 ? 7 : 5 });
    e.me.needs.curiosity = clamp(e.me.needs.curiosity + 10, 0, 100);
    this.act('(end)', `came back from ${o.seed}: ${stops.length} places`);
  }

  /** today's postcards (newest last), for the story feed, thoughts and Talk */
  cardsToday(): Card[] { const d = this.r.engine.time.day; return (this.s.cards ?? []).filter((c) => c.day === d); }
  /** a first sentence of today's postcard as a thought (empty when it has none) */
  thoughtLines(): string[] { return this.cardsToday().slice(-1).map((c) => c.text.split(/(?<=[.!?])\s+/)[0]).filter(Boolean); }
  /** the places it knows and how many are not Wikipedia, for views and tests */
  hostList(): string[] { return Object.keys(this.s.sites); }

  // ------------------------------------------------------------------ views
  outingView() {
    const s = this.s, o = s.outing, ws = this.r.workstation, v = ws?.view, day = this.r.engine.time.day;
    const last = s.done[s.done.length - 1];
    const here = v && ws && Date.now() - (ws as any).viewAt < 10 * 60_000 ? { host: hostOf(v.url) || v.url.split(':')[0].slice(0, 20), title: cutWords(v.title, 90), url: v.url } : null;
    const live = !!o;
    const comment = !live ? null : here ? this.commentary(here.host, here.title) : 'Opening a window...';
    return {
      out: live, reason: o?.why ?? null, topic: o?.seed ?? null, here: live ? here : null, comment, hops: o?.trail.length ?? 0,
      lastTrip: last ? { day: last.day + 1, summary: last.summary, stops: last.stops.slice(0, 5) } : null,
      today: s.done.filter((d) => d.day === day).map((d) => ({ label: d.label, seed: d.seed, summary: d.summary, postcard: d.postcard, host: d.stops[0]?.host })).slice(-3),
      postcards: (s.cards ?? []).slice(-8).reverse().map((c) => ({ day: c.day + 1, text: c.text, host: c.host })),
    };
  }
  private commentary(host: string, title: string): string {
    const st = this.s.sites[host], rng = new Rng(hashString(host + title));
    if (st && this.tag(st) === 'like') return rng.pick([`Back at ${host}. This is one of my places.`, `${host} again. I always find something here.`]);
    if (st && st.loginWall > 0) return `${host} wants me to sign in. I would rather read than be asked for things.`;
    return rng.pick([`Reading “${cutWords(title, 50)}”. I do not know much about this yet.`, `A far-off place: “${cutWords(title, 50)}”. I wonder who wrote it, and why.`, `This one is about “${cutWords(title, 50)}”. I am following the thread.`]);
  }
  ownerView(accounts: Array<{ site: string; handle: string; status: string }> = []) {
    const s = this.s;
    return { sites: this.favourites(), trust: s.trust, accounts: accounts.map((a) => ({ site: a.site, handle: a.handle, status: a.status, trust: this.trustOf(a.site) })), activity: s.acts.slice(-40).reverse(), outing: this.outingView() };
  }
  promptLines(): string[] {
    const fav = this.favourites().filter((x) => x.tag === 'like').slice(0, 3).map((x) => x.host), av = this.avoided().slice(0, 2);
    return [`THE WINDOWS: much of your day is spent looking out of the windows at far-off places.${fav.length ? ` You like ${fav.join(', ')}.` : ''}${av.length ? ` You avoid ${av.join(', ')}.` : ''}`];
  }
}
