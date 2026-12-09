import type { DecisionContext } from '../../agent/types.js';
import type { ActionOut } from '../schemas.js';
import type { Rng } from '../../util/rng.js';
import { say } from './voices.js';

const PLACE_WORDS: Array<[RegExp, string]> = [
  [/\b(cafe|coffee|tea|scone|cake)\b/i, 'cafe'],
  [/\b(library|book|books|read)\b/i, 'library'],
  [/\b(pond|fish|fishing|water|ducks?)\b/i, 'pond'],
  [/\b(park|garden|flowers?|tree|trees)\b/i, 'park'],
  [/\b(market|stall|buy|sell|shop)\b/i, 'market'],
  [/\b(workshop|invent\w*|tinker|anvil|forge)\b/i, 'workshop'],
  [/\b(square|fountain|festival|stage)\b/i, 'square'],
  [/\b(well|wish)\b/i, 'well'],
  [/\b(orchard|apples?|cider)\b/i, 'orchard'],
];

const isHome = (ctx: DecisionContext) => ctx.self.locationId === ctx.self.homeId;
const hourF = (ctx: DecisionContext) => ctx.time.hour + ctx.time.minute / 60;

function openPublicPlaces(ctx: DecisionContext) {
  return ctx.places.filter((p) => p.open && !p.private && p.kind !== 'house');
}

function pickLeisurePlace(ctx: DecisionContext, rng: Rng): string {
  const cands = openPublicPlaces(ctx);
  const weights = cands.map((p) => {
    let w = 1;
    if (ctx.likedPlaces.includes(p.id)) w *= 3;
    if (ctx.dislikedPlaces.includes(p.id)) w *= 0.25;
    if (p.id === ctx.self.locationId) w *= 0.15;
    // people like going where others are
    if (ctx.self.needs.social < 45 && (p.id === 'square' || p.id === 'cafe')) w *= 1.8;
    if (ctx.self.needs.fun < 40 && (p.id === 'park' || p.id === 'pond' || p.id === 'orchard')) w *= 1.6;
    if (p.id === 'orchard' && ctx.self.needs.hunger < 55) w *= 1.8;
    if (ctx.self.needs.purpose < 40 && (p.id === 'library' || p.id === 'workshop' || p.id === 'market')) w *= 1.3;
    if (ctx.weather === 'rain' || ctx.weather === 'storm' || ctx.weather === 'snow') {
      if (p.kind === 'cafe' || p.kind === 'library' || p.kind === 'workshop') w *= 2.2;
      else if (p.kind === 'park' || p.kind === 'pond' || p.kind === 'orchard') w *= 0.3;
    }
    return w;
  });
  return rng.weighted(cands, weights).id;
}

function otherChoices(ctx: DecisionContext, rng: Rng): ActionOut {
  const here = ctx.self.locationId;
  const objs = ctx.nearbyObjects;
  const r = rng.next();
  const needs = ctx.self.needs;
  const atHome = isHome(ctx);
  const hr = hourF(ctx);
  // daytime at home with energy to spare: get out of the house
  if (atHome && hr >= 7 && hr < 21.5 && needs.energy > 35 && ctx.self.status !== 'sleeping' && rng.chance(0.8)) {
    return { action: 'move_to', target: pickLeisurePlace(ctx, rng), reason: 'time to get out of the house' };
  }
  // chat with someone nearby
  const avail = ctx.nearby.filter((n) => !n.talking && n.status !== 'sleeping');
  const socialUrge = (100 - needs.social) / 100;
  if (avail.length && rng.chance(0.25 + socialUrge * 0.5)) {
    const target = rng.weighted(
      avail,
      avail.map((a) => (a.sinceTalk != null && a.sinceTalk < 18 ? 0.12 : 1) * Math.max(0.05, 1 + Math.max(0, (a.affinity ?? 0) / 40) + (a.familiarity === null || a.familiarity < 10 ? 0.6 : 0) - Math.max(0, -(a.affinity ?? 0)) / 80)),
    );
    return { action: 'start_conversation', target: target.id, text: say(ctx.self.id, 'greet', rng, { name: target.name }) };
  }
  if (objs.length && r < 0.5) {
    const weights = objs.map((o) => {
      let w = 1;
      if (ctx.likedPlaces.includes(o.id)) w *= 2.5;
      if (o.kind === 'bed' || o.kind === 'stove' || (atHome && o.kind === 'table')) w *= 0.15;
      if (ctx.recentTargets.includes(o.id)) w *= 0.12;
      if (needs.energy < 50 && (o.kind === 'bench' || o.kind === 'armchair' || o.kind === 'chair')) w *= 3;
      if (needs.fun < 50 && ['swing', 'pond', 'dock', 'bookshelf', 'fountain'].includes(o.kind)) w *= 2.5;
      if (needs.purpose < 50 && ['anvil', 'workbench', 'flowerbed', 'desk', 'catalog'].includes(o.kind)) w *= 2.5;
      return w;
    });
    const o = rng.weighted(objs, weights);
    return { action: 'use_object', target: o.id };
  }
  if (r < 0.65) {
    const situation = needs.hunger < 45 ? 'hungry' : needs.energy < 40 ? 'tired' : needs.social < 40 ? 'lonely' : needs.fun < 40 ? 'bored' : ctx.self.mood.valence > 0.25 ? 'happy' : 'thought';
    return { action: 'think', text: say(ctx.self.id, situation, rng), reason: 'a quiet moment' };
  }
  if (r < 0.8 || !here) return { action: 'move_to', target: pickLeisurePlace(ctx, rng) };
  return { action: 'wander' };
}

/** Decide using only the structured context: used by MockLLM and as the heuristic fallback. */
export function mockDecide(ctx: DecisionContext, rng: Rng): ActionOut {
  const { self, time } = ctx;
  const h = hourF(ctx);
  const needs = self.needs;
  const placeOpen = (id: string | null) => !id || ctx.places.find((p) => p.id === id)?.open !== false;

  // 0. a visitor's whisper ("a voice in the wind")
  if (ctx.whispers.length) {
    const w = ctx.whispers[ctx.whispers.length - 1];
    for (const [re, place] of PLACE_WORDS) {
      if (re.test(w) && placeOpen(place) && place !== self.locationId && rng.chance(0.7))
        return { action: 'move_to', target: place, thought: say(self.id, 'whisper', rng), reason: 'a voice in the wind suggested it' };
    }
    const near = ctx.nearby.filter((n) => !n.talking && n.status !== 'sleeping');
    if (near.length && /\b(talk|friend|say|tell|ask|hello|hi)\b/i.test(w) && rng.chance(0.7))
      return { action: 'start_conversation', target: near[0].id, thought: say(self.id, 'whisper', rng), reason: 'a voice in the wind suggested it' };
    return { action: 'think', text: say(self.id, 'whisper', rng), reason: 'puzzling over a whisper' };
  }

  // 0b. a visitor's offering is nearby
  if (ctx.offerings.length && rng.chance(0.75)) {
    const o = ctx.offerings[0];
    return { action: 'use_object', target: `offering:${o.id}`, reason: `curious about the ${o.item}` };
  }

  // 1. sleep
  const lateNight = h >= 22.5 || h < 5.5;
  if (lateNight || needs.energy < 12) {
    if (self.status === 'sleeping') return { action: 'sleep' };
    return { action: 'sleep', reason: needs.energy < 12 ? 'dead on their feet' : 'bedtime' };
  }

  // 2. hunger
  if (needs.hunger < 32) {
    const cafeOpen = ctx.places.find((p) => p.id === 'cafe')?.open;
    const marketOpen = ctx.places.find((p) => p.id === 'market')?.open;
    const options: Array<[string, number]> = [['home', 1.2]];
    if (cafeOpen && self.coins >= 6) options.push(['cafe', 3 + (ctx.likedPlaces.includes('cafe') ? 2 : 0)]);
    if (marketOpen && self.coins >= 3) options.push(['market', 1.2]);
    const choice = rng.weighted(
      options.map((o) => o[0]),
      options.map((o) => o[1]),
    );
    return { action: 'eat', target: choice, reason: 'stomach growling' };
  }

  // 3. calendar events everyone plans around
  if (ctx.calendar.length) {
    const ev = ctx.calendar[0];
    const m = /@(\w+)/.exec(ev);
    const place = m?.[1];
    const eventName = ev.replace(/\(now on\)|@\w+/g, '').trim();
    if (place === 'market' && /now on/.test(ev) && place === self.locationId && needs.hunger < 70 && self.coins >= 3 && rng.chance(0.45)) return { action: 'eat', target: 'market', reason: 'shopping on market day' };
    if (place && place !== self.locationId && placeOpen(place) && rng.chance(0.65)) return { action: 'move_to', target: place, reason: eventName };
    if (place && place === self.locationId && /now on/.test(ev) && rng.chance(0.8)) {
      // already there: mingle rather than wander off
      const avail = ctx.nearby.filter((n) => !n.talking && n.status !== 'sleeping');
      if (avail.length && rng.chance(0.5)) return { action: 'start_conversation', target: rng.pick(avail).id, reason: eventName };
      if (rng.chance(0.5)) return { action: 'think', text: say(self.id, 'happy', rng), reason: `enjoying the ${eventName}` };
      return { action: 'wander', reason: eventName };
    }
  }

  // 3b. commute: head to work a little before the shift starts
  if (self.jobPlace && self.jobStart !== null && !self.jobOnDuty && h >= self.jobStart - 0.75 && h < self.jobStart && self.locationId !== self.jobPlace && placeOpen(self.jobPlace)) {
    return { action: 'move_to', target: self.jobPlace, reason: 'heading in for the shift' };
  }

  // 4. job
  if (self.jobPlace && self.jobOnDuty && needs.energy > 20 && !(self.status === 'working' && false)) {
    if (rng.chance(0.9) || self.locationId !== self.jobPlace) return { action: 'work', reason: 'on shift' };
  }

  // 5. follow the plan
  if (ctx.plan && rng.chance(0.8)) {
    const step = ctx.plan;
    const place = step.place;
    const placeInfo = ctx.places.find((p) => p.id === place);
    if (placeInfo && placeInfo.open && !placeInfo.private && place !== self.locationId) {
      return { action: 'move_to', target: place, reason: step.activity };
    }
    if (place === self.locationId || place === 'home' || placeInfo?.id === self.homeId) {
      const a = step.activity.toLowerCase();
      if (/(work|shift|serve|stall|sell|tend|garden|catalog)/.test(a) && self.jobPlace === self.locationId) return { action: 'work', reason: step.activity };
      const objs = ctx.nearbyObjects;
      const want = /(read|book|browse)/.test(a)
        ? ['bookshelf', 'catalog', 'armchair']
        : /(tinker|invent|build|craft)/.test(a)
          ? ['workbench', 'anvil', 'forge']
          : /(sit|rest|relax|watch|nap)/.test(a)
            ? ['bench', 'chair', 'armchair', 'picnic']
            : /(fish|pond|ripple)/.test(a)
              ? ['dock', 'pond', 'bench']
              : /(garden|flower|water)/.test(a)
                ? ['flowerbed']
                : /(wish|well)/.test(a)
                  ? ['well']
                  : [];
      // prefer something not used a moment ago, so nobody sits on the same bench five times running
      const cands = objs.filter((x) => want.includes(x.kind));
      const fresh = cands.filter((x) => !ctx.recentTargets.includes(x.id));
      const o = fresh.length ? rng.pick(fresh) : cands[0];
      if (o && rng.chance(fresh.length ? 0.7 : 0.2)) return { action: 'use_object', target: o.id, reason: step.activity };
      if (/(chat|social|visit|talk|gossip|meet)/.test(a)) {
        const avail = ctx.nearby.filter((n) => !n.talking && n.status !== 'sleeping');
        if (avail.length) return { action: 'start_conversation', target: rng.pick(avail).id, reason: step.activity };
      }
    }
  }

  // 6. low needs drive movement
  if (needs.social < 35) {
    const avail = ctx.nearby.filter((n) => !n.talking && n.status !== 'sleeping');
    if (avail.length && rng.chance(0.8)) {
      const target = rng.weighted(avail, avail.map((a) => 1 + Math.max(0, (a.affinity ?? 0) / 30)));
      return { action: 'start_conversation', target: target.id, reason: 'craving company' };
    }
    if (rng.chance(0.6)) return { action: 'move_to', target: rng.chance(0.5) ? 'square' : 'cafe', reason: 'looking for company' };
  }

  // 7. in-place choices / leisure
  return otherChoices(ctx, rng);
}
