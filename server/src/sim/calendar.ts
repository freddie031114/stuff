import type { World } from './world.js';
import type { CharacterState } from './state.js';
import { adjustRel } from '../agent/relationships.js';
import { earn } from './economy.js';
import { recordGoalEvent } from './goals.js';
import { projectLines } from './projects.js';

export interface CalDef {
  id: string;
  title: string;
  placeId: string;
  /** 0 = Monday … 6 = Sunday */
  weekday: number;
  startHour: number;
  endHour: number;
  blurb: string;
  /** seasonal one-offs: happens on this day of the 28-day year instead of every week */
  dayOfYear?: number;
}

/** The town's weekly rhythm. */
export const CALENDAR: CalDef[] = [
  { id: 'open_mic', title: 'Friday open-mic night', placeId: 'cafe', weekday: 4, startHour: 19, endHour: 21, blurb: 'Anyone may take the little stage at the Cafe.' },
  { id: 'market_day', title: 'Market day', placeId: 'market', weekday: 5, startHour: 9, endHour: 14, blurb: 'Stalls out, prices shaved, everybody shopping.' },
  { id: 'festival', title: 'Sunday festival', placeId: 'square', weekday: 6, startHour: 15, endHour: 19, blurb: 'The weekly festival in the Town Square.' },
];

/** Once-a-year festivals, one per season (weekday follows from the day, since a year is exactly four weeks). */
export const SEASONAL: CalDef[] = [
  { id: 'blossom_picnic', title: 'Blossom picnic', placeId: 'park', dayOfYear: 3, weekday: 3, startHour: 12, endHour: 16, blurb: 'Blankets, boiled eggs and falling blossom in the Park.' },
  { id: 'midsummer_dip', title: 'Midsummer pond party', placeId: 'pond', dayOfYear: 10, weekday: 3, startHour: 15, endHour: 19, blurb: 'The longest light of the year: paddling, fishing and showing off at the Pond.' },
  { id: 'apple_day', title: 'Apple Day', placeId: 'orchard', dayOfYear: 17, weekday: 3, startHour: 11, endHour: 16, blurb: 'The whole town picks, presses and eats apples in the Orchard.' },
  { id: 'lantern_night', title: 'Midwinter lantern night', placeId: 'square', dayOfYear: 24, weekday: 3, startHour: 17, endHour: 21, blurb: 'Lanterns round the fountain on the longest, darkest night.' },
];
const ALL_EVENTS = [...CALENDAR, ...SEASONAL];

const HIGHLIGHTS = [
  { id: 'lanterns', name: 'lantern parade', skill: {} as Record<string, number>, prize: 0, line: 'Paper lanterns bobbed around the fountain' },
  { id: 'pumpkins', name: 'giant pumpkin contest', skill: { pip: 3 } as Record<string, number>, prize: 20, line: 'Pumpkins were weighed, thumped and admired' },
  { id: 'bakeoff', name: 'bake-off', skill: { mira: 3, bea: 1 } as Record<string, number>, prize: 18, line: 'Trays of baking were sniffed and judged' },
  { id: 'stories', name: 'storytelling circle', skill: { bea: 3, juniper: 2 } as Record<string, number>, prize: 15, line: 'Stories went round the circle until the lamps came on' },
  { id: 'contraptions', name: "tinkerers' showcase", skill: { odd: 3 } as Record<string, number>, prize: 20, line: 'Contraptions whirred, spluttered and occasionally worked' },
];

const day = (w: World) => w.time.day;
const hourF = (w: World) => w.time.hour + w.time.minute / 60;

/** Does this event fall on today? */
function isToday(w: World, d: CalDef) {
  return d.dayOfYear != null ? w.time.dayOfYear === d.dayOfYear : w.time.weekday === d.weekday;
}

function entry(w: World, d: CalDef) {
  const active = isToday(w, d) && hourF(w) >= d.startHour && hourF(w) < d.endHour;
  return { id: d.id, title: d.title, placeId: d.placeId, startHour: d.startHour, endHour: d.endHour, weekday: d.weekday, active };
}

export function calendarEntries(w: World) {
  // the weekly rhythm, plus any seasonal festival coming up within the next week
  const soon = SEASONAL.filter((d) => ((d.dayOfYear! - w.time.dayOfYear + 28) % 28) < 7);
  return [...CALENDAR, ...soon].map((d) => entry(w, d));
}

/** Calendar lines for the decision prompt. Format: "text @placeId" (+ "(now on)" while it is happening). */
export function calendarNow(w: World, c?: CharacterState): string[] {
  const out: string[] = c ? projectLines(w, c) : [];
  for (const d of ALL_EVENTS) {
    if (!isToday(w, d)) continue;
    const h = hourF(w);
    if (h >= d.startHour && h < d.endHour) out.push(`${d.title} (now on) @${d.placeId}`);
    else if (h >= d.startHour - 1 && h < d.startHour) out.push(`${d.title} starts at ${d.startHour}:00 @${d.placeId}`);
  }
  return out;
}

export function calendarForDay(w: World): Array<{ hour: number; text: string; place: string }> {
  return ALL_EVENTS.filter((d) => isToday(w, d)).map((d) => ({ hour: d.startHour, text: d.title, place: d.placeId }));
}

interface Running {
  id: string;
  started: number;
  attendees: string[];
  acts: number;
  performers: string[];
}

function running(w: World): Record<string, Running> {
  return (w.state.flags.calendarRun ??= {}) as Record<string, Running>;
}

const attendeesAt = (w: World, placeId: string) => w.chars.filter((c) => c.locationId === placeId && c.status !== 'sleeping');

export function tickCalendar(w: World) {
  const run = running(w);
  for (const d of ALL_EVENTS) {
    const on = isToday(w, d);
    const h = hourF(w);
    const r = run[d.id];
    if (on && h >= d.startHour && h < d.endHour) {
      if (!r) begin(w, d);
      else during(w, d, r);
    } else if (r) {
      finish(w, d, r);
      delete run[d.id];
    }
  }
}

function forceOpen(w: World, placeId: string, untilHour: number) {
  const fo = (w.state.flags.forceOpen ??= {}) as Record<string, number>;
  const ticks = Math.ceil(((untilHour - hourF(w)) * 60) / w.cfg.tickGameMinutes);
  fo[placeId] = w.state.tick + Math.max(1, ticks);
}

function begin(w: World, d: CalDef) {
  const r: Running = { id: d.id, started: w.state.tick, attendees: [], acts: 0, performers: [] };
  running(w)[d.id] = r;
  if (d.id === 'open_mic') forceOpen(w, 'cafe', d.endHour + 0.5);
  if (d.id === 'market_day') w.state.flags.marketDayUntil = w.state.tick + Math.ceil(((d.endHour - hourF(w)) * 60) / w.cfg.tickGameMinutes);
  const n = Math.floor(day(w) / 7);
  const hl = HIGHLIGHTS[(n + 1) % HIGHLIGHTS.length];
  if (d.id === 'festival') w.state.flags.festivalHighlight = hl.id;
  const extra = d.id === 'festival' ? ` Today's highlight: the ${hl.name}.` : '';
  w.log('calendar', `${d.title} has begun at the ${w.locName(d.placeId)}.${extra}`, { place: d.placeId, importance: 4.5 });
  w.addTimeline('calendar', d.title, `${d.blurb}${extra}`, []);
}

function during(w: World, d: CalDef, r: Running) {
  const here = attendeesAt(w, d.placeId);
  for (const c of here) {
    if (!r.attendees.includes(c.id)) {
      r.attendees.push(c.id);
      w.remember(c.id, `I joined the ${d.title} at the ${w.locName(d.placeId)}.`, { importance: 3.5, place: d.placeId });
    }
    c.needs.fun = Math.min(100, c.needs.fun + 1.6);
    c.needs.social = Math.min(100, c.needs.social + 1.6);
  }
  // everyone present gets to know each other a little better
  if (here.length >= 2 && (w.state.tick - r.started) % 3 === 0) {
    for (const a of here) for (const b of here) if (a.id < b.id) {
      adjustRel(w.state.rels, a.id, b.id, { affinity: 0.6, familiarity: 1 }, w.state.tick);
      adjustRel(w.state.rels, b.id, a.id, { affinity: 0.6, familiarity: 1 }, w.state.tick);
    }
  }
  if (d.dayOfYear != null) {
    // the big yearly occasions go further than the weekly ones: everyone present is fed and cheered
    for (const c of here) {
      c.needs.fun = Math.min(100, c.needs.fun + 0.8);
      if (d.id === 'apple_day' || d.id === 'blossom_picnic') c.needs.hunger = Math.min(100, c.needs.hunger + 2);
      c.moodResidue = Math.min(1, c.moodResidue + 0.015);
    }
  }
  if (d.id === 'open_mic') openMicAct(w, d, r, here);
  if (d.id === 'market_day') {
    // market day pulls shoppers to the stalls: they are hungry-ish and flush
    for (const c of here) if (c.coins >= 5) c.needs.fun = Math.min(100, c.needs.fun + 0.4);
  }
}

const ACTS: Record<string, string[]> = {
  bea: ['tells the one about the kraken that fell in love with a lighthouse', 'performs a sea shanty entirely from memory, and some of it was even in tune', 'recites the long, doomed tale of the sailor who never looked back'],
  odd: ['demonstrates a contraption that makes toast, slightly to the left of where the toast is', 'reads out his "Ideas (Mostly Bad)" notebook to growing applause', 'plays a tune on a kettle with a clockwork bow'],
  juniper: ['reads a dry little poem about overdue books', 'reads three lines of an unfinished novel and refuses to say more', 'reads out the funniest overdue notices of the year'],
  fenn: ['does a stage patter that sells everyone a ticket to their own seat', 'juggles three apples and sells them mid-air', 'tells a tale of his travels that grows by a country each telling'],
  pip: ['sings a cheerful song about vegetables and keeps forgetting the second verse', 'tells everyone what they have been whispering about (nobody minds)', 'performs a very serious dance about rain'],
  mira: ['sings the old song her grandmother used to hum over the stove', 'tells a gentle story about the first cup of coffee ever poured here'],
};
const GENERIC_ACTS = ['takes the stage and tells a story about home', 'plays a tune on a borrowed instrument', 'recites a poem they wrote on the way here'];

function openMicAct(w: World, d: CalDef, r: Running, here: CharacterState[]) {
  const sinceStart = w.state.tick - r.started;
  if (here.length < 2 || sinceStart < 2 || sinceStart % 4 !== 2) return;
  const cands = here.filter((c) => !r.performers.includes(c.id));
  if (!cands.length) return;
  const weights = cands.map((c) => 1 + (c.profile.traits.some((t) => ['theatrical', 'chatty', 'boastful', 'enthusiastic', 'energetic', 'charming'].includes(t)) ? 2 : 0) + (c.profile.traits.includes('guarded') ? -0.6 : 0));
  const star = w.rng.weighted(cands, weights.map((x) => Math.max(0.2, x)));
  r.performers.push(star.id);
  r.acts++;
  const act = w.rng.pick(ACTS[star.id] ?? GENERIC_ACTS);
  w.log('calendar', `${star.profile.name} ${act}.`, { actors: [star.id], place: d.placeId, importance: 4 });
  star.needs.purpose = Math.min(100, star.needs.purpose + 8);
  star.moodResidue = Math.min(1, star.moodResidue + 0.12);
  w.remember(star.id, `I took the open-mic stage and ${act}.`, { importance: 5, place: d.placeId });
  for (const o of here) {
    if (o.id === star.id) continue;
    w.remember(o.id, `At open-mic, ${star.profile.name} ${act}.`, { importance: 3.5, people: [star.id], place: d.placeId });
    adjustRel(w.state.rels, o.id, star.id, { affinity: 1.2, familiarity: 1 }, w.state.tick);
  }
  recordGoalEvent(w, 'performed', { who: star.id });
}

function finish(w: World, d: CalDef, r: Running) {
  const place = w.locName(d.placeId);
  const n = r.attendees.length;
  const prevBest = (w.state.flags.attendanceBest ??= {}) as Record<string, number>;
  const best = prevBest[d.id] ?? 0;
  const record = n > best && n >= 3;
  if (record) prevBest[d.id] = n;
  const names = r.attendees.map((id) => w.name(id));
  let text = `The ${d.title} wound down at the ${place}: ${n} villager${n === 1 ? '' : 's'} came${n ? ` (${names.slice(0, 4).join(', ')}${n > 4 ? ' and others' : ''})` : ''}.`;
  if (record) text += ' That is the best turnout yet!';
  w.log('calendar', text, { actors: r.attendees, place: d.placeId, importance: 5 });
  recordGoalEvent(w, 'attendance', { event: d.id, n, record });
  if (d.id === 'open_mic' && r.acts) w.addTimeline('calendar', 'Open-mic night', `${r.acts} act${r.acts > 1 ? 's' : ''}, ${n} in the audience${record ? ': a record' : ''}.`, r.performers);

  if (d.id === 'festival') festivalPrize(w, d, r);
  if (d.id === 'market_day') {
    const takings = w.chars.find((c) => c.profile.job?.location === 'market');
    if (takings) w.log('economy', `Market day closed: ${takings.profile.name} counted ${takings.coins} coins in the tin.`, { actors: [takings.id], place: 'market', importance: 3.5 });
    w.state.flags.marketDayUntil = 0;
  }
  if (d.dayOfYear != null) w.addTimeline('calendar', d.title, `${d.blurb} ${n} villager${n === 1 ? '' : 's'} joined in${record ? ': a record' : ''}.`, r.attendees);
  for (const id of r.attendees) w.remember(id, `The ${d.title} was lovely. ${n} of us were there.`, { importance: 4, place: d.placeId });
}

function festivalPrize(w: World, d: CalDef, r: Running) {
  const hl = HIGHLIGHTS.find((h) => h.id === w.state.flags.festivalHighlight) ?? HIGHLIGHTS[0];
  const here = r.attendees.map((id) => w.char(id)!).filter(Boolean);
  if (!hl.prize || !here.length) {
    w.log('calendar', `${hl.line}; the ${hl.name} went down a treat.`, { actors: r.attendees, place: d.placeId, importance: 4 });
    return;
  }
  const weights = here.map((c) => 0.6 + (hl.skill[c.id] ?? 0) + w.rng.next());
  const winner = w.rng.weighted(here, weights);
  earn(w, winner, hl.prize, 'prize');
  const text = `${hl.line}. ${winner.profile.name} won the ${hl.name} and ${hl.prize} coins!`;
  w.log('calendar', text, { actors: [winner.id], place: d.placeId, importance: 6 });
  w.addTimeline('calendar', `Festival: ${hl.name}`, text, [winner.id]);
  winner.moodResidue = Math.min(1, winner.moodResidue + 0.3);
  w.remember(winner.id, `I won the ${hl.name} at the festival!`, { importance: 7, place: d.placeId });
  for (const o of here) if (o.id !== winner.id) w.remember(o.id, `${winner.profile.name} won the ${hl.name} at the festival.`, { importance: 4, people: [winner.id], place: d.placeId });
  recordGoalEvent(w, 'contest_won', { who: winner.id, contest: hl.id });
}
