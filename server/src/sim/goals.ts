import type { World } from './world.js';
import type { CharacterState } from './state.js';
import { z } from 'zod';
import { decisionSystem, goalPrompt } from '../agent/prompts.js';

/** A tracked goal. Profiles start with plain strings; this adds progress that the town's events advance. */
export interface Goal {
  id: string;
  text: string;
  term: 'short' | 'long';
  rule: string;
  target: number;
  count: number;
  status: 'active' | 'achieved';
  startedDay: number;
  achievedDay?: number;
}

export type GoalEvent = { type: string; who?: string; [k: string]: any };

interface Rule {
  id: string;
  match: RegExp;
  owner?: string;
  target: number;
  /** progress delta for an event (may be 0) */
  on?: (w: World, ev: GoalEvent, g: Goal, c: CharacterState) => number;
  /** progress delta at midnight */
  daily?: (w: World, g: Goal, c: CharacterState) => number;
}

const PLACE_WORDS: Array<[RegExp, string]> = [
  [/cafe|coffee|menu|recipe|scone|soup/i, 'cafe'],
  [/book|novel|read|poem|librar|catalogue|story|stories/i, 'library'],
  [/fish|pond|sea\b|duck/i, 'pond'],
  [/garden|pumpkin|plant|flower|sunflower|tree/i, 'park'],
  [/sell|shop|market|apple|stall|sign/i, 'market'],
  [/invent|build|workshop|contraption|kettle|lamp|anvil/i, 'workshop'],
];

const RULES: Rule[] = [
  { id: 'proper_lunch', match: /proper lunch/i, owner: 'mira', target: 2, on: (w, e) => (e.type === 'ate' && e.who === 'odd' && e.place === 'cafe' && w.time.hour >= 11 && w.time.hour < 15 ? 1 : 0) },
  { id: 'open_mic_best', match: /open-mic/i, owner: 'mira', target: 1, on: (_w, e) => (e.type === 'attendance' && e.event === 'open_mic' && e.record ? 1 : 0) },
  { id: 'spoon', match: /soup spoon/i, owner: 'odd', target: 1, on: (_w, e) => (e.type === 'created' && e.who === 'odd' && e.sub === 'invention' ? 1 : 0) },
  { id: 'inventions', match: /invention that actually works/i, owner: 'odd', target: 3, on: (_w, e) => (e.type === 'created' && e.who === 'odd' && e.sub === 'invention' ? 1 : 0) },
  { id: 'eat_today', match: /remember to eat/i, owner: 'odd', target: 5, on: (_w, e) => (e.type === 'ate' && e.who === 'odd' ? 1 : 0) },
  {
    id: 'poems',
    match: /poems? in returned books|who keeps leaving poems/i,
    owner: 'juniper',
    target: 1,
    daily: (w) => (w.state.knowledge['juniper'] && Object.values(w.state.knowledge['juniper']).some((k) => w.state.facts[k.factId]?.kind === 'secret' && w.state.facts[k.factId]?.subject === 'odd') ? 1 : 0),
  },
  { id: 'lost_found', match: /lost-and-found/i, owner: 'juniper', target: 40, on: (_w, e) => (e.type === 'worked' && e.who === 'juniper' && e.place === 'library' ? 1 : 0) },
  { id: 'books', match: /novel|finished/i, owner: 'juniper', target: 5, on: (_w, e) => (e.type === 'created' && e.who === 'juniper' && e.sub === 'book' ? 1 : 0) },
  { id: 'apples', match: /every last/i, owner: 'fenn', target: 12, on: (_w, e) => (e.type === 'sold' && e.who === 'fenn' ? 1 : 0) },
  { id: 'scales', match: /checking the scales/i, owner: 'fenn', target: 3, daily: (w) => (w.state.tick - ((w.state.flags.lastCaught as any)?.tick ?? -99999) > 288 * 3 ? 1 : 0) },
  { id: 'trust', match: /someone people trust/i, owner: 'fenn', target: 8, daily: (w) => (avgTrustIn(w, 'fenn') >= 42 ? 1 : 0) },
  { id: 'pumpkin', match: /pumpkin/i, owner: 'pip', target: 1, on: (_w, e) => (e.type === 'created' && e.who === 'pip' && e.sub === 'pumpkin' ? 1 : 0) },
  { id: 'whispers', match: /whispering/i, owner: 'pip', target: 4, daily: (w) => Math.max(0, Math.min(1, Object.keys(w.state.knowledge['pip'] ?? {}).length >= 6 ? 4 : 0)) },
  { id: 'fish', match: /catch a fish/i, owner: 'bea', target: 1, on: (w, e) => (e.type === 'caught_fish' && e.who === 'bea' ? 1 : 0) },
  { id: 'audience', match: /audience|kraken/i, owner: 'bea', target: 1, on: (_w, e) => (e.type === 'performed' && e.who === 'bea' ? 1 : 0) },
  { id: 'sign', match: /real shop|sign/i, target: 1, on: (_w, e) => (e.type === 'project_done' && e.project === 'sign' ? 1 : 0) },
  { id: 'contest', match: /contest|prize|win /i, target: 1, on: (_w, e, _g, c) => (e.type === 'contest_won' && e.who === c.id ? 1 : 0) },
];

function avgTrustIn(w: World, id: string): number {
  const xs = w.chars.filter((o) => o.id !== id).map((o) => w.state.rels[`${o.id}>${id}`]?.trust ?? 20);
  return xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
}

function genericRule(text: string, term: 'short' | 'long'): { rule: string; target: number } {
  const place = PLACE_WORDS.find(([re]) => re.test(text))?.[1];
  return { rule: `generic:${place ?? 'any'}`, target: term === 'short' ? 420 : 5000 };
}

function ruleFor(c: CharacterState, text: string, term: 'short' | 'long'): { rule: string; target: number } {
  const r = RULES.find((x) => (!x.owner || x.owner === c.id) && x.match.test(text));
  if (r) return { rule: r.id, target: r.target };
  return genericRule(text, term);
}

export function goalsOf(w: World, c: CharacterState): Goal[] {
  const all = (w.state.flags.goals ??= {}) as Record<string, Goal[]>;
  if (!all[c.id]) {
    const mk = (text: string, term: 'short' | 'long', i: number): Goal => {
      const r = ruleFor(c, text, term);
      return { id: `${c.id}-g${i}`, text, term, rule: r.rule, target: r.target, count: 0, status: 'active', startedDay: w.time.day };
    };
    all[c.id] = [...c.profile.goals.short.map((t, i) => mk(t, 'short', i)), ...c.profile.goals.long.map((t, i) => mk(t, 'long', 10 + i))];
  }
  return all[c.id];
}

const ruleById = (id: string) => RULES.find((r) => r.id === id);

function advance(w: World, c: CharacterState, g: Goal, delta: number) {
  if (g.status !== 'active' || delta <= 0) return;
  g.count = Math.min(g.target, g.count + delta);
  if (g.count >= g.target) {
    g.status = 'achieved';
    g.achievedDay = w.time.day;
    celebrate(w, c, g);
  }
}

function celebrate(w: World, c: CharacterState, g: Goal) {
  const text = `${c.profile.name} achieved a goal: “${g.text}”.`;
  w.log('goal', text, { actors: [c.id], place: c.locationId ?? undefined, importance: 7 });
  w.addTimeline('goal', `${c.profile.name}'s goal achieved`, g.text, [c.id]);
  w.remember(c.id, `I did it: ${g.text.charAt(0).toLowerCase() + g.text.slice(1)}!`, { importance: 8.5, place: c.locationId ?? undefined });
  c.moodResidue = Math.min(1, c.moodResidue + 0.4);
  c.needs.purpose = Math.min(100, c.needs.purpose + 30);
  // friends hear about it
  for (const o of w.nearbyChars(c, 8)) w.remember(o.id, `${c.profile.name} achieved a goal: ${g.text}.`, { importance: 4, people: [c.id] });
  const q = (w.state.flags.goalQueue ??= []) as Array<{ charId: string; goalId: string }>;
  q.push({ charId: c.id, goalId: g.id });
}

/** Feed an event to every character's goals. */
export function recordGoalEvent(w: World, type: string, data: Record<string, any> = {}) {
  const ev: GoalEvent = { type, ...data };
  for (const c of w.chars) {
    // only characters involved in the event (or with generic place goals) are updated
    for (const g of goalsOf(w, c)) {
      if (g.status !== 'active') continue;
      if (g.rule.startsWith('generic:')) {
        const place = g.rule.slice(8);
        if ((type === 'worked' || type === 'used') && ev.who === c.id && place !== 'any' && ev.place === place) advance(w, c, g, type === 'used' ? 4 : 1);
        continue;
      }
      const r = ruleById(g.rule);
      const d = r?.on?.(w, ev, g, c) ?? 0;
      if (d) advance(w, c, g, d);
    }
  }
}

/** Midnight: slow drift + daily rules + (async) replacing achieved goals. */
export async function dailyGoals(w: World) {
  for (const c of w.chars) {
    for (const g of goalsOf(w, c)) {
      if (g.status !== 'active') continue;
      if (g.rule.startsWith('generic:')) {
        advance(w, c, g, g.term === 'short' ? 22 : 14);
        continue;
      }
      const d = ruleById(g.rule)?.daily?.(w, g, c) ?? 0;
      if (d) advance(w, c, g, d);
    }
  }
}

/** Replace achieved goals with fresh ones (LLM or mock). Runs every tick but is cheap when the queue is empty. */
export async function processGoalQueue(w: World) {
  const q = w.state.flags.goalQueue as Array<{ charId: string; goalId: string }> | undefined;
  if (!q?.length) return;
  const batch = q.splice(0, q.length);
  for (const { charId, goalId } of batch) {
    const c = w.char(charId);
    if (!c) continue;
    const goals = goalsOf(w, c);
    const old = goals.find((g) => g.id === goalId);
    if (!old) continue;
    let text: string | null = null;
    try {
      const ctx = {
        name: c.profile.name,
        id: c.id,
        traits: c.profile.traits,
        term: old.term,
        achieved: old.text,
        current: goals.filter((g) => g.status === 'active').map((g) => g.text),
        job: c.profile.job?.title ?? null,
        history: goals.filter((g) => g.status === 'achieved').map((g) => g.text),
        others: w.chars.filter((o) => o.id !== c.id).map((o) => o.profile.name),
      };
      const out = await w.llm.call({ kind: 'goal', system: decisionSystem(c.profile), prompt: goalPrompt(ctx), context: ctx, schema: GoalSchema, maxTokens: 120, charId: c.id }, w.rng);
      text = out.text;
    } catch (e) {
      console.error('[goals] new goal failed:', (e as Error).message);
    }
    if (!text) continue;
    const r = ruleFor(c, text, old.term);
    const ng: Goal = { id: `${c.id}-g${goals.length + 20}`, text, term: old.term, rule: r.rule, target: r.target, count: 0, status: 'active', startedDay: w.time.day };
    goals.push(ng);
    // keep the profile's visible goal lists in step (what prompts and the UI read)
    const list = c.profile.goals[old.term];
    const i = list.indexOf(old.text);
    if (i >= 0) list.splice(i, 1);
    list.push(text);
    w.log('goal', `${c.profile.name} has a new goal: “${text}”.`, { actors: [c.id], importance: 4.5 });
    w.remember(c.id, `New goal: ${text}.`, { importance: 5, type: 'reflection' });
  }
}

export const GoalSchema = z.object({ text: z.string().trim().min(4).max(120) });

export function goalProgress(w: World, c: CharacterState) {
  return goalsOf(w, c).map((g) => ({ text: g.text, term: g.term, progress: Math.round((g.count / g.target) * 100) / 100, status: g.status, achievedDay: g.achievedDay ?? null }));
}
