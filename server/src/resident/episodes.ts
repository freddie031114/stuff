import { beatClause } from './text.js';
import { cutWords } from './text.js';
import type { Resident } from './resident.js';
import type { Moment } from './moments.js';
import { phrases } from './story.js';
import { Rng, hashString } from '../util/rng.js';

/**
 * The daily episode: when a game day ends, a short card is written from what really happened in it: a title, three to five beats, a funny
 * line (running jokes count real things, so they can call back to earlier days), a cliffhanger and a hook for tomorrow. It is pure code, so
 * it costs no model calls, and it feeds the share card for that day. Visitors' words never appear; only the day's own public highlights.
 */
export interface Episode { day: number; n: number; title: string; beats: string[]; joke: string; cliff: string; hook: string }
interface EpState { list: Episode[]; last: number; jokes: { rain: number; fox: number; fights: number; lantern: number; rungs: number }; wx: { day: number; wet: number; fine: number } }
const NONE = (): EpState => ({ list: [], last: -1, jokes: { rain: 0, fox: 0, fights: 0, lantern: 0, rungs: 0 }, wx: { day: -1, wet: 0, fine: 0 } });
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const nth = (n: number) => (n === 1 ? 'once' : n === 2 ? 'twice' : `${n} times`);

export class Episodes {
  constructor(private r: Resident) { r.engine.state.flags.episodes ??= NONE(); for (const [k, v] of Object.entries(NONE())) (this.s as any)[k] ??= v; if (this.s.last < 0) this.s.last = r.engine.time.day; }
  get s(): EpState { return this.r.engine.state.flags.episodes as EpState; }
  get(day: number): Episode | null { return this.s.list.find((x) => x.day === day) ?? null; }

  tick() {
    const e = this.r.engine, s = this.s, day = e.time.day, w = e.state.weather.kind;
    if (s.wx.day !== day) s.wx = { day, wet: 0, fine: 0 };
    if (w === 'rain' || w === 'storm') s.wx.wet++; else if (w === 'clear') s.wx.fine++;
    while (s.last < day) { const d = s.last; s.last++; try { this.compose(d); } catch { /* an episode is never worth a crash */ } }
  }

  private moments(day: number): Moment[] {
    const rows = this.r.mem.db.prepare('SELECT * FROM moments WHERE day = ? AND intensity >= 4 ORDER BY id').all(day) as any[];
    return rows.map((x) => ({ ...x, trail: [] }) as Moment);
  }

  compose(day: number): Episode | null {
    const r = this.r, s = this.s, e = r.engine, name = r.me.name ?? 'The Resident';
    if (s.list.some((x) => x.day === day)) return null;
    const rng = new Rng(hashString(`episode:${e.state.seed}:${day}`));
    const ms = this.moments(day);
    // a goal chosen and a goal reached are not both beats of the same story: keep at most one goal beat
    const nonGoal = ms.filter((m) => m.kind !== 'goal'), oneGoal = ms.filter((m) => m.kind === 'goal').sort((a, b) => b.intensity - a.intensity).slice(0, 1);
    const top = [...nonGoal, ...oneGoal].sort((a, b) => b.intensity - a.intensity || a.id - b.id).slice(0, 5).sort((a, b) => a.id - b.id);
    // the title comes from the most vivid beat (an adventure, a neighbor scene, a creature, a postcard, an invention used), never from "goal"
    const VIVID: Record<string, number> = { adventure: 9, venture: 8, neighbor: 8, creature: 7, invention: 7, learned: 6, wonder: 6, mystery: 6, sky: 5, dare: 7, poll: 3, goal: 0 };
    const lead = [...ms].filter((m) => m.kind !== 'goal' && !/^(a new goal|goal reached)$/i.test(m.title)).sort((a, b) => (VIVID[b.kind] ?? 4) * 2 + b.intensity - ((VIVID[a.kind] ?? 4) * 2 + a.intensity) || b.id - a.id)[0] ?? [...ms].sort((a, b) => b.intensity - a.intensity || b.id - a.id)[0];
    // running counts of real things, used for callbacks
    const j = s.jokes, wetDay = s.wx.day === day && s.wx.wet >= 3;
    if (wetDay) j.rain++;
    const foxToday = r.creatures.s.log.some((o) => o.day === day && o.kind === 'fox'); if (foxToday) j.fox++;
    const fights = r.neighbors.s.log.filter((c) => c.day === day && c.tag === 'rivalry').length; j.fights += fights;
    const wonders = ms.filter((m) => m.kind === 'wonder').length; j.rungs += wonders;
    // title
    const clean = (t: string) => cutWords(cap(t.replace(/[.!]+$/, '').replace(/^Wonder \d+ of \d+: /, 'A wonder: ')), 70);
    const title = `Day ${day + 1}: ${lead && !/^goal reached$/i.test(lead.title.trim()) ? clean(lead.title) : ['A quiet one', 'Not much, carefully', 'The day the fire did all the talking'][day % 3]}`;
    // beats
    const beats: string[] = [];
    for (const m of top) { const p = ['adventure', 'dare', 'learned'].includes(m.kind) || !phrases([m])[0] ? beatClause(m.kind, m.title, m.text) : phrases([m])[0]; if (p) beats.push(`${name} ${p}.`); }
    const season = e.time.season, wx = s.wx.day === day ? (s.wx.wet >= 3 ? 'wet' : s.wx.fine >= 6 ? 'bright' : 'grey') : 'grey';
    if (beats.length < 3) beats.push(`It was a ${wx} ${season} day, and ${name} kept busy in small ways.`);
    if (beats.length < 3) beats.push(`${name} ${rng.pick(['looked after the fire', 'counted things', 'walked the long way round', 'talked to the wind a little'])}.`);
    const outBeats = [...new Set(beats)].slice(0, 5);
    // a funny line, from something that really happened, calling back to earlier days
    const jokes: string[] = [];
    if (wetDay) jokes.push(`Rain against ${name}: ${j.rain}. ${name}: still ${j.rain > 3 ? 'optimistic' : 'dry-ish'}.`);
    if (foxToday) jokes.push(j.fox > 1 ? `The fox has now watched ${name} eat ${nth(j.fox)}. It has still not asked for a bite.` : `A fox watched ${name} eat and declined to comment.`);
    if (fights) jokes.push(j.fights > 2 ? `Odo and Mira: ${j.fights} arguments about the well. The well has not voted.` : 'Odo and Mira disagreed about the well. The well abstained.');
    if (wonders) jokes.push(`${name} went up another rung of the wonders ladder and pretended it was always the plan.`);
    const adv = r.adventures.s.log.filter((a) => a.day === day)[0];
    if (adv) jokes.push(adv.outcome !== 'triumph' && adv.outcome !== 'strange' ? `It did not go to plan, but it went. That is most of adventuring.` : `Adventure rating: would be reckless again.`);
    if (r.neighbors.here().some((n) => n.id === 'pim') && !r.neighbors.s.lanternBack) jokes.push('Pim still has the lantern. The lantern has, reportedly, seen a lot of stars.');
    if (!jokes.length) jokes.push(rng.pick([`${name} told the fire a story. The fire kept its opinion to itself.`, `Today's official finding: puddles are just small lakes with fewer ambitions.`, `${name} made a decision and then un-made it. Progress.`]));
    const joke = jokes[Math.floor(rng.next() * jokes.length)];
    // a cliffhanger from something still open, a hook for tomorrow
    const cliffs: string[] = [];
    if (r.wonders.openMysteryTitles().length) cliffs.push(`Out past the ridge, the mystery of ${r.wonders.openMysteryTitles()[0]} was still waiting, patient as a stone.`);
    if (r.neighbors.here().some((n) => n.id === 'pim') && !r.neighbors.s.lanternBack) cliffs.push('And somewhere past the reeds, a lantern was still not being returned.');
    if (r.neighbors.s.n.some((n) => Object.values(n.rel).some((x) => x.tag === 'crush'))) cliffs.push('Someone walked past a camp twice that evening, entirely by accident.');
    if (r.adventures.s.dares.some((d) => d.status === 'queued')) cliffs.push('A dare was still waiting by the fire, and the fire was not going to answer it.');
    if (r.adventures.s.pending) cliffs.push(`And then, as the light went: ${r.adventures.s.pending.title.toLowerCase()}.`);
    cliffs.push('Night came down, and the fire kept its secrets.', 'Something moved at the edge of the dark. Probably nothing.', 'The stars came out in no particular hurry.');
    const prev = s.list[s.list.length - 1]?.cliff;
    const cliff = rng.pick(cliffs.filter((c) => c !== prev).length ? cliffs.filter((c) => c !== prev) : cliffs);
    const hooks: string[] = [];
    const ch = r.neighbors.changesOn(day + 1); if (ch.arriving.length) hooks.push(`Tomorrow: ${ch.arriving.join(' and ')} ${ch.arriving.length > 1 ? 'are' : 'is'} due back.`); if (ch.leaving.length) hooks.push(`Tomorrow: ${ch.leaving.join(' and ')} will be packing up.`);
    const dare = r.adventures.s.dares.find((d) => d.status === 'queued'); if (dare) hooks.push(`${dare.from}'s dare is still waiting for an answer.`);
    if ((day + 2) % 7 === 0) hooks.push('Tomorrow: a new season begins.');
    const nx = r.ladder.upcoming(1)[0]; if (nx) hooks.push(`Next on the path of wonders: ${nx.title.toLowerCase()}.`);
    const hook = hooks.length ? hooks[Math.floor(rng.next() * hooks.length)] : 'Tomorrow is a blank page.';
    const ep: Episode = { day, n: s.list.length + 1, title, beats: outBeats, joke, cliff, hook };
    s.list.push(ep); if (s.list.length > 90) s.list.shift();
    r.emit('episode', { day, title });
    return ep;
  }
  latest(): Episode | null { return this.s.list[this.s.list.length - 1] ?? null; }
  publicView(limit = 10) { return { latest: this.latest(), list: this.s.list.slice(-limit).reverse() }; }
}
