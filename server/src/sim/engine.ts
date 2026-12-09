import { installVisitorHooks, drawToNoticeboard } from './visitor.js';
import type { CharacterLive, GameTime, TownEvent, Vec2 } from '@town/shared';
import type { World } from './world.js';
import type { CharacterState } from './state.js';
import { buildDecisionContext } from '../agent/context.js';
import { decisionPrompt, decisionSystem } from '../agent/prompts.js';
import { ActionSchema } from '../llm/schemas.js';
import { mockDecide } from '../llm/mock/decide.js';
import { decayNeeds } from '../agent/needs.js';
import { decayResidue, deriveMood } from '../agent/mood.js';
import { executeAction, onArrive } from '../agent/actions.js';
import { advanceConversations, releaseStuckConversations, startQueuedConversations } from '../agent/conversation.js';
import { secretDiscovery, initSecrets } from '../agent/gossip.js';
import { updateWeather } from '../world/weather.js';
import { decayPrefs, reward } from '../agent/preferences.js';
import { runBrainHooks } from '../agent/brain.js';
import { runWorldHooks } from './hooks.js';
import { sociability } from '../agent/temperament.js';
import { earn } from './economy.js';
import { processGoalQueue, recordGoalEvent } from './goals.js';
import { tickCalendar } from './calendar.js';
import { tickProjects } from './projects.js';
import { onCraftEvent, perceiveCreations } from './crafting.js';

export interface TickResult {
  tick: number;
  time: GameTime;
  weather: string;
  chars: CharacterLive[];
  events: TownEvent[];
}

const BUSY_STATUSES = new Set(['eating', 'using', 'working', 'thinking']);

function canDecide(w: World, c: CharacterState): boolean {
  if (c.status === 'sleeping' || c.status === 'talking' || c.convoId !== null) return false;
  if (c.path.length) return false;
  return c.busyUntil <= w.state.tick;
}

async function decideFor(w: World, c: CharacterState): Promise<void> {
  const ctx = buildDecisionContext(w, c);
  c.pendingWhispers = [];
  w.state.stats.llmDecisionCalls++;
  let action;
  try {
    action = await w.llm.call({ kind: 'decide', system: decisionSystem(c.profile), prompt: decisionPrompt(ctx), context: ctx, schema: ActionSchema, maxTokens: 300, charId: c.id }, w.rng);
  } catch (e) {
    w.state.stats.validationErrors++;
    w.state.stats.fallbacks++;
    action = mockDecide(ctx, w.rng);
  }
  c.lastDecisionTick = w.state.tick;
  w.state.stats.decisions++;
  // stash for the execution phase (executed in deterministic order afterwards)
  (c as any)._pending = action;
}

function wakeUp(w: World, c: CharacterState) {
  c.status = 'idle';
  c.busyUntil = w.state.tick;
  c.action = 'waking up';
  w.log('action', `${c.profile.name} wakes up.`, { actors: [c.id], place: c.locationId ?? undefined, importance: 1.5 });
}

function perceive(w: World, c: CharacterState) {
  if (c.status === 'sleeping') return;
  for (const o of w.nearbyChars(c, 6)) {
    const last = c.seen[o.id] ?? -999;
    if (w.state.tick - last > 14) {
      const where = w.locName(c.locationId);
      const place = where === 'outside' || !c.locationId ? 'out and about' : `at the ${where}`;
      const doing = /^(at|in) /.test(o.action) ? '' : `, ${o.action}`;
      w.remember(c.id, `I saw ${o.profile.name} ${place}${doing}.`, { importance: 1.5, people: [o.id], place: c.locationId ?? undefined });
      c.seen[o.id] = w.state.tick;
      // familiarity grows by simple exposure
      const r = (w.state.rels[`${c.id}>${o.id}`] ??= { affinity: 0, trust: 20, familiarity: 0, note: '', interactions: 0, lastTick: 0 });
      r.familiarity = Math.min(100, Math.round((r.familiarity + 0.4) * 10) / 10);
    }
  }
}

export async function runTick(w: World, opts: { persist?: boolean } = {}): Promise<TickResult> {
  const st = w.state;
  if (!w.onOffering) installVisitorHooks(w);
  st.tick++;
  w.clock.tick = st.tick;
  w.time = w.clock.at(st.tick);
  w.buf = { events: [], arrivals: [] };
  const route = new Map<string, Vec2[]>();
  const mpt = w.cfg.tickGameMinutes;

  releaseStuckConversations(w);
  if (st.tick === 1) initSecrets(w);
  updateWeather(w);

  // ---- needs, mood, activity timeouts ----------------------------------
  for (const c of w.chars) {
    c.needs = decayNeeds(c.needs, c.status, mpt, !!c.profile.job);
    c.moodResidue = decayResidue(c.moodResidue);
    c.mood = deriveMood(c.needs, c.moodResidue);
    if (c.status === 'working') {
      const wage = c.profile.job?.wage ?? 0;
      c.wageAcc += wage / (60 / mpt);
      if (c.wageAcc >= 1) {
        const pay = Math.floor(c.wageAcc);
        earn(w, c, pay, 'wages');
        c.wageAcc -= pay;
      }
    }
    if (c.status === 'working') {
      recordGoalEvent(w, 'worked', { who: c.id, place: c.locationId });
      onCraftEvent(w, c, 'worked', c.locationId);
    }
    if (BUSY_STATUSES.has(c.status) && c.busyUntil <= st.tick) c.status = 'idle';
    if (c.status === 'sleeping') {
      const h = w.time.hour + w.time.minute / 60;
      // morning only: the evening hours (22+) are also "after 6" but nobody should wake up at 22:45
      const day = h < 22;
      if (day && ((h >= 6 && c.needs.energy >= 70) || (h >= 5.5 && c.needs.energy >= 100) || (h >= 9 && c.needs.energy >= 40))) wakeUp(w, c);
    }
    if (c.speech && st.tick - c.speech.tick > 1) c.speech = null;
  }

  // ---- brain/world hooks that run before decisions (planning, midnight etc.) --------
  await runWorldHooks(w);
  tickCalendar(w);
  tickProjects(w);
  await runBrainHooks(w);

  // ---- decisions --------------------------------------------------------
  const deciders: CharacterState[] = [];
  for (const c of w.chars) {
    if (c.pendingWhispers.length && c.status !== 'sleeping' && c.status !== 'talking') {
      c.path = [];
      c.dest = null;
      c.busyUntil = st.tick;
      if (c.status === 'walking') c.status = 'idle';
    }
    if (canDecide(w, c)) deciders.push(c);
    else st.stats.busySkips++;
  }
  await Promise.all(deciders.map((c) => decideFor(w, c)));
  for (const c of deciders) {
    const a = (c as any)._pending;
    delete (c as any)._pending;
    if (!a) continue;
    if (c.status === 'idle' || c.status === 'walking') c.status = 'idle';
    await executeAction(w, c, a);
  }
  await startQueuedConversations(w);
  advanceConversations(w);

  // ---- movement ---------------------------------------------------------
  for (const c of w.chars) {
    if (!c.path.length) continue;
    const steps: Vec2[] = [];
    const n = Math.min(c.speed, c.path.length);
    for (let i = 0; i < n; i++) {
      const p = c.path.shift()!;
      c.x = p.x;
      c.y = p.y;
      steps.push(p);
    }
    route.set(c.id, steps);
    const loc = w.locationOf(c.x, c.y);
    c.locationId = loc?.id ?? null;
    if (!c.path.length) {
      onArrive(w, c);
      w.buf.arrivals.push(c.id);
      // arrival reward / experience for being somewhere
    }
  }
  // dynamic location tracking for those not moving
  for (const c of w.chars) if (!route.has(c.id)) c.locationId = w.locationOf(c.x, c.y)?.id ?? null;

  // ---- perception + slow drift -------------------------------------------
  for (const c of w.chars) {
    perceive(w, c);
    // idling somewhere pleasant slowly reinforces the preference for it
    if (c.locationId && c.status !== 'sleeping' && c.status !== 'walking') {
      const crowd = Math.min(3, w.nearbyChars(c, 6).length);
      const soc = sociability(c.profile.traits);
      // quiet souls drift away from crowds, social butterflies towards them; plus a mood-driven baseline
      const delta = 0.004 * (c.mood.valence - 0.1) + (soc - 0.5) * 0.007 * crowd;
      reward(c.prefs, 'places', c.locationId, delta);
    }
  }
  secretDiscovery(w);
  perceiveCreations(w);
  drawToNoticeboard(w);
  if (st.tick % 48 === 0) for (const c of w.chars) decayPrefs(c.prefs);

  await processGoalQueue(w);
  await runBrainHooks(w, 'post');
  st.stats.ticksRun++;

  if (opts.persist !== false) w.persist();

  return {
    tick: st.tick,
    time: w.time,
    weather: st.weather.kind,
    chars: w.chars.map((c) => w.live(c, route.get(c.id) ?? [])),
    events: w.buf.events,
  };
}
