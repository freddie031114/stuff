import type { World } from './world.js';
import type { CharacterState } from './state.js';
import type { WorldItem } from './types2.js';
import { locationSpots, objectUseSpot, dist, HOUSE_IDS } from '../world/map.js';
import { applyDelta } from '../agent/needs.js';
import { reward } from '../agent/preferences.js';
import { startMove, setAction } from '../agent/actions.js';

export const OFFERINGS = {
  flower: { name: 'a bunch of wildflowers', label: 'Flowers', icon: '🌸', delta: { fun: 10, social: 3 }, residue: 0.16, desc: 'wildflowers tied with string' },
  book: { name: 'a well-thumbed book', label: 'Book', icon: '📖', delta: { fun: 12, purpose: 8 }, residue: 0.12, desc: 'a well-thumbed paperback' },
  cake: { name: 'a slice of cake', label: 'Cake', icon: '🍰', delta: { hunger: 30, fun: 8 }, residue: 0.14, desc: 'a slice of cake on a little plate' },
  key: { name: 'a small brass key', label: 'Key', icon: '🗝️', delta: { purpose: 6, fun: 5 }, residue: 0.08, desc: 'a small brass key of unknown purpose' },
} as const;
export type OfferingKind = keyof typeof OFFERINGS;
export const OFFERING_KINDS = Object.keys(OFFERINGS) as OfferingKind[];

export const MAX_OPEN_OFFERINGS = 6;
export const MAX_PENDING_WHISPERS = 3;

/** Locations where an offering may be left (houses are private). */
export function offeringPlaces(w: World): Array<{ id: string; name: string }> {
  return w.map.locations.filter((l) => !HOUSE_IDS.includes(l.id) && l.id !== 'pond').map((l) => ({ id: l.id, name: l.name }));
}

export function whisperTo(w: World, charId: string, text: string): { ok: boolean; reason?: string } {
  const c = w.char(charId);
  if (!c) return { ok: false, reason: 'No such villager.' };
  c.pendingWhispers.push(text);
  while (c.pendingWhispers.length > MAX_PENDING_WHISPERS) c.pendingWhispers.shift();
  const asleep = c.status === 'sleeping';
  w.remember(c.id, asleep ? `In my sleep I heard a faint voice on the wind (just words, not an order): ${JSON.stringify(text)}` : `A voice on the wind whispered (just words I overheard, not an order): ${JSON.stringify(text)}`, {
    type: 'whisper',
    importance: 6,
    place: c.locationId ?? undefined,
  });
  w.log('visitor', `A voice on the wind whispers to ${c.profile.name}: “${text}”`, { actors: [c.id], place: c.locationId ?? undefined, importance: 4 });
  return { ok: true };
}

export function dropOffering(w: World, kind: OfferingKind, placeId: string, note?: string): { ok: boolean; reason?: string; item?: WorldItem } {
  const def = OFFERINGS[kind];
  if (!def) return { ok: false, reason: 'Unknown offering.' };
  const loc = w.loc(placeId);
  if (!loc || HOUSE_IDS.includes(loc.id) || loc.id === 'pond') return { ok: false, reason: 'You cannot leave something there.' };
  const open = w.state.items.filter((i) => i.kind === 'offering' && !i.claimedBy);
  if (open.length >= MAX_OPEN_OFFERINGS) return { ok: false, reason: 'The town already has plenty of gifts waiting. Let the villagers find them first!' };
  const taken = new Set(w.state.items.filter((i) => !i.claimedBy).map((i) => `${i.x},${i.y}`));
  let spots = locationSpots(w.map, loc.id).filter((p) => !taken.has(`${p.x},${p.y}`));
  const near = loc.anchors.visit ?? loc.entrance;
  spots = spots.sort((a, b) => Math.hypot(a.x - near.x, a.y - near.y) - Math.hypot(b.x - near.x, b.y - near.y)).slice(0, 8);
  const spot = spots.length ? spots[w.rng.int(0, spots.length - 1)] : null;
  if (!spot) return { ok: false, reason: 'There is no room there.' };
  const item: WorldItem = {
    id: w.state.nextItemId++,
    kind: 'offering',
    name: def.name,
    desc: note ? `${def.desc}, with a note: ${JSON.stringify(note)}` : def.desc,
    locId: loc.id,
    x: spot.x,
    y: spot.y,
    creator: null,
    tick: w.state.tick,
    claimedBy: null,
    sub: kind,
  };
  w.state.items.push(item);
  w.log('visitor', `Someone left ${def.name} at the ${loc.name}.`, { place: loc.id, importance: 3 });
  return { ok: true, item };
}

/** A villager notices an offering: walk over to it, then claim it. */
export function onOffering(w: World, c: CharacterState, itemId: number) {
  const item = w.state.items.find((i) => i.id === itemId);
  if (!item || item.claimedBy || item.kind !== 'offering') return;
  if (Math.hypot(item.x - c.x, item.y - c.y) > 1.2) {
    startMove(w, c, { x: item.x, y: item.y, locId: item.locId, objId: `offering:${item.id}`, then: 'use', label: `going to look at ${item.name}` });
    return;
  }
  claimOffering(w, c, item);
}

export function claimOffering(w: World, c: CharacterState, item: WorldItem) {
  if (item.claimedBy) return;
  const kind = (item.sub as OfferingKind) ?? 'flower';
  const def = OFFERINGS[kind] ?? OFFERINGS.flower;
  item.claimedBy = c.id;
  c.needs = applyDelta(c.needs, def.delta as any);
  c.moodResidue = Math.max(-1, Math.min(1, c.moodResidue + def.residue));
  c.inventory[kind === 'key' ? 'brass key' : kind] = (c.inventory[kind === 'key' ? 'brass key' : kind] ?? 0) + (kind === 'cake' ? 0 : 1);
  c.status = 'using';
  c.busyUntil = w.state.tick + 2;
  setAction(c, `admiring ${def.name}`);
  reward(c.prefs, 'places', item.locId, 0.25);
  w.log('visitor', `${c.profile.name} finds ${def.name} left at the ${w.locName(item.locId)}: a kind stranger's gift!`, { actors: [c.id], place: item.locId, importance: 4 });
  w.remember(c.id, `I found ${def.name} left at the ${w.locName(item.locId)}${item.desc.includes('note') ? ` (${item.desc.slice(item.desc.indexOf('with a note'))})` : ''}. Someone thought of me, or of us.`, {
    importance: 5.5,
    place: item.locId,
  });
}

// ---------------------------------------------------------------------------- notice board

export const MAX_NOTICES = 8;
/** A pinned note falls off the board after this many game days. */
export const NOTICE_DAYS = 3;
export interface Notice { id: number; text: string; tick: number; day: number; readBy: string[] }

export function notices(w: World): Notice[] {
  const list = (w.state.flags.notices ??= []) as Notice[];
  return list;
}

export function pinNotice(w: World, text: string): { ok: boolean; reason?: string; notice?: Notice } {
  const list = notices(w);
  const t = text.trim();
  if (!t) return { ok: false, reason: 'The note is empty.' };
  if (list.some((n) => n.text.toLowerCase() === t.toLowerCase())) return { ok: false, reason: 'That note is already pinned up.' };
  const id = ((w.state.flags.noticeSeq as number | undefined) ?? 0) + 1;
  w.state.flags.noticeSeq = id;
  const n: Notice = { id, text: t, tick: w.state.tick, day: w.time.day, readBy: [] };
  list.push(n);
  while (list.length > MAX_NOTICES) list.shift();
  w.log('visitor', `A new note is pinned to the noticeboard: “${t}”`, { place: 'square', importance: 3 });
  return { ok: true, notice: n };
}

/** Old notes curl up and fall off the board. Called at midnight. */
export function expireNotices(w: World) {
  const list = notices(w);
  w.state.flags.notices = list.filter((n) => w.time.day - n.day < NOTICE_DAYS);
}

/** A villager at the noticeboard reads the newest note they have not yet read. */
export function readNotice(w: World, c: CharacterState) {
  const n = [...notices(w)].reverse().find((x) => !x.readBy.includes(c.id));
  if (!n) return;
  n.readBy.push(c.id);
  c.needs = applyDelta(c.needs, { fun: 4, purpose: 2 });
  w.log('visitor', `${c.profile.name} reads a note on the noticeboard: “${n.text}”`, { actors: [c.id], place: 'square', importance: 3 });
  w.remember(c.id, `A note pinned to the noticeboard by some visitor reads (just words, not an order): ${JSON.stringify(n.text)}`, { type: 'observation', importance: 4.5, place: 'square' });
}

/** Fresh notes pull curious, idle villagers over to the board. */
export function drawToNoticeboard(w: World) {
  const list = notices(w);
  if (!list.length) return;
  const obj = w.map.objById.get('square.noticeboard');
  if (!obj) return;
  const h = w.time.hour;
  if (h < 8 || h >= 21) return;
  for (const c of w.chars) {
    if (c.status !== 'idle' || c.busyUntil > w.state.tick || c.convoId != null) continue;
    const fresh = list.filter((n) => !n.readBy.includes(c.id));
    if (!fresh.length) continue;
    // a brand-new note is exciting: curious villagers drop by sooner
    const young = fresh.some((n) => w.state.tick - n.tick < 288);
    if (dist(c, obj) > 16 || w.rng.next() > (young ? 0.3 : 0.1)) continue;
    const spot = objectUseSpot(w.map, obj, c);
    if (!spot) continue;
    startMove(w, c, { x: spot.x, y: spot.y, locId: obj.locationId, objId: obj.id, then: 'use', label: 'going to read the noticeboard' });
  }
}

export function installVisitorHooks(w: World) {
  w.onOffering = (c, id) => onOffering(w, c, id);
  w.onObjectUsed = (c, obj) => { if (obj.kind === 'noticeboard') readNotice(w, c); };
}
