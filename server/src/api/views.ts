import { birthdayLabel } from '../sim/birthdays.js';
import type { CalendarEntry, CharacterDetail, GraphView, ItemView, LocationView, Snapshot, StatsView, TimelineView } from '@town/shared';
import type { World } from '../sim/world.js';
import { relationshipLabel } from '../agent/relationships.js';
import { top } from '../agent/preferences.js';
import { calendarEntries } from '../sim/calendar.js';
import { goalProgress } from '../sim/goals.js';
import { projectViews } from '../sim/projects.js';
import { timeAt } from '../world/clock.js';
import { diariesFor } from '../sim/stories.js';
import type { SimRuntime } from '../sim/runtime.js';

export function itemViews(w: World): ItemView[] {
  return w.state.items
    .filter((i) => !(i.kind === 'offering' && i.claimedBy))
    .map((i) => ({ id: i.id, kind: i.kind, name: i.name, desc: i.desc, locId: i.locId, x: i.x, y: i.y, creator: i.creator, claimedBy: i.claimedBy, sub: i.sub }));
}

export function locationViews(w: World): LocationView[] {
  return w.map.locations.map((l) => ({
    id: l.id,
    name: w.locName(l.id),
    kind: l.kind,
    open: l.kind === 'house' ? false : w.isOpenNow(l),
    occupants: w.chars.filter((c) => c.locationId === l.id).map((c) => c.id),
  }));
}

export function homes(w: World): Record<string, string> {
  const out: Record<string, string> = {};
  for (const c of w.chars) out[c.profile.home] = c.id;
  return out;
}

export function snapshot(rt: SimRuntime): Snapshot {
  const w = rt.world;
  return {
    tick: w.state.tick,
    time: w.time,
    weather: w.state.weather.kind,
    tickMs: rt.effectiveTickMs(),
    minutesPerTick: w.cfg.tickGameMinutes,
    paused: rt.paused,
    speed: rt.speed,
    chars: w.chars.map((c) => w.live(c, [])),
    homes: homes(w),
    locations: locationViews(w),
    items: itemViews(w),
    visitors: rt.visitorCount(),
    calendar: calendarEntries(w) as CalendarEntry[],
    events: w.recentEvents.slice(-60),
    provider: w.llm.stats.provider,
  };
}

export function memoryView(w: World, m: { id: number; tick: number; type: string; text: string; importance: number }) {
  return { id: m.id, tick: m.tick, time: timeAt(m.tick, w.cfg.tickGameMinutes).label, type: m.type, text: m.text, importance: m.importance };
}

export function characterDetail(w: World, id: string): CharacterDetail | null {
  const c = w.char(id);
  if (!c) return null;
  const secretFactId = (w.state.flags.secretFacts as Record<string, number> | undefined)?.[id];
  const secretKnownByOthers = secretFactId ? w.chars.some((o) => o.id !== id && w.state.knowledge[o.id]?.[secretFactId]) : false;
  const relationships = w.chars
    .filter((o) => o.id !== id)
    .map((o) => {
      const r = w.state.rels[`${id}>${o.id}`];
      return {
        id: o.id,
        name: o.profile.name,
        affinity: r?.affinity ?? 0,
        trust: r?.trust ?? 0,
        familiarity: r?.familiarity ?? 0,
        note: r?.note ?? '',
        label: relationshipLabel(r ?? null),
      };
    })
    .sort((a, b) => b.familiarity - a.familiarity);
  const mems = w.memories.all(id);
  const knowsRaw = Object.entries(w.state.knowledge[id] ?? {}).map(([fid, k]) => ({ fid: Number(fid), k }));
  const knows = knowsRaw
    .map(({ fid, k }) => {
      const f = w.state.facts[fid];
      return f ? { id: fid, text: f.text, from: k.from ? w.name(k.from) : null, about: f.subject ? w.name(f.subject) : null, tick: k.tick } : null;
    })
    .filter(Boolean) as CharacterDetail['knows'];
  const { secret, ...profile } = c.profile;
  const nameOf = (k: string) => (w.map.locById.has(k) ? w.locName(k) : (w.map.objById.get(k)?.name ?? k));
  return {
    profile: { ...profile, birthday: birthdayLabel(c.id), secret: secretKnownByOthers ? secret.text : null },
    state: { x: c.x, y: c.y, status: c.status, action: c.action, mood: c.mood, needs: c.needs, coins: c.coins, inventory: c.inventory, locationId: c.locationId, locationName: w.locName(c.locationId) },
    plan: c.plan.map((s) => ({ ...s, placeName: w.locName(s.place) })),
    relationships,
    memories: mems.filter((m) => m.type !== 'reflection').slice(-14).reverse().map((m) => memoryView(w, m)),
    reflections: mems.filter((m) => m.type === 'reflection').slice(-6).reverse().map((m) => memoryView(w, m)),
    prefs: {
      places: Object.entries(c.prefs.places).sort((a, b) => b[1] - a[1]).map(([k, v]) => [nameOf(k), v] as [string, number]),
      objects: Object.entries(c.prefs.objects).sort((a, b) => b[1] - a[1]).map(([k, v]) => [nameOf(k), v] as [string, number]),
      topics: Object.entries(c.prefs.topics).sort((a, b) => b[1] - a[1]).map(([k, v]) => [k, v] as [string, number]),
    },
    knows: knows.filter((k) => k.about !== c.profile.name || !k.text.includes('secret')).slice(-8).reverse(),
    diary: diariesFor(w, id).slice(0, 14),
    goals: c.profile.goals,
    goalStates: goalProgress(w, c),
    projects: projectViews(w).filter((p) => p.members.includes(c.id)),
    creations: w.state.items.filter((i) => i.kind === 'creation' && i.creator === c.id).map((i) => ({ id: i.id, name: i.name, desc: i.desc, locId: i.locId, sub: i.sub })),
  };
}

export function graphView(w: World): GraphView {
  const nodes = w.chars.map((c) => ({ id: c.id, name: c.profile.name, color: c.profile.appearance.outfit, mood: c.mood.emoji }));
  const edges: GraphView['edges'] = [];
  for (const [k, r] of Object.entries(w.state.rels)) {
    if (r.familiarity < 5 && Math.abs(r.affinity) < 3) continue;
    const [from, to] = k.split('>');
    if (!w.char(from) || !w.char(to)) continue;
    edges.push({ from, to, affinity: r.affinity, trust: r.trust, familiarity: r.familiarity });
  }
  return { nodes, edges };
}

export function timelineViews(w: World): TimelineView[] {
  return w.state.timeline.map((t) => ({ id: t.id, tick: t.tick, day: t.day, time: t.time, kind: t.kind, title: t.title, text: t.text, actors: t.actors })).reverse();
}

export function stats(rt: SimRuntime): StatsView {
  const w = rt.world;
  const s = w.state.stats;
  const l = w.llm.stats;
  return {
    tick: w.state.tick,
    time: w.time,
    provider: l.provider,
    llm: {
      callsTotal: l.callsTotal,
      callsToday: l.callsToday,
      mockCalls: l.mockCalls,
      realCalls: l.realCalls,
      byKind: l.byKind,
      costUsd: Math.round(l.costUsd * 10000) / 10000,
      tokensIn: l.tokensIn,
      tokensOut: l.tokensOut,
      validationErrors: l.validationErrors,
      apiErrors: l.apiErrors,
      fallbacks: l.fallbacks,
      capHit: l.capHit,
      dailyCap: l.dailyCap,
      lastError: l.lastError,
    },
    sim: {
      ticksRun: s.ticksRun,
      decisions: s.decisions,
      llmDecisionCalls: s.llmDecisionCalls,
      busySkips: s.busySkips,
      llmCallRate: s.ticksRun ? Math.round((s.llmDecisionCalls / (s.ticksRun * Math.max(1, w.chars.length))) * 1000) / 1000 : 0,
      tickMs: w.cfg.tickMs,
      realTickMs: rt.effectiveTickMs(),
      avgTickDurationMs: Math.round(rt.avgTickDurationMs * 10) / 10,
      errors: rt.errorCount,
      lastError: rt.lastError,
      memories: w.memories.count(),
      characters: w.chars.length,
      uptimeSec: Math.round((Date.now() - rt.startedAt) / 1000),
      visitors: rt.visitorCount(),
      paused: rt.paused,
      speed: rt.speed,
    },
  };
}
