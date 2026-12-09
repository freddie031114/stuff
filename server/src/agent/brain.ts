import type { World } from '../sim/world.js';
import type { CharacterState } from '../sim/state.js';
import { PlanSchema, ReflectionSchema, SummarySchema } from '../llm/schemas.js';
import { decisionSystem, planPrompt, reflectionPrompt, summaryPrompt } from './prompts.js';
import { mockPlan, mockReflect, mockSummary, type PlanContext, type ReflectContext, type SummaryContext } from '../llm/mock/stories.js';
import { calendarForDay } from '../sim/calendar.js';
import { top } from './preferences.js';
import { getRel } from './relationships.js';
import { knownRoots } from './gossip.js';
import { currentPlanStep } from './planning.js';
import type { PlanStep } from './types.js';

export const REFLECT_THRESHOLD = 60;
export const REFLECT_MIN_GAP_TICKS = 24;

export async function runBrainHooks(w: World, phase: 'pre' | 'post' = 'pre'): Promise<void> {
  if (phase === 'pre') {
    const planners = w.chars.filter((c) => needsPlan(w, c));
    await Promise.all(planners.map((c) => generatePlan(w, c)));
  } else {
    const thinkers = w.chars.filter((c) => c.importanceAccum >= REFLECT_THRESHOLD && w.state.tick - c.lastReflectTick >= REFLECT_MIN_GAP_TICKS && c.status !== 'sleeping');
    await Promise.all(thinkers.map((c) => reflect(w, c)));
  }
}

// ---------------------------------------------------------------------------- planning

function needsPlan(w: World, c: CharacterState): boolean {
  if (c.status === 'sleeping' || c.status === 'talking') return false;
  if (c.planDirty && c.planDay === w.time.day && w.time.hour < 22) return true;
  return c.planDay !== w.time.day && w.time.hour >= 5 && w.time.hour < 22;
}

export function sanitizePlan(w: World, c: CharacterState, steps: Array<{ hour: number; activity: string; place: string }>): PlanStep[] {
  const out = new Map<number, PlanStep>();
  for (const s of steps) {
    let place = s.place.trim().toLowerCase().replace(/[^a-z0-9_]+/g, '_');
    if (place === 'home') place = c.profile.home;
    const loc = w.map.locById.get(place);
    if (!loc) continue;
    if (loc.kind === 'house' && loc.id !== c.profile.home) continue;
    out.set(s.hour, { hour: s.hour, activity: s.activity, place: loc.id });
  }
  return [...out.values()].sort((a, b) => a.hour - b.hour);
}

export async function generatePlan(w: World, c: CharacterState): Promise<void> {
  const replan = c.planDirty && c.planDay === w.time.day;
  const reflections = w.memories.recent(c.id, 4, ['reflection']).map((m) => m.text);
  const recentBig = replan ? (w.memories.recent(c.id, 10).filter((m) => m.importance >= 8 && w.state.tick - m.tick < 12)[0]?.text ?? null) : null;
  const job = c.profile.job;
  const ctx: PlanContext = {
    id: c.id,
    name: c.profile.name,
    hour: w.time.hour,
    weekday: w.time.weekday,
    goals: [...c.profile.goals.short, ...c.profile.goals.long],
    reflections,
    job: job ? { place: job.location, start: job.start, end: job.end, title: job.title } : null,
    homeId: c.profile.home,
    likedPlaces: top(c.prefs.places, 3),
    places: w.map.locations
      .filter((l) => l.kind !== 'house')
      .map((l) => ({ id: l.id, name: l.name, open: l.hours?.open ?? null, close: l.hours?.close ?? null, closedDays: l.hours?.closedDays ?? [], kind: l.kind })),
    calendar: calendarForDay(w),
    weather: w.state.weather.kind,
    recentBig,
    needs: { ...c.needs },
  };
  let steps: PlanStep[];
  let intention = '';
  try {
    const out = await w.llm.call({ kind: 'plan', system: decisionSystem(c.profile), prompt: planPrompt(ctx), context: ctx, schema: PlanSchema, maxTokens: 600, charId: c.id }, w.rng);
    steps = sanitizePlan(w, c, out.steps);
    intention = out.intention;
    if (steps.length < 2) throw new Error('plan had too few valid steps');
  } catch (e) {
    w.state.stats.fallbacks++;
    if (process.env.TOWN_DEBUG) console.error('plan fallback', c.id, String(e));
    const out = mockPlan(ctx, w.rng);
    steps = sanitizePlan(w, c, out.steps);
    intention = out.intention;
  }
  // a replan keeps only the future
  c.plan = replan ? steps.filter((s) => s.hour >= w.time.hour) : steps;
  c.planDay = w.time.day;
  c.planDirty = false;
  const summary = c.plan.map((s) => `${String(s.hour).padStart(2, '0')}:00 ${s.activity} (${w.locName(s.place)})`).join('; ');
  w.remember(c.id, `${replan ? 'I changed my plans' : 'My plan for today'}: ${summary}`, { type: 'plan', importance: 3 });
  w.log('plan', `${c.profile.name} ${replan ? 'changes their plans' : 'plans the day'}: ${intention || summary}`, { actors: [c.id], importance: 1.5 });
}

/** Flag a character to re-plan because something important happened. */
export function interruptPlan(c: CharacterState) {
  c.planDirty = true;
}

// ---------------------------------------------------------------------------- reflection

export async function reflect(w: World, c: CharacterState): Promise<void> {
  const pool = w.memories.all(c.id).filter((m) => m.type !== 'plan' && m.type !== 'summary' && w.state.tick - m.tick < 400);
  const recent = pool.slice(-24);
  const important = [...pool].sort((a, b) => b.importance - a.importance).slice(0, 8);
  const mems = [...new Map([...important, ...recent].map((m) => [m.id, m])).values()].sort((a, b) => a.id - b.id).slice(-30);
  const rels = w.chars
    .filter((o) => o.id !== c.id)
    .map((o) => {
      const r = getRel(w.state.rels, c.id, o.id);
      return { id: o.id, name: o.profile.name, affinity: r?.affinity ?? 0, trust: r?.trust ?? 0, familiarity: r?.familiarity ?? 0 };
    });
  const roots = knownRoots(w, c.id);
  const knows = [...roots]
    .map((id) => w.state.facts[id])
    .filter((f) => f && !(f.kind === 'secret' && f.subject === c.id))
    .map((f) => ({ id: f.id, text: f.text, aboutName: f.subject ? w.name(f.subject) : null }))
    .slice(-6);
  const ctx: ReflectContext = {
    id: c.id,
    name: c.profile.name,
    memories: mems.map((m) => ({ id: m.id, text: m.text, importance: m.importance, people: m.people, type: m.type })),
    rels,
    goals: [...c.profile.goals.short, ...c.profile.goals.long],
    mood: c.mood.word,
    needs: { ...c.needs },
    knows,
    likedPlaces: top(c.prefs.places, 3),
    traits: c.profile.traits,
  };
  let insights;
  try {
    const out = await w.llm.call(
      { kind: 'reflect', system: decisionSystem(c.profile), prompt: reflectionPrompt({ name: c.profile.name, memories: ctx.memories, goals: ctx.goals }), context: ctx, schema: ReflectionSchema, smart: true, maxTokens: 500, charId: c.id },
      w.rng,
    );
    insights = out.insights;
  } catch {
    w.state.stats.fallbacks++;
    insights = mockReflect(ctx, w.rng).insights;
  }
  c.importanceAccum = 0;
  c.lastReflectTick = w.state.tick;
  const validIds = new Set(mems.map((m) => m.id));
  for (const ins of insights) {
    const sources = ins.sources.filter((id) => validIds.has(id));
    w.memories.add({ charId: c.id, tick: w.state.tick, type: 'reflection', text: ins.text, importance: ins.importance, people: [], sources });
    w.log('reflection', `${c.profile.name} reflects: "${ins.text}"`, { actors: [c.id], importance: 4 + ins.importance / 5 });
    // a strong insight can change the day's plans and the opinion of someone
    if (ins.importance >= 7) c.planDirty = true;
    for (const o of w.chars) {
      if (o.id === c.id || !ins.text.includes(o.profile.name)) continue;
      const rel = w.state.rels[`${c.id}>${o.id}`];
      if (rel && !rel.note) rel.note = ins.text.slice(0, 160);
    }
  }
}

// ---------------------------------------------------------------------------- compression / forgetting

export const COMPRESS_AFTER_DAYS = 2;

/**
 * Summarise old, low-importance memories into weekly summaries so the DB and prompts stay small.
 * Returns the number of memories folded away.
 */
export async function compressMemories(w: World, c: CharacterState): Promise<number> {
  const mpt = w.cfg.tickGameMinutes;
  const ticksPerDay = 1440 / mpt;
  const cutoff = w.state.tick - COMPRESS_AFTER_DAYS * ticksPerDay;
  const old = w.memories.all(c.id).filter((m) => m.tick < cutoff && m.importance < 4 && (m.type === 'observation' || m.type === 'thought' || m.type === 'conversation' || m.type === 'plan'));
  if (old.length < 25) return 0;
  // group by game week
  const weekOf = (tick: number) => Math.floor(w.clock.at(tick).day / 7);
  const groups = new Map<number, typeof old>();
  for (const m of old) {
    const k = weekOf(m.tick);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(m);
  }
  let folded = 0;
  const names = Object.fromEntries(w.chars.map((o) => [o.id, o.profile.name]));
  for (const [week, mems] of groups) {
    if (mems.length < 15) continue;
    const ctx: SummaryContext = { name: c.profile.name, weekLabel: `Week ${week + 1}`, lines: mems.map((m) => m.text), names };
    let text: string;
    try {
      const out = await w.llm.call({ kind: 'summarise', system: decisionSystem(c.profile), prompt: summaryPrompt(ctx), context: ctx, schema: SummarySchema, maxTokens: 250, charId: c.id }, w.rng);
      text = out.summary;
    } catch {
      w.state.stats.fallbacks++;
      text = mockSummary(ctx, w.rng).summary;
    }
    const people = [...new Set(mems.flatMap((m) => m.people))];
    const last = mems[mems.length - 1];
    w.memories.add({ charId: c.id, tick: last.tick, type: 'summary', text, importance: 3.5, people, sources: mems.slice(0, 6).map((m) => m.id) });
    w.memories.remove(c.id, new Set(mems.map((m) => m.id)));
    folded += mems.length;
  }
  return folded;
}

export { currentPlanStep };
