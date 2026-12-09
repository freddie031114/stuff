import type { ObjectDef } from '@town/shared';
import type { World } from './world.js';
import type { CharacterState } from './state.js';
import type { WorldItem } from './types2.js';
import { locationSpots } from '../world/map.js';
import { adjustRel } from '../agent/relationships.js';
import { recordGoalEvent } from './goals.js';

/**
 * Persistent things the villagers make: Odd's inventions, Juniper's books, Pip's pumpkins, Mira's recipe cards, Bea's trophy fish.
 * Effort accumulates from working and using the right objects; when it passes a threshold the thing appears in the world (3D) and stays.
 */
interface Maker {
  sub: string;
  place: string;
  /** object kinds whose use counts as effort (x4) */
  objects: string[];
  /** effort per working tick at `place` */
  workEffort: number;
  threshold: number;
  max: number;
}

const MAKERS: Record<string, Maker> = {
  odd: { sub: 'invention', place: 'workshop', objects: ['workbench', 'anvil', 'forge'], workEffort: 1, threshold: 150, max: 8 },
  juniper: { sub: 'book', place: 'library', objects: ['desk', 'bookshelf', 'armchair', 'catalog'], workEffort: 0.6, threshold: 180, max: 8 },
  pip: { sub: 'pumpkin', place: 'park', objects: ['flowerbed'], workEffort: 1, threshold: 300, max: 3 },
  mira: { sub: 'recipe', place: 'cafe', objects: ['stove', 'counter'], workEffort: 0.5, threshold: 260, max: 4 },
};

const BY_JOB: Record<string, string> = { workshop: 'invention', library: 'book', park: 'pumpkin', cafe: 'recipe' };

function makerFor(c: CharacterState): Maker | null {
  if (MAKERS[c.id]) return MAKERS[c.id];
  const sub = c.profile.job ? BY_JOB[c.profile.job.location] : undefined;
  if (!sub) return null;
  const base = Object.values(MAKERS).find((m) => m.sub === sub)!;
  return { ...base, max: 4 };
}

const progress = (w: World) => (w.state.flags.craftEffort ??= {}) as Record<string, number>;

export function onCraftEvent(w: World, c: CharacterState, kind: 'worked' | 'used', place: string | null, objKind?: string) {
  const m = makerFor(c);
  if (!m) return;
  const p = progress(w);
  let e = 0;
  if (kind === 'worked' && place === m.place) e = m.workEffort;
  if (kind === 'used' && objKind && m.objects.includes(objKind)) e = 4;
  if (!e) return;
  p[c.id] = (p[c.id] ?? 0) + e;
  if (p[c.id] >= m.threshold) {
    const made = w.state.items.filter((i) => i.kind === 'creation' && i.creator === c.id && i.sub === m.sub).length + ((w.state.flags.craftArchived as Record<string, number> | undefined)?.[c.id] ?? 0);
    const cap = m.sub === 'pumpkin' && made >= 12;
    p[c.id] = 0;
    if (!cap) makeThing(w, c, m);
  }
  // Bea fishes at the dock
  if (kind === 'used' && c.id === 'bea' && objKind === 'dock' && !(w.state.flags.beaFish as boolean) && w.rng.chance(0.1)) {
    w.state.flags.beaFish = true;
    catchFish(w, c);
  }
}

// ---------------------------------------------------------------------------- names

const ODD_FIRST = { name: 'The Self-Stirring Soup Spoon', desc: 'It stirs. Mostly in the right direction. Odd is calling it a triumph.' };
const INV_ADJ = ['Automatic', 'Self-Winding', 'Whistling', 'Reversible', 'Pocket-Sized', 'Moderately Reliable', 'Clockwork', 'Silent-ish'];
const INV_NOUN = ['Kettle', 'Umbrella', 'Toast Catcher', 'Reading Lamp', 'Weathervane', 'Page-Turner', 'Bird Feeder', 'Tea Cosy', 'Door Bell', 'Sock Sorter'];
const INV_DESC = ['It hums when nobody is looking.', 'Dolores the anvil has opinions about it.', 'It works, in the sense that it does something.', 'It clicks reassuringly and will not be explained.', 'Remarkably, it has not yet exploded.'];

const BOOK_A = ['Quiet', 'Overdue', 'Borrowed', 'Folded', 'Unfinished', 'Rainy', 'Hidden', 'Gentle'];
const BOOK_N = ['Almanac', 'Poems', 'Letters', 'Atlas of Small Things', 'Field Guide to Neighbours', 'Cookbook for One', 'Ledger of Lost Umbrellas', 'Tales'];
const BOOK_DESC = ['Written in the margins, after closing time.', 'Juniper insists it is only a draft.', 'It smells faintly of tea and ink.', 'Shelved under "Misc.", defiantly.'];

const PUMP_NAMES = ['Gordon', 'Madame Gourd', 'The Great Orange One', 'Sir Squash', 'Pumpkin Prime', 'Duchess'];

function pick<T>(w: World, xs: T[]): T {
  return w.rng.pick(xs);
}

function freshName(w: World, gen: () => string): string {
  const taken = new Set(w.state.items.map((i) => i.name));
  for (let i = 0; i < 12; i++) {
    const n = gen();
    if (!taken.has(n)) return n;
  }
  return `${gen()} No. ${w.state.nextItemId}`;
}

function describe(w: World, c: CharacterState, m: Maker): { name: string; desc: string } {
  const have = w.state.items.filter((i) => i.creator === c.id && i.sub === m.sub).length + ((w.state.flags.craftArchived as Record<string, number> | undefined)?.[c.id] ?? 0);
  switch (m.sub) {
    case 'invention':
      if (c.id === 'odd' && have === 0) return ODD_FIRST;
      return { name: freshName(w, () => `The ${pick(w, INV_ADJ)} ${pick(w, INV_NOUN)}`), desc: pick(w, INV_DESC) };
    case 'book':
      return { name: freshName(w, () => `The ${pick(w, BOOK_A)} ${pick(w, BOOK_N)}`), desc: pick(w, BOOK_DESC) };
    case 'pumpkin':
      return { name: freshName(w, () => `${pick(w, PUMP_NAMES)} the giant pumpkin`), desc: 'Pip talks to it every morning. It has not replied yet.' };
    case 'recipe':
      return { name: freshName(w, () => `${c.profile.name}'s ${pick(w, ['gingerbread', 'plum cake', 'barley soup', 'honey scones', 'cardamom buns', 'rhubarb crumble'])} recipe card`), desc: 'Written out neatly, with a coffee ring on the corner.' };
    default:
      return { name: `A ${m.sub} by ${c.profile.name}`, desc: 'Handmade.' };
  }
}

// ---------------------------------------------------------------------------- placement

export function freeSpot(w: World, locId: string, avoid: Array<{ x: number; y: number }> = []): { x: number; y: number } | null {
  const objs = w.map.objects.filter((o) => o.locationId === locId);
  const occupied = (x: number, y: number) =>
    objs.some((o: ObjectDef) => x >= o.x && x < o.x + (o.w ?? 1) && y >= o.y && y < o.y + (o.h ?? 1)) ||
    w.state.items.some((i) => i.x === x && i.y === y) ||
    avoid.some((a) => a.x === x && a.y === y);
  const spots = locationSpots(w.map, locId).filter((s) => !occupied(s.x, s.y));
  if (!spots.length) return null;
  // prefer spots next to something (an object or edge) so things sit on shelves/benches rather than mid-floor
  const near = spots.filter((s) => objs.some((o) => Math.abs(o.x - s.x) <= 1 && Math.abs(o.y - s.y) <= 1));
  return w.rng.pick(near.length > 2 ? near : spots);
}

export function addCreation(w: World, item: Omit<WorldItem, 'id' | 'tick' | 'claimedBy' | 'kind'>): WorldItem | null {
  return addItem(w, { ...item, kind: 'creation' });
}

function addItem(w: World, item: Omit<WorldItem, 'id' | 'tick' | 'claimedBy'>): WorldItem | null {
  const it: WorldItem = { ...item, id: w.state.nextItemId++, tick: w.state.tick, claimedBy: null };
  // keep the world tidy: oldest creation of this maker leaves for the "attic"
  const mine = w.state.items.filter((i) => i.kind === 'creation' && i.creator === item.creator && i.sub === item.sub);
  const cap = item.sub === 'pumpkin' ? 3 : 8;
  if (mine.length >= cap) {
    const old = mine[0];
    w.state.items.splice(w.state.items.indexOf(old), 1);
    const arch = (w.state.flags.craftArchived ??= {}) as Record<string, number>;
    arch[item.creator!] = (arch[item.creator!] ?? 0) + 1;
    (w.state.flags.attic ??= [] as string[]).push(`${old.name} (${old.creator})`);
  }
  w.state.items.push(it);
  return it;
}

// ---------------------------------------------------------------------------- creation

function makeThing(w: World, c: CharacterState, m: Maker) {
  const spot = freeSpot(w, m.place);
  if (!spot) return;
  const { name, desc } = describe(w, c, m);
  const it = addItem(w, { kind: 'creation', name, desc, locId: m.place, x: spot.x, y: spot.y, creator: c.id, sub: m.sub });
  if (!it) return;
  const place = w.locName(m.place);
  const verb = m.sub === 'book' ? 'finished writing' : m.sub === 'pumpkin' ? 'harvested' : m.sub === 'recipe' ? 'wrote down' : 'finished building';
  w.log('craft', `${c.profile.name} ${verb} “${name}” at the ${place}. ${desc}`, { actors: [c.id], place: m.place, importance: 6 });
  w.addTimeline('craft', `${c.profile.name} made something`, `${verb} “${name}”`, [c.id]);
  w.remember(c.id, `I ${verb} “${name}”. ${desc}`, { importance: 8, place: m.place });
  c.needs.purpose = Math.min(100, c.needs.purpose + 20);
  c.moodResidue = Math.min(1, c.moodResidue + 0.3);
  recordGoalEvent(w, 'created', { who: c.id, sub: m.sub, name });
}

function catchFish(w: World, c: CharacterState) {
  const spot = freeSpot(w, 'pond');
  if (!spot) return;
  const name = 'A very small fish, mounted';
  addItem(w, { kind: 'creation', name, desc: "Bea's first catch from the pond. She has told the story of it eleven times.", locId: 'pond', x: spot.x, y: spot.y, creator: c.id, sub: 'trophy' });
  w.log('craft', `Bea caught a fish in the pond at last! She has mounted it on a plank by the dock.`, { actors: [c.id], place: 'pond', importance: 6.5 });
  w.addTimeline('craft', 'Bea caught a fish', 'After many patient hours at the dock, Bea caught one (1) fish.', [c.id]);
  w.remember(c.id, 'I finally caught a fish in the pond. A small one, but mine.', { importance: 9, place: 'pond' });
  c.moodResidue = Math.min(1, c.moodResidue + 0.4);
  recordGoalEvent(w, 'caught_fish', { who: c.id });
}

/** Everyone who walks past a creation for the first time notices it (and thinks a little more of its maker). */
export function perceiveCreations(w: World) {
  const items = w.state.items.filter((i) => i.kind === 'creation');
  if (!items.length) return;
  for (const c of w.chars) {
    if (c.status === 'sleeping' || c.status === 'walking') continue;
    for (const it of items) {
      const key = `item:${it.id}`;
      if (c.seen[key] !== undefined) continue;
      if (Math.hypot(c.x - it.x, c.y - it.y) > 5 || !w.canSee(c, it)) continue;
      c.seen[key] = w.state.tick;
      if (it.creator === c.id) continue;
      const by = it.creator ? w.name(it.creator) : 'someone';
      w.remember(c.id, `I noticed “${it.name}” at the ${w.locName(it.locId)}, made by ${by}. ${it.desc}`, { importance: 3.5, people: it.creator ? [it.creator] : [], place: it.locId });
      if (it.creator) adjustRel(w.state.rels, c.id, it.creator, { affinity: 1.2, familiarity: 0.5 }, w.state.tick);
    }
  }
}
