import type { Rng } from '../../util/rng.js';
import type { PlanOut, ReflectionOut, SummaryOut } from '../schemas.js';
import { tokenize } from '../../util/text.js';

// ---------------------------------------------------------------------------- reflection

export interface ReflectContext {
  id: string;
  name: string;
  memories: Array<{ id: number; text: string; importance: number; people: string[]; type: string }>;
  rels: Array<{ id: string; name: string; affinity: number; trust: number; familiarity: number }>;
  goals: string[];
  mood: string;
  needs: Record<string, number>;
  knows: Array<{ id: number; text: string; aboutName: string | null }>;
  likedPlaces: string[];
  traits: string[];
}

export function mockReflect(c: ReflectContext, rng: Rng): ReflectionOut {
  const insights: ReflectionOut['insights'] = [];
  // 1. who keeps turning up in my memories?
  const counts = new Map<string, number>();
  for (const m of c.memories) for (const p of m.people) counts.set(p, (counts.get(p) ?? 0) + 1);
  const top = [...counts.entries()].filter(([id]) => id !== c.id).sort((a, b) => b[1] - a[1])[0];
  if (top) {
    const rel = c.rels.find((r) => r.id === top[0]);
    const name = rel?.name ?? top[0];
    const src = c.memories.filter((m) => m.people.includes(top[0])).slice(0, 4).map((m) => m.id);
    const aff = rel?.affinity ?? 0;
    const text =
      aff >= 30
        ? rng.pick([
            `${name} has become a real friend. I should make more time for ${name}.`,
            `I'm happiest when ${name} is around. I should say so.`,
            `Spending time with ${name} makes the days feel lighter.`,
            `I'd trust ${name} with almost anything by now.`,
            `Whatever else changes in this town, I hope ${name} stays.`,
          ])
        : aff <= -15
          ? rng.pick([
              `I'm finding ${name} harder and harder to be around.`,
              `${name} keeps rubbing me up the wrong way. I should keep my distance.`,
              `I bristle whenever ${name} walks in. I'd like to know why.`,
              `${name} and I want different things from this town.`,
            ])
          : rng.pick([
              `I keep running into ${name}. I'm still working out what to make of them.`,
              `${name} is more interesting than I first thought.`,
              `I should get to know ${name} properly, not just in passing.`,
              `${name} is hard to read. I like that, mostly.`,
              `Something about ${name} keeps coming back to me.`,
            ]);
    insights.push({ text, importance: aff >= 30 || aff <= -15 ? 7 : 5.5, sources: src });
  }
  // 2. something about goals / feelings
  if (c.goals.length && (rng.chance(0.6) || !insights.length)) {
    const g = rng.pick(c.goals).replace(/\.$/, '');
    const lowNeed = Object.entries(c.needs).sort((a, b) => a[1] - b[1])[0];
    const text = rng.pick([
      `I keep saying I'll "${g.toLowerCase()}", but I haven't made real progress. Today might be the day.`,
      `Everything I do comes back to this: ${g.toLowerCase()}. It matters more than I let on.`,
      `If I'm honest, wanting to ${g.toLowerCase()} is what gets me out of bed.`,
      `I should stop talking about it and just ${g.toLowerCase()}.`,
      `Small steps count. Today I'll take one towards this: ${g.toLowerCase()}.`,
      lowNeed && lowNeed[1] < 40 ? `My ${lowNeed[0]} has been running low and it's affecting everything. I need to look after myself.` : `I feel steady lately. That's worth protecting.`,
    ]);
    insights.push({ text, importance: 6, sources: c.memories.slice(0, 3).map((m) => m.id) });
  }
  // 3. gossip / secrets
  if (c.knows.length && (rng.chance(0.55) || insights.length < 2)) {
    const k = rng.pick(c.knows);
    const about = k.aboutName ?? 'someone';
    const text = rng.pick([
      `If what I heard about ${about} is true, I should be careful around ${about}.`,
      `People in this town talk too much. What I heard about ${about} will not stay a secret for long.`,
      `I'm not sure I believe what they say about ${about}, but I can't stop thinking about it.`,
      `Maybe I should ask ${about} directly instead of wondering.`,
      `I wonder who told whom about ${about} first.`,
      `It isn't my business what ${about} gets up to. Still.`,
    ]);
    insights.push({ text, importance: 7, sources: [] });
  }
  if (!insights.length) insights.push({ text: 'I should pay more attention to what is going on around me.', importance: 4, sources: [] });
  return { insights: insights.slice(0, 3) };
}

// ---------------------------------------------------------------------------- planning

export interface PlanContext {
  id: string;
  name: string;
  hour: number;
  weekday: number;
  goals: string[];
  reflections: string[];
  job: { place: string; start: number; end: number; title: string } | null;
  homeId: string;
  likedPlaces: string[];
  places: Array<{ id: string; name: string; open: number | null; close: number | null; closedDays: number[]; kind: string }>;
  calendar: Array<{ hour: number; text: string; place: string }>;
  weather: string;
  recentBig: string | null;
  needs: Record<string, number>;
}

const GOAL_PLACE: Array<[RegExp, string, string]> = [
  [/\b(fish|pond|fishing)\b/i, 'pond', 'fish off the dock'],
  [/\b(pumpkin|garden|plant|grow|flower)\b/i, 'park', 'tend the garden'],
  [/\b(read|book|novel|catalogue|catalog|poem|library)\b/i, 'library', 'read and catalogue'],
  [/\b(invent|spoon|build|prize|contraption|tinker)\b/i, 'workshop', 'tinker on the invention'],
  [/\b(story|stories|audience|kraken|tale)\b/i, 'square', 'tell stories to anyone who will listen'],
  [/\b(shop|stall|sell|apple|scales|market)\b/i, 'market', 'work the market stall'],
  [/\b(cafe|open-mic|recipe|scone|lunch)\b/i, 'cafe', 'work on the cafe'],
];

export function mockPlan(c: PlanContext, rng: Rng): PlanOut {
  const steps: PlanOut['steps'] = [];
  const add = (hour: number, activity: string, place: string) => {
    if (hour < c.hour && hour < 5) return;
    steps.push({ hour: Math.max(0, Math.min(23, hour)), activity, place });
  };
  const isOpen = (id: string, hour: number) => {
    const p = c.places.find((x) => x.id === id);
    if (!p) return false;
    if (p.open === null) return true;
    if (p.closedDays.includes(c.weekday)) return false;
    return hour >= p.open && hour < (p.close ?? 24);
  };
  const wet = c.weather === 'rain' || c.weather === 'storm';
  const workToday = c.job && !c.places.find((p) => p.id === c.job!.place)?.closedDays.includes(c.weekday);

  // morning
  const startHour = Math.max(c.hour, 6);
  if (workToday && c.job) {
    add(Math.min(c.job.start - 1, 8), 'have breakfast and get ready', c.homeId);
    add(c.job.start, `work (${c.job.title})`, c.job.place);
    add(12, 'lunch break', isOpen('cafe', 12) && rng.chance(0.65) ? 'cafe' : c.homeId);
    add(13, `back to work (${c.job.title})`, c.job.place);
  } else {
    add(Math.max(startHour, 7), 'slow morning and breakfast', c.homeId);
    const g = c.goals.map((x) => GOAL_PLACE.find(([re]) => re.test(x))).find(Boolean);
    const place = g && isOpen(g[1], 10) ? g[1] : rng.pick(['park', 'pond', 'square']);
    add(9, g ? g[2] : 'take a walk and see who is about', wet && place !== 'library' ? 'library' : place);
    add(12, 'lunch', isOpen('cafe', 12) ? 'cafe' : c.homeId);
    const g2 = c.goals.map((x) => GOAL_PLACE.find(([re]) => re.test(x))).filter(Boolean)[1] ?? g;
    add(14, g2 ? g2[2] : 'sit somewhere nice and watch the world', g2 && isOpen(g2[1], 14) ? g2[1] : 'square');
  }
  // late afternoon / evening
  const liked = c.likedPlaces.filter((p) => isOpen(p, 17) && p !== c.homeId);
  const evening = liked.length && rng.chance(0.6) ? rng.pick(liked) : rng.pick(wet ? ['cafe', 'library'] : ['square', 'cafe', 'park', 'well', 'pond', 'orchard']);
  const g3 = c.goals.map((x) => GOAL_PLACE.find(([re]) => re.test(x))).find(Boolean);
  add(c.job && c.job.end > 16 ? c.job.end : 16, g3 && rng.chance(0.4) ? g3[2] : 'meet up and chat with whoever is around', g3 && rng.chance(0.4) && isOpen(g3[1], 17) ? g3[1] : evening);
  add(19, 'supper and a catch-up', isOpen('cafe', 19) && rng.chance(0.5) ? 'cafe' : evening === 'cafe' ? 'cafe' : c.homeId);
  add(21, 'wind down at home', c.homeId);

  // calendar events override the matching hour
  for (const ev of c.calendar) add(ev.hour, ev.text, ev.place);
  if (c.recentBig) add(Math.min(23, Math.max(c.hour + 1, startHour)), `deal with what happened: ${c.recentBig.slice(0, 80)}`, evening);

  // keep one step per hour, in order, and only from now on
  const byHour = new Map<number, PlanOut['steps'][number]>();
  for (const s of steps.sort((a, b) => a.hour - b.hour)) byHour.set(s.hour, s);
  let out = [...byHour.values()].sort((a, b) => a.hour - b.hour);
  if (out.length < 3) out = [...out, { hour: 21, activity: 'wind down at home', place: c.homeId }, { hour: 19, activity: 'relax', place: 'square' }, { hour: 12, activity: 'lunch', place: c.homeId }].sort((a, b) => a.hour - b.hour);
  const intention = c.reflections[0] ? `Keep in mind: ${c.reflections[0]}` : c.goals[0] ? `Make progress: ${c.goals[0]}` : 'Get through the day with a smile.';
  return { intention: intention.slice(0, 280), steps: out.slice(0, 16) };
}

// ---------------------------------------------------------------------------- summaries

export interface SummaryContext {
  name: string;
  weekLabel: string;
  lines: string[];
  names: Record<string, string>;
}

export function mockSummary(c: SummaryContext, _rng: Rng): SummaryOut {
  const counts = new Map<string, number>();
  for (const l of c.lines) for (const t of tokenize(l)) counts.set(t, (counts.get(t) ?? 0) + 1);
  const people = Object.values(c.names).filter((n) => c.lines.some((l) => l.includes(n)));
  const mention = people.map((n) => [n, c.lines.filter((l) => l.includes(n)).length] as const).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const words = [...counts.entries()]
    .filter(([w]) => w.length > 4 && !people.some((p) => p.toLowerCase() === w))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([w]) => w);
  const who = mention.length ? `I mostly crossed paths with ${mention.map((m) => m[0]).join(', ')}.` : 'I kept mostly to myself.';
  const what = words.length ? ` Recurring themes: ${words.join(', ')}.` : '';
  return { summary: `${c.weekLabel}: about ${c.lines.length} small moments blurred together. ${who}${what}`.slice(0, 480) };
}

