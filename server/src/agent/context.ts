import type { World } from '../sim/world.js';
import type { CharacterState } from '../sim/state.js';
import type { DecisionContext, NearbyPerson, PlaceInfo } from './types.js';
import { retrieve } from './retrieval.js';
import { getRel } from './relationships.js';
import { top } from './preferences.js';
import { dist } from '../world/map.js';
import { currentPlanStep } from './planning.js';
import { calendarNow } from '../sim/calendar.js';

export function placeInfos(w: World, c: CharacterState): PlaceInfo[] {
  return w.map.locations.map((l) => ({
    id: l.id,
    name: w.locName(l.id),
    kind: l.kind,
    open: w.canEnter(c, l),
    private: l.kind === 'house' && c.profile.home !== l.id,
  }));
}

export function describeAction(c: CharacterState): string {
  return c.action;
}

export function nearbyPeople(w: World, c: CharacterState, radius = 7): NearbyPerson[] {
  return w.nearbyChars(c, radius).map((o) => {
    const r = getRel(w.state.rels, c.id, o.id);
    return {
      id: o.id,
      name: o.profile.name,
      distance: Math.round(dist(c, o) * 10) / 10,
      status: o.status,
      doing: o.action,
      talking: o.status === 'talking',
      affinity: r?.affinity ?? null,
      trust: r?.trust ?? null,
      familiarity: r?.familiarity ?? null,
      note: r?.note || null,
      sinceTalk: r && r.lastTick > 0 ? w.state.tick - r.lastTick : null,
    };
  });
}

export function nearbyObjects(w: World, c: CharacterState) {
  const locId = c.locationId;
  return w.map.objects
    .filter((o) => (locId ? o.locationId === locId : dist(c, o) < 6))
    .filter((o) => w.map.locById.get(o.locationId)?.kind !== 'house' || o.locationId === c.profile.home)
    .map((o) => ({ id: o.id, name: o.name, kind: o.kind }));
}

export function buildDecisionContext(w: World, c: CharacterState): DecisionContext {
  const time = w.time;
  const near = nearbyPeople(w, c);
  const job = c.profile.job;
  const onDuty = !!job && time.hour >= job.start && time.hour < job.end && !(w.loc(job.location)?.hours?.closedDays ?? []).includes(time.weekday);
  const step = currentPlanStep(c, time);
  const query = [
    w.locName(c.locationId),
    ...near.map((n) => n.name),
    step?.activity ?? '',
    c.needs.hunger < 40 ? 'hungry food eat' : '',
    c.needs.social < 40 ? 'lonely talk friends' : '',
    c.needs.energy < 35 ? 'tired sleep' : '',
    ...c.pendingWhispers,
  ].join(' ');
  const mems = retrieve(w.memories, c.id, {
    query,
    nowTick: w.state.tick,
    minutesPerTick: w.cfg.tickGameMinutes,
    k: 5,
    people: near.map((n) => n.id),
  }).map((s) => s.memory.text);

  const offerings = w.state.items
    .filter((i) => i.kind === 'offering' && !i.claimedBy && Math.hypot(i.x - c.x, i.y - c.y) < 10)
    .map((i) => ({ id: String(i.id), item: i.name, place: w.locName(i.locId) }));

  const known = w.state.knowledge[c.id] ?? {};
  const goals = [...c.profile.goals.short.slice(0, 2), ...c.profile.goals.long.slice(0, 1)];

  return {
    self: {
      id: c.id,
      name: c.profile.name,
      needs: { ...c.needs },
      mood: c.mood,
      coins: c.coins,
      inventory: { ...c.inventory },
      locationId: c.locationId,
      locationName: w.locName(c.locationId),
      x: c.x,
      y: c.y,
      homeId: c.profile.home,
      jobPlace: job?.location ?? null,
      jobOnDuty: onDuty,
      jobStart: job?.start ?? null,
      status: c.status,
    },
    time,
    weather: w.state.weather.kind,
    places: placeInfos(w, c),
    nearby: near,
    nearbyObjects: nearbyObjects(w, c),
    memories: mems,
    plan: step,
    calendar: calendarNow(w, c),
    perceptions: [],
    whispers: [...c.pendingWhispers],
    likedPlaces: top(c.prefs.places, 3),
    dislikedPlaces: top(c.prefs.places, 2, false),
    offerings,
    sharableGossip: Object.keys(known).length,
    goals,
    recentActions: c.recentActions.slice(-5),
    recentTargets: c.recentTargets.slice(-4),
  };
}
