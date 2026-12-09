import type { ObjectDef, Vec2 } from '@town/shared';
import type { World } from '../sim/world.js';
import type { CharacterState } from '../sim/state.js';
import type { Action, Destination } from './types.js';
import { dist, isWalkable, locationSpots, objectUseSpot } from '../world/map.js';
import { findPath } from '../world/pathfinding.js';
import { OBJECT_EFFECTS, applyDelta } from './needs.js';
import { reward } from './preferences.js';
import { adjustRel } from './relationships.js';
import { sell } from '../sim/economy.js';
import { recordGoalEvent } from '../sim/goals.js';
import { onCraftEvent } from '../sim/crafting.js';
import { capitalise, truncate } from '../util/text.js';
import { lineKey } from '../llm/mock/voices.js';

export const TALK_RANGE = 3.2;

const WORK_VERBS: Record<string, string> = {
  cafe: 'serving at the counter',
  library: 'stamping and shelving books',
  workshop: 'tinkering on an invention',
  market: 'minding the market stall',
  park: 'tending the plants',
};

export function setAction(c: CharacterState, text: string) {
  c.action = text;
  c.recentActions.push(text);
  if (c.recentActions.length > 8) c.recentActions.shift();
}

// ---------------------------------------------------------------------------- targets

export type Resolved = { dest: Destination; closed?: string } | null;

/** Choose a tile inside a location, preferring the anchor that fits the purpose. */
export function pickSpot(w: World, c: CharacterState, locId: string, then?: Destination['then']): Vec2 | null {
  const loc = w.loc(locId);
  if (!loc) return null;
  if (then === 'work' && loc.anchors.work) {
    const a = loc.anchors.work;
    // a colleague already stands at the work spot: take a neighbouring tile instead
    const taken = w.chars.some((o) => o.id !== c.id && o.status === 'working' && dist(o, a) < 0.5);
    if (!taken) return a;
    const alt = locationSpots(w.map, locId).filter((s) => dist(s, a) <= 2.5 && !w.chars.some((o) => o.id !== c.id && dist(o, s) < 0.5));
    if (alt.length) return w.rng.pick(alt);
    return a;
  }
  if (then === 'sleep' && loc.anchors.bed) return loc.anchors.bed;
  const spots = locationSpots(w.map, locId).filter((s) => !(s.x === c.x && s.y === c.y));
  if (!spots.length) return loc.entrance;
  // sample a few candidates and prefer uncrowded ones
  let best: Vec2 | null = null;
  let bestScore = Infinity;
  for (let i = 0; i < 4; i++) {
    const s = w.rng.pick(spots);
    const crowd = w.chars.filter((o) => o.id !== c.id && dist(o, s) < 1.2).length;
    const score = crowd * 3 + w.rng.next();
    if (score < bestScore) {
      best = s;
      bestScore = score;
    }
  }
  if (loc.anchors.visit && w.rng.chance(0.35)) return loc.anchors.visit;
  return best;
}

export function resolveTarget(w: World, c: CharacterState, target: string, then: Destination['then'] = 'idle'): Resolved {
  let t = target.trim();
  if (t === 'home') t = c.profile.home;
  // location
  const loc = w.map.locById.get(t) ?? w.map.locById.get(t.toLowerCase().replace(/[^a-z0-9_]+/g, '_'));
  if (loc) {
    if (!w.canEnter(c, loc)) {
      return {
        dest: { x: loc.entrance.x, y: loc.entrance.y, locId: null, label: `waiting outside ${w.locName(loc.id)}`, then: 'idle' },
        closed: w.locName(loc.id),
      };
    }
    const spot = pickSpot(w, c, loc.id, then);
    if (!spot) return null;
    return { dest: { x: spot.x, y: spot.y, locId: loc.id, then, label: `heading to ${w.locName(loc.id)}` } };
  }
  // object
  const obj = w.map.objById.get(t);
  if (obj) {
    const spot = objectUseSpot(w.map, obj, c);
    if (!spot) return null;
    return { dest: { x: spot.x, y: spot.y, locId: obj.locationId, objId: obj.id, then, label: `heading to the ${obj.name}` } };
  }
  // character
  const ch = w.char(t) ?? w.chars.find((o) => o.profile.name.toLowerCase() === t.toLowerCase());
  if (ch) {
    if (w.isPrivateTileFor(c, ch.x, ch.y)) {
      const door = w.loc(ch.locationId)!.entrance;
      return { dest: { x: door.x, y: door.y, locId: null, label: `waiting outside ${w.locName(ch.locationId)}`, then: 'idle' } };
    }
    const near = findNearTile(w, ch);
    if (!near) return null;
    return { dest: { x: near.x, y: near.y, locId: ch.locationId, then, targetChar: ch.id, label: `going to find ${ch.profile.name}` } };
  }
  return null;
}

function findNearTile(w: World, ch: CharacterState): Vec2 | null {
  const options: Vec2[] = [];
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      const x = ch.x + dx;
      const y = ch.y + dy;
      if (isWalkable(w.map, x, y)) options.push({ x, y });
    }
  if (!options.length) return { x: ch.x, y: ch.y };
  return w.rng.pick(options);
}

// ---------------------------------------------------------------------------- movement

export function startMove(w: World, c: CharacterState, dest: Destination): boolean {
  if (c.x === dest.x && c.y === dest.y) {
    c.dest = dest;
    c.path = [];
    onArrive(w, c);
    return true;
  }
  const path = findPath(w.map, { x: c.x, y: c.y }, { x: dest.x, y: dest.y });
  if (!path) return false;
  c.path = path;
  c.dest = dest;
  c.status = 'walking';
  setAction(c, dest.label);
  return true;
}

/** Called after a walk completes. */
export function onArrive(w: World, c: CharacterState) {
  const d = c.dest;
  c.path = [];
  c.dest = null;
  c.status = 'idle';
  const loc = w.locationOf(c.x, c.y);
  c.locationId = loc?.id ?? null;
  c.arrivedTick = w.state.tick;
  if (!d) return;
  switch (d.then) {
    case 'work':
      return beginWork(w, c);
    case 'sleep':
      return beginSleep(w, c);
    case 'eat':
      return eatHere(w, c);
    case 'use':
      if (d.objId?.startsWith('offering:')) return w.onOffering?.(c, Number(d.objId.slice(9)));
      return d.objId ? useObjectNow(w, c, w.map.objById.get(d.objId)!) : undefined;
    case 'converse':
      if (d.targetChar) w.queueConversation(c.id, d.targetChar, undefined);
      return;
    default:
      setAction(c, loc ? `at ${w.locName(loc.id)}` : 'standing around');
  }
}

// ---------------------------------------------------------------------------- activities

export function beginWork(w: World, c: CharacterState) {
  const job = c.profile.job;
  if (!job) return;
  const here = c.locationId === job.location;
  if (!here) {
    const r = resolveTarget(w, c, job.location, 'work');
    if (r && !r.closed) startMove(w, c, r.dest);
    return;
  }
  const untilEnd = Math.max(1, Math.ceil(((job.end - w.time.hour) * 60 - w.time.minute) / w.cfg.tickGameMinutes));
  c.status = 'working';
  c.busyUntil = w.state.tick + Math.min(12, untilEnd);
  setAction(c, WORK_VERBS[job.location] ?? `working as ${job.title}`);
  c.workTicksToday += 1;
  reward(c.prefs, 'places', job.location, 0.05);
}

export function beginSleep(w: World, c: CharacterState) {
  c.status = 'sleeping';
  c.busyUntil = Number.MAX_SAFE_INTEGER;
  c.path = [];
  setAction(c, 'sleeping');
  w.log('action', `${c.profile.name} goes to sleep.`, { actors: [c.id], place: c.locationId ?? undefined, importance: 1 });
}

export function eatHere(w: World, c: CharacterState) {
  const loc = c.locationId;
  let text = '';
  let delta: Parameters<typeof applyDelta>[1] = {};
  if (loc === 'cafe' || loc === 'market') {
    const item = sell(w, c, loc);
    if (item) {
      text = `${loc === 'cafe' ? 'orders' : 'buys'} ${item.name}${item.paid ? ` (${item.paid} coins)` : ''}`;
      delta = { hunger: item.hunger, energy: item.energy ?? 0, fun: item.fun ?? 0, social: loc === 'cafe' ? 4 : 1 };
      w.log('economy', `${c.profile.name} ${text} ${w.at(loc)}.`, { actors: [c.id], place: loc, importance: 2 });
    }
  }
  if (!text) {
    if (c.locationId === c.profile.home) {
      text = 'cooks a simple meal at home';
      delta = { hunger: 30, purpose: 1 };
    } else {
      // can't afford / not a shop: head home
      const r = resolveTarget(w, c, 'home', 'eat');
      if (r) startMove(w, c, r.dest);
      return;
    }
  }
  const before = c.needs.hunger;
  recordGoalEvent(w, 'ate', { who: c.id, place: c.locationId });
  c.needs = applyDelta(c.needs, delta);
  c.status = 'eating';
  c.busyUntil = w.state.tick + 2;
  c.lastAteTick = w.state.tick;
  setAction(c, text);
  const gain = (c.needs.hunger - before) / 40;
  reward(c.prefs, 'places', c.locationId ?? '', 0.06 + Math.max(0, gain) * 0.12);
}

export function useObjectNow(w: World, c: CharacterState, obj: ObjectDef) {
  const eff = OBJECT_EFFECTS[obj.kind];
  if (!eff) return;
  const before = { ...c.needs };
  c.needs = applyDelta(c.needs, eff.delta);
  c.status = 'using';
  c.busyUntil = w.state.tick + eff.ticks;
  setAction(c, eff.verb);
  // reward scaled by how much the character needed it
  let gain = 0;
  for (const k of Object.keys(eff.delta) as Array<keyof typeof before>) {
    const d = eff.delta[k] ?? 0;
    if (d > 0) gain += (d * (100 - before[k])) / 4000;
  }
  c.recentTargets.push(obj.id);
  if (c.recentTargets.length > 6) c.recentTargets.shift();
  reward(c.prefs, 'objects', obj.id, Math.min(0.6, gain));
  reward(c.prefs, 'places', obj.locationId, Math.min(0.4, gain * 0.6));
  w.log('action', `${c.profile.name} ${eff.verb}.`, { actors: [c.id], place: obj.locationId, importance: 1.5 });
  // crafting hooks live in the stories/emergent system
  recordGoalEvent(w, 'used', { who: c.id, place: obj.locationId, kind: obj.kind, obj: obj.id });
  onCraftEvent(w, c, 'used', obj.locationId, obj.kind);
  w.onObjectUsed?.(c, obj);
}

// ---------------------------------------------------------------------------- speech

export function speak(w: World, c: CharacterState, text: string, to?: string, thought = false, exclude: string[] = []) {
  const clean = truncate(text, 240);
  c.speech = { text: clean, to, thought, tick: w.state.tick };
  if (thought) {
    w.log('think', `${c.profile.name} thinks: "${clean}"`, { actors: [c.id], place: c.locationId ?? undefined, importance: 1 });
    w.remember(c.id, `I thought: "${clean}"`, { type: 'thought', importance: 2.2, place: c.locationId ?? undefined });
    return;
  }
  const said = w.recentSaid.get(c.id) ?? [];
  said.push(lineKey(clean, to ? w.name(to) : undefined));
  if (said.length > 40) said.shift();
  w.recentSaid.set(c.id, said);
  w.log('say', `${c.profile.name}${to ? ` (to ${w.name(to)})` : ''}: "${clean}"`, { actors: to ? [c.id, to] : [c.id], place: c.locationId ?? undefined, importance: 2 });
  for (const o of w.nearbyChars(c, 6)) {
    if (o.status === 'sleeping' || exclude.includes(o.id)) continue;
    w.remember(o.id, `${c.profile.name} said${to ? ` to ${to === o.id ? 'me' : w.name(to)}` : ''}: "${clean}"`, { type: 'observation', importance: to === o.id ? 3 : 1.8, people: [c.id], place: c.locationId ?? undefined });
  }
}

// ---------------------------------------------------------------------------- the executor

export async function executeAction(w: World, c: CharacterState, a: Action): Promise<void> {
  const name = c.profile.name;
  const failThink = (why: string) => {
    c.status = 'idle';
    c.busyUntil = w.state.tick + 1;
    speak(w, c, why, undefined, true);
  };
  if (a.thought && a.action !== 'think') {
    c.speech = { text: truncate(a.thought, 200), thought: true, tick: w.state.tick };
  }
  switch (a.action) {
    case 'move_to': {
      const r = resolveTarget(w, c, a.target ?? '');
      if (!r) return failThink(`I'm not sure how to get to ${a.target ?? 'there'}.`);
      if (r.closed) w.log('move', `${name} finds ${r.closed} closed.`, { actors: [c.id], place: c.locationId ?? undefined, importance: 2 });
      if (!startMove(w, c, r.dest)) return failThink('There\'s no way through.');
      w.log('move', `${name} is ${r.dest.label}.`, { actors: [c.id], place: r.dest.locId ?? undefined, importance: 1 });
      return;
    }
    case 'wander': {
      const spots = c.locationId ? locationSpots(w.map, c.locationId) : [];
      let target: Vec2 | undefined;
      if (spots.length > 3) target = w.rng.pick(spots);
      else {
        for (let i = 0; i < 12; i++) {
          const x = c.x + w.rng.int(-6, 6);
          const y = c.y + w.rng.int(-6, 6);
          if (isWalkable(w.map, x, y) && !w.isPrivateTileFor(c, x, y)) {
            target = { x, y };
            break;
          }
        }
      }
      if (!target) return failThink('Nowhere to go.');
      if (!startMove(w, c, { x: target.x, y: target.y, locId: null, label: 'wandering', then: 'idle' })) return failThink('Hmm.');
      return;
    }
    case 'work': {
      const job = c.profile.job;
      if (!job) return failThink('I have no work today.');
      if (c.locationId === job.location) {
        beginWork(w, c);
        if (c.status === 'working' && w.rng.chance(0.15)) w.log('action', `${name} is ${c.action}.`, { actors: [c.id], place: job.location, importance: 1 });
      } else {
        const r = resolveTarget(w, c, job.location, 'work');
        if (!r || r.closed || !startMove(w, c, r.dest)) return failThink('I can\'t get to work.');
        w.log('move', `${name} heads to work at the ${w.locName(job.location)}.`, { actors: [c.id], place: job.location, importance: 1.5 });
      }
      return;
    }
    case 'sleep': {
      if (c.locationId === c.profile.home) {
        const bed = w.loc(c.profile.home)?.anchors.bed;
        if (bed && (c.x !== bed.x || c.y !== bed.y)) startMove(w, c, { x: bed.x, y: bed.y, locId: c.profile.home, then: 'sleep', label: 'heading to bed' });
        else beginSleep(w, c);
      } else {
        const r = resolveTarget(w, c, 'home', 'sleep');
        if (!r || !startMove(w, c, r.dest)) return failThink('I can\'t find my way home.');
        w.log('move', `${name} heads home to bed.`, { actors: [c.id], place: c.profile.home, importance: 1.5 });
      }
      return;
    }
    case 'eat': {
      const t = (a.target ?? 'home').toLowerCase();
      const dest = t === 'cafe' || t === 'market' ? t : 'home';
      if (c.locationId === (dest === 'home' ? c.profile.home : dest)) return eatHere(w, c);
      const r = resolveTarget(w, c, dest, 'eat');
      if (!r || r.closed || !startMove(w, c, r.dest)) {
        const h = resolveTarget(w, c, 'home', 'eat');
        if (h) startMove(w, c, h.dest);
        return;
      }
      w.log('move', `${name} goes to eat at ${dest === 'home' ? 'home' : w.locName(dest)}.`, { actors: [c.id], place: r.dest.locId ?? undefined, importance: 1.2 });
      return;
    }
    case 'use_object': {
      const tid = a.target ?? '';
      if (tid.startsWith('offering:')) return w.onOffering?.(c, Number(tid.slice(9)));
      const obj = w.map.objById.get(tid);
      if (!obj) return failThink(`I can't find ${a.target}.`);
      const spot = objectUseSpot(w.map, obj, c);
      if (!spot) return failThink('Can\'t reach that.');
      if ((c.x === spot.x && c.y === spot.y) || (obj.solid ? dist(c, spot) < 0.1 : c.x === obj.x && c.y === obj.y) || (c.locationId === obj.locationId && dist(c, spot) <= 1.5 && false)) {
        useObjectNow(w, c, obj);
      } else if (!startMove(w, c, { x: spot.x, y: spot.y, locId: obj.locationId, objId: obj.id, then: 'use', label: `heading to the ${obj.name}` })) {
        return failThink('Can\'t reach that.');
      }
      return;
    }
    case 'say': {
      const to = a.target && w.char(a.target) && dist(c, w.char(a.target)!) <= 6 ? a.target : undefined;
      speak(w, c, a.text ?? '...', to);
      c.busyUntil = w.state.tick + 1;
      return;
    }
    case 'think': {
      speak(w, c, a.text ?? '...', undefined, true);
      c.busyUntil = w.state.tick + 1;
      return;
    }
    case 'start_conversation': {
      const t = w.char(a.target ?? '') ?? w.chars.find((o) => o.profile.name.toLowerCase() === (a.target ?? '').toLowerCase());
      if (!t || t.id === c.id) return failThink('There\'s nobody to talk to.');
      if (t.status === 'sleeping' || t.convoId !== null) return failThink(`${t.profile.name} isn't available just now.`);
      if (w.isPrivateTileFor(c, t.x, t.y)) return failThink(`${t.profile.name} is at home. I won't barge in.`);
      if (dist(c, t) <= TALK_RANGE && w.canSee(c, t)) {
        w.queueConversation(c.id, t.id, a.text);
      } else {
        const near = findNearTile(w, t);
        if (!near) return failThink('Can\'t reach them.');
        const ok = startMove(w, c, { x: near.x, y: near.y, locId: t.locationId, then: 'converse', targetChar: t.id, label: `going to talk to ${t.profile.name}` });
        if (!ok) return failThink('Can\'t reach them.');
        w.log('move', `${name} walks over to talk to ${t.profile.name}.`, { actors: [c.id, t.id], place: t.locationId ?? undefined, importance: 1.2 });
      }
      return;
    }
    case 'give_item': {
      const t = w.char(a.target ?? '');
      const item = (a.item ?? '').toLowerCase();
      if (!t || dist(c, t) > TALK_RANGE || !w.canSee(c, t)) return failThink('Nobody close enough to give that to.');
      const have = Object.keys(c.inventory).find((k) => k.toLowerCase() === item && c.inventory[k] > 0);
      if (!have) return failThink(`I don't have a ${a.item}.`);
      c.inventory[have]--;
      if (!c.inventory[have]) delete c.inventory[have];
      t.inventory[have] = (t.inventory[have] ?? 0) + 1;
      adjustRel(w.state.rels, t.id, c.id, { affinity: 5, trust: 3, familiarity: 2 }, w.state.tick);
      adjustRel(w.state.rels, c.id, t.id, { affinity: 2, trust: 1, familiarity: 1 }, w.state.tick);
      w.log('action', `${name} gives ${t.profile.name} ${capitalise(have)}.`, { actors: [c.id, t.id], place: c.locationId ?? undefined, importance: 4 });
      w.remember(c.id, `I gave ${t.profile.name} a ${have}.`, { importance: 4, people: [t.id], place: c.locationId ?? undefined });
      w.remember(t.id, `${name} gave me a ${have}.`, { importance: 5, people: [c.id], place: c.locationId ?? undefined });
      c.busyUntil = w.state.tick + 1;
      setAction(c, `gives ${t.profile.name} a ${have}`);
      return;
    }
  }
}
