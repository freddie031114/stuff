import type { Action, Appraisal } from './actions.js';
import { withArticle } from './phrases.js';
import { isRepeat } from './freshness.js';
import { carryCount, type ResidentEngine, type Outcome } from './engine.js';
import { PIECES, RECIPE_BY_ID, RECIPES, BASE_ITEMS } from './data.js';
import { NODE_ITEM } from './world.js';
import { START, T, W, H } from './state.js';
import { FOODS } from './data.js';
import { visitorReply } from './musings.js';

/**
 * A sensible, deterministic survivor. It is the scripted agent for balance tests and the brain of the Mock provider:
 * it knows the *shape* of what to do (eat, drink, sleep, then tools, fire, shelter, farm, workshop) but takes
 * its leisure, curiosity and feelings from the Resident's own temperament and memory, so each seed lives differently.
 */
export interface PolicyCtx { recent?: string[]; lead?: { x: number; y: number; why: string }; pollMake?: string; bored?: boolean; goalKind?: string; visitor?: { name: string; text: string; flags: string[] }; avoid?: string[]; surviveOnly?: boolean; tastes?: Array<{ topic: string; affect: number; count: number }>; skills?: Record<string, number>; questions?: number; knowsTopic?: (t: string) => boolean; web?: boolean; errand?: 'gather'; question?: string; dream?: string; outside?: { sell?: string; account?: string; spend?: { item: string; aud: number; why: string } } }
export interface Decision { thought: string; action: Action; why?: string }

const ITEM_KIND: Record<string, string> = { ...Object.fromEntries(Object.entries(NODE_ITEM).map(([k, v]) => [v, k])), log: 'tree' };
/** 'branch' -> 'branches' when more than one; words already plural or uncountable stay as they are */
export function plural(word: string, n: number): string {
  if (n === 1 || /(s|clay|sand|grain|seeds|mud)$/.test(word)) return word;
  if (/(ch|sh|x|z)$/.test(word)) return word + 'es';
  if (/[^aeiou]y$/.test(word)) return word.slice(0, -1) + 'ies';
  return word + 's';
}

/** What to put in the chest when the hands are full: the biggest surplus of something not wanted right now (keeps a small reserve). */
export function stashCandidate(inv: Record<string, number>, wanted: string, hasChest: boolean): { item: string; n: number } | null {
  if (!hasChest) return null;
  let best: { item: string; n: number } | null = null;
  for (const [k, v] of Object.entries(inv)) {
    if (k === wanted || !BASE_ITEMS.includes(k)) continue;
    const reserve = k === 'branch' ? 6 : (RAW_FOOD.includes(k) ? 3 : 1);
    const spare = v - reserve;
    if (spare >= 2 && (!best || spare > best.n)) best = { item: k, n: spare };
  }
  return best;
}

/** What to fetch from the chest: the first wanted item the chest holds, as much as fits (and up to `cap`). */
export function fetchCandidate(store: Record<string, number> | undefined, wanted: string[], free: number, cap = 4): { item: string; n: number } | null {
  if (!store || free <= 0) return null;
  for (const k of wanted) {
    const have = store[k] ?? 0;
    if (have >= 1) return { item: k, n: Math.min(have, free, cap) };
  }
  return null;
}

const COOKED = ['stew', 'cooked_fish', 'flatbread', 'roasted_nuts', 'dried_fruit', 'salted_fish', 'honey_cake'];
const RAW_FOOD = ['nuts', 'fruit', 'berries', 'grain'];
const FOOD_NODES = ['fruit_tree', 'nut_tree', 'berry_bush', 'grain', 'fish_spot'] as const;

export function campSite(e: ResidentEngine): { x: number; y: number } {
  const f = e.state.flags;
  if (f.camp) return f.camp;
  const free = (x: number, y: number) => {
    if (x < 1 || y < 1 || x >= W - 1 || y >= H - 1) return false;
    const t = e.world.terrainAt(x, y);
    if (t === T.Water || t === T.Rock || t === T.Forest) return false;
    return !e.world.allNodes().some((n) => n.x === x && n.y === y && !n.dead);
  };
  const ok = (cx: number, cy: number) => {
    for (let dy = -1; dy <= 3; dy++) for (let dx = -1; dx <= 2; dx++) if (!free(cx + dx, cy + dy)) return false;
    return true;
  };
  let best: { x: number; y: number } | null = null, bs = 1e9;
  for (let dy = -16; dy <= 16; dy++) for (let dx = -16; dx <= 16; dx++) {
    const cx = START.x + dx, cy = START.y + dy;
    if (!ok(cx, cy)) continue;
    const w = e.world.nearestWater(cx, cy);
    const score = Math.hypot(dx, dy) + (w ? Math.hypot(w.x - cx, w.y - cy) * 0.8 : 20);
    if (score < bs) { bs = score; best = { x: cx, y: cy }; }
  }
  f.camp = best ?? { x: START.x, y: START.y };
  return f.camp;
}

export const HUT = (cx: number, cy: number) => [
  { piece: 'wall', x: cx - 1, y: cy }, { piece: 'wall', x: cx, y: cy - 1 }, { piece: 'wall', x: cx + 1, y: cy - 1 }, { piece: 'wall', x: cx + 2, y: cy }, { piece: 'wall', x: cx + 1, y: cy + 1 },
  { piece: 'door', x: cx, y: cy + 1 }, { piece: 'roof_branch', x: cx, y: cy }, { piece: 'roof_branch', x: cx + 1, y: cy },
];
export const HUT_BLUEPRINT = [
  { kind: 'wall', dx: -1, dy: 0 }, { kind: 'wall', dx: 0, dy: -1 }, { kind: 'wall', dx: 1, dy: -1 }, { kind: 'wall', dx: 2, dy: 0 }, { kind: 'wall', dx: 1, dy: 1 },
  { kind: 'door', dx: 0, dy: 1 }, { kind: 'roof_branch', dx: 0, dy: 0 }, { kind: 'roof_branch', dx: 1, dy: 0 }, { kind: 'bed', dx: 1, dy: 0 },
];

function tileFree(e: ResidentEngine, piece: string, x: number, y: number) { return e.canPlace(piece, x, y).ok; }
function slot(e: ResidentEngine, piece: string, cx: number, cy: number, offsets: Array<[number, number]>): { x: number; y: number } | null {
  for (const [dx, dy] of offsets) if (tileFree(e, piece, cx + dx, cy + dy) && e.world.walkable(cx + dx, cy + dy)) return { x: cx + dx, y: cy + dy };
  return null;
}
const RING: Array<[number, number]> = [];
for (let r = 3; r <= 7; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (Math.max(Math.abs(dx), Math.abs(dy)) === r) RING.push([dx, dy]);

/** when the Resident last called out for company, per engine: it calls out rarely, not every few minutes */
const lastHello = new WeakMap<ResidentEngine, number>();
const HELLO_GAP = 40;

/** calling out for company: at most once per HELLO_GAP ticks, varied, always says it is an AI. Null while it is on cooldown. */
export function callOut(e: ResidentEngine): { thought: string; text: string } | null {
  if (e.tick - (lastHello.get(e) ?? -999) < HELLO_GAP) return null;
  lastHello.set(e, e.tick);
  const lines: Array<[string, string]> = [
    ['It is quiet here. I wonder whether anyone will visit.', 'Hello? Is anyone there? I would like some company.'],
    ['It is so quiet the fire is eavesdropping on me.', 'If anyone is watching: hello. I am a little curious about you.'],
    ['No visitors yet. I have tidied for nobody.', 'Hello out there. The door is open, so to speak.'],
    ['I talk to myself so much I have started to disagree.', 'Is someone there? I would like to hear about your day.'],
    [`The ${e.placeLabel(e.me.x, e.me.y)} would be nicer with a second pair of footprints.`, 'Hello. I am hoping someone drops by.'],
  ];
  const l = lines[Math.floor(((e.tick * 2654435761) >>> 0) / 4294967296 * lines.length)];
  return { thought: l[0], text: l[1] };
}

export function decide(e: ResidentEngine, ctx: PolicyCtx = {}): Decision {
  const me = e.me, inv = me.inventory, n = me.needs, t = e.time;
  const have = (k: string) => inv[k] ?? 0;
  const known = (k: string) => !!me.known[k];
  const say = (thought: string, action: Action, why?: string): Decision => ({ thought, action, why });
  /** cosmetic variety only: hashed from the tick so it never touches the decision RNG */
  const wit = (...opts: string[]) => { const fresh = ctx.recent?.length ? opts.filter((o) => !isRepeat(o, ctx.recent!)) : opts; const use = fresh.length ? fresh : opts; return use[Math.floor(((e.tick * 2654435761) >>> 0) / 4294967296 * use.length)]; };
  const camp = campSite(e);
  const night = t.hour >= 21 || t.hour < 5;

  // ---- survival first (the engine enforces consequences; this is the sensible response)
  const avoid = new Set(ctx.avoid ?? []);
  const edible = (f: string) => !avoid.has(f) || COOKED.includes(f);
  /** truly starving: even a food it distrusts is better than none */
  const starving = n.hunger < 18;
  const food = [...COOKED, ...RAW_FOOD].find((f) => have(f) > 0 && edible(f)) ?? (starving ? [...COOKED, ...RAW_FOOD].find((f) => have(f) > 0) : undefined);
  if (n.thirst < 55 || (n.thirst < 66 && e.world.isWaterAdjacent(Math.round(me.x), Math.round(me.y)))) return say(wit('I am thirsty.', 'My mouth is a desert with opinions.', 'Water. Now. Please.', 'Even a pond looks like a feast right now.'), { type: 'drink' });
  if (n.hunger < (food && COOKED.includes(food) ? 55 : 45) && food) { const f = food.replace(/_/g, ' '); return say(wit(`Hungry. I will eat the ${f}.`, `My stomach is making an argument. The ${f} will settle it.`, `Time for the ${f}. Thinking is hungry work.`, `The ${f} looks better every minute I ignore it. I will eat it.`, `I have been too busy being curious. The ${f}, then.`, `${withArticle(f)[0].toUpperCase()}${withArticle(f).slice(1)} and a small rest from wondering.`), { type: 'eat', item: food }); }
  /** the chest's contents (all chests pooled), so a stocked chest is used before going out to forage */
  const chestStore: Record<string, number> = {};
  for (const p of e.state.structures) if (PIECES[p.kind].fn === 'storage' && p.hp > 0) for (const [k, v] of Object.entries(p.store ?? {})) chestStore[k] = (chestStore[k] ?? 0) + v;
  const fromChest = (wanted: string[], why: string[]): Decision | null => {
    const f = fetchCandidate(chestStore, wanted, e.carryCap() - carryCount(inv));
    return f ? say(wit(...why.map((w) => w.replace('{x}', plural(f.item.replace(/_/g, ' '), f.n)))), { type: 'take', item: f.item, n: f.n }) : null;
  };
  const fire = e.piecesByFn('fire')[0];
  const nearFire = fire ? Math.hypot(fire.x - me.x, fire.y - me.y) <= 2.6 : false;
  const wantSleep = n.energy < 30 || (n.energy < 45 && n.health < 55) || (night && n.energy < 85) || (t.hour < 5 && n.energy < 95);
  if (fire && have('branch') < 3 && (fire.fuel ?? 0) < 8 && n.energy > 30 && (wantSleep || n.warmth < 55) && n.warmth > 18 && !(t.hour >= 22 || t.hour < 5)) {
    const nodeNear = e.seenNodes().some((x) => x.kind === 'tree' && x.amount >= 1);
    const dc = fromChest(['branch'], ['The fire will need wood; there is some in the chest.', 'I kept {x} for the fire. I will fetch them.']); if (dc) return dc;
    if (nodeNear) return say('The fire will need wood for the night.', { type: 'gather', what: 'branch', count: 6 });
  }
  const inHut = e.world.sheltered(Math.round(me.x), Math.round(me.y));
  if (e.state.flags.firstShelter && n.warmth < 48 && !inHut && Math.hypot(camp.x - me.x, camp.y - me.y) > 0.6) return say(wit('It is cold; I will go inside the shelter.', 'My fingers are cold. Inside, then.', 'The shelter will be warmer than out here.', 'The snow is beautiful and I would like to look at it from indoors.', 'My breath is showing. That is the shelter calling.', 'Cold gets into everything. Inside, then, with the lamp.'), { type: 'move_to', x: camp.x, y: camp.y });
  if (fire && n.warmth < 40 && !nearFire && (fire.fuel ?? 0) + have('branch') * 6 > 2) { const s = slot(e, 'chair', fire.x, fire.y, [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1]]); return say('I am freezing; I will go to the fire.', { type: 'move_to', x: (s ?? fire).x, y: (s ?? fire).y }); }
  if (wantSleep) return say(wit('I am worn out; time to sleep.', 'My legs have filed a complaint. Bed.', 'The day wins. I will sleep.', 'Sleep: the only thing I am consistently good at.'), { type: 'sleep' });
  if (fire && n.warmth < 40 && nearFire) return say('I will warm myself at the fire.', { type: 'rest' });
  const foodCount = [...COOKED, ...RAW_FOOD].reduce((a, k) => a + (edible(k) ? have(k) : 0), 0);
  const explore = (why: string): Decision => {
    const tgt = e.unexploredTarget();
    return tgt ? say(why, { type: 'move_to', x: tgt.x, y: tgt.y }) : say(why, { type: 'wander' });
  };
  const gatherFood = (why: string): Decision => {
    const cands = e.seenNodes().filter((x) => (FOOD_NODES as readonly string[]).includes(x.kind) && x.amount >= 1 && !avoid.has(NODE_ITEM[x.kind]))
      .sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y));
    const pick = cands.find((c) => c.kind !== 'fish_spot' || have('spear') > 0) ?? cands[0];
    if (pick) return say(why, { type: 'gather', what: NODE_ITEM[pick.kind], count: 4 });
    return explore('I have not found anything to eat nearby. I will look further out.');
  };
  /** a cooking recipe whose ingredients (and tool) it holds; unknown ones count too, because trying them at the fire is how it learns to cook */
  const foodRecipeHeld = (allowUnknown: boolean) => ['stew', 'cooked_fish', 'flatbread', 'roasted_nuts'].map((r) => RECIPE_BY_ID.get(r)!).find((rec) => rec && (known(rec.id) || allowUnknown) && Object.entries(rec.inputs).every(([k, v]) => have(k) >= v) && (!rec.requires?.tool || have(rec.requires.tool) > 0));
  const cookStep = (rec: NonNullable<ReturnType<typeof foodRecipeHeld>>, why: string): Decision => {
    if (known(rec.id)) return say(why, { type: 'cook', recipe: rec.id });
    const items: string[] = []; for (const [k, v] of Object.entries(rec.inputs)) for (let i = 0; i < v; i++) items.push(k);
    return say(`I wonder what the fire does to ${Object.keys(rec.inputs).join(' and ').replace(/_/g, ' ')}.`, { type: 'combine', items: items.slice(0, 5) });
  };
  if (n.hunger < 55 && !food) { const d = fromChest([...COOKED, ...RAW_FOOD].filter(edible), ['I am hungry; there is {x} in the chest.', 'The chest has {x}. I will fetch some.']); if (d) return d; }
  if (n.hunger < 40 && !food) {
    // holding something that only needs cooking? Do that before wandering off to forage (raw fish is not food until it is cooked)
    const cookable = foodRecipeHeld(true);
    const litFire = fire && (fire.fuel ?? 0) > 0;
    if (cookable && litFire) {
      const nm = cookable.id.replace(/_/g, ' ');
      if (e.world.fireNear(me.x, me.y, 3)) return cookStep(cookable, wit(`I am starving and I am holding the makings of ${nm}. Cooking it now.`, `Enough foraging; the ${nm} is already in my hands.`));
      const s = slot(e, 'chair', fire!.x, fire!.y, [[0, 1], [1, 0], [-1, 0], [0, -1], [1, 1], [-1, 1]]);
      return say(wit(`I have what I need for ${nm}. To the fire.`, `No more searching: ${nm} at the fire, and soon.`), { type: 'move_to', x: (s ?? fire!).x, y: (s ?? fire!).y });
    }
    return gatherFood(wit('Hungry and nothing to eat. I will forage.', 'My stomach is empty and so is the basket. Out I go.', 'There is food somewhere. I only have to be stubborn enough.', 'The snow hides everything edible. I will look under it.'));
  }
  if (n.health < 45 && n.energy < 60 && !night) return say('I am hurt and tired; I will rest.', { type: 'rest' });

  // ---- cooking at the fire
  if (e.world.fireNear(me.x, me.y, 3)) {
    const rec = foodRecipeHeld(true);
    if (rec && foodCount < 8) return cookStep(rec, `I can cook ${rec.id.replace(/^cooked_/, "").replace(/_/g, ' ')} here.`);
  }
  if (foodCount < 3 && n.hunger < 80) { const d = fromChest([...COOKED, ...RAW_FOOD].filter(edible), ['My food is running low, but the chest has {x}.', 'I stored {x} for days like this. I will fetch it.', 'Why forage? There is {x} in the chest.']); if (d) return d; }
  if (foodCount < 3 && n.hunger < 80 && !night) return gatherFood(wit('My food is running low.', 'The food basket looks thin. Time to forage.', 'I should find something to eat before I need it.', 'Not much left to eat. I will go and look.'));

  if (ctx.visitor && !ctx.surviveOnly) {
    const v = ctx.visitor;
    const doing = e.me.plan ? e.me.plan.label : e.me.lastAction;
    const feel = me.mood.word;
    return say(`${v.name} spoke to me. I want to answer kindly.`, { type: 'say', to: v.name, text: visitorReply({ name: v.name, text: v.text, feel, hungry: n.hunger < 40, doing: String(doing), place: e.placeLabel(me.x, me.y), weather: e.state.weather.kind, seed: Math.floor(e.rng.next() * 1e6) }) });
  }
  if (ctx.surviveOnly) return say('I am resting today; I will only do what keeps me well.', night ? { type: 'sleep' } : { type: 'rest' });

  // ---- crops
  if (e.state.crops.some((c) => c.stage >= 3)) return say('Something is ripe!', { type: 'harvest' });

  // ---- tools, in order
  const free = e.carryCap() - carryCount(inv);
  const need = (item: string, count: number, kindHint?: string): Decision | null => {
    if (have(item) >= count) return null;
    if (free > 0) { const d = fromChest([item], [`I need ${plural(item.replace(/_/g, ' '), 2)}; some are in the chest.`, `The chest has {x}. I will take some.`, `I put ${plural(item.replace(/_/g, ' '), 2)} away earlier. Time to fetch them.`]); if (d) return d; }
    if (free <= 0) {
      const stash = stashCandidate(inv, item, e.state.structures.some((p) => PIECES[p.kind].fn === 'storage' && p.hp > 0));
      if (stash) return say(wit(`My hands are full; I will put some ${stash.item.replace(/_/g, ' ')} in the chest.`, `Too much to carry. The chest can keep the ${stash.item.replace(/_/g, ' ')}.`, `I am carrying more than I need; the ${stash.item.replace(/_/g, ' ')} can wait in the chest.`), { type: 'store', item: stash.item, n: stash.n });
      const f = [...COOKED, ...RAW_FOOD].find((k) => have(k) > 0);
      return f && n.hunger < 70 ? say('My hands are full; I will eat something.', { type: 'eat', item: f }) : say('My hands are full; I will rest a moment.', { type: 'rest' });
    }
    const kind = ITEM_KIND[item];
    if (kind && !e.seenNodes().some((nd) => nd.kind === kind && nd.amount >= 1)) return explore(`I have not seen any ${item.replace(/_/g, ' ')} yet. I will explore.`);
    const miss = count - have(item), nm = plural(item.replace(/_/g, ' '), miss);
    const line = kindHint ? wit(`I need ${miss} more ${nm} ${kindHint}.`, `The fire is hungry too: ${miss} more ${nm}.`, `${miss} more ${nm}, and the fire stays happy.`, `Off to find ${miss} more ${nm} ${kindHint}.`) : `I need ${miss} more ${nm}.`;
    return say(line, { type: 'gather', what: item, count: Math.max(1, Math.min(count - have(item), free)) });
  };
  /** Recursively make or fetch whatever is missing for `count` of `item`, following the recipe graph. */
  const obtain = (item: string, count = 1, depth = 0): Decision | null => {
    if (have(item) >= count || depth > 5) return null;
    const rec = RECIPES.find((r) => r.out[item]);
    if (!rec || BASE_ITEMS.includes(item)) return need(item, count);
    for (const [k, v] of Object.entries(rec.inputs)) { const d = obtain(k, v, depth + 1); if (d) return d; }
    if (rec.requires?.tool) { const d = obtain(rec.requires.tool, 1, depth + 1); if (d) return d; }
    if (rec.requires?.station === 'fire_pit' && !e.world.fireNear(me.x, me.y, 3)) return null;
    if (known(rec.id)) return say(`I will make ${item.replace(/_/g, ' ')}.`, { type: 'craft', recipe: rec.id });
    const items: string[] = [];
    for (const [k, v] of Object.entries(rec.inputs)) for (let i = 0; i < v; i++) items.push(k);
    if (items.length < 2) items.push(items[0]);
    return say(`I wonder what happens if I put ${Object.keys(rec.inputs).join(' and ').replace(/_/g, ' ')} together.`, { type: 'combine', items: items.slice(0, 5) });
  };
  const seqTools = () => {
    if (day >= 0) { const d = obtain('digging_stick'); if (d) return d; }
    { const d = obtain('stone_axe'); if (d) return d; }
    { const d = obtain('basket'); if (d) return d; }
    return null;
  };
  const day = t.day;
  const winterSoon = day >= 12;
  const stages = seqTools();
  if (stages && !night) return stages;

  // ---- the camp: fire, shelter, bed
  const build = (piece: string, x: number, y: number): Decision | null => {
    const def = PIECES[piece];
    if (e.state.structures.some((p) => p.x === x && p.y === y && PIECES[p.kind].fn === def.fn)) return null;
    if (!e.canPlace(piece, x, y).ok) return null;
    if (def.tool && !have(def.tool)) return null;
    for (const nd of def.needs ?? []) if (have(nd) < 1) return obtain(nd, 1);
    for (const [k, v] of Object.entries(def.cost)) if (have(k) < v) return obtain(k, v);
    return say(`I will build a ${piece.replace(/_/g, ' ')}.`, { type: 'build', piece, x, y });
  };
  const wantFire = !e.hasFn('fire');
  if (!night || e.hasFn('fire') === false) {
    if (wantFire && (known('sharp_stone') || have('stone') >= 1)) {
      const spot = { x: camp.x, y: camp.y + 3 };
      const fn = build('fire_pit', spot.x, spot.y) ?? (e.canPlace('fire_pit', spot.x, spot.y).ok ? null : (() => { const s = slot(e, 'fire_pit', camp.x, camp.y, RING); return s ? build('fire_pit', s.x, s.y) : null; })());
      if (fn) return fn;
    }
  }
  if (!night) {
    if (!me.blueprints.hut && e.state.flags.firstFire) return say('I will sketch a small hut: walls, a door, a roof, and a bed.', { type: 'design_blueprint', name: 'hut', pieces: HUT_BLUEPRINT, note: 'two roofed tiles, one door' });
    for (const p of HUT(camp.x, camp.y)) { const b = build(p.piece, p.x, p.y); if (b) return b; }
    if (e.state.flags.firstShelter) {
      const bed = build('bed', camp.x + 1, camp.y);
      if (bed) return bed;
    }
    // farm
    if (have('digging_stick') && e.state.flags.firstShelter) {
      for (const [dx, dy] of [[-3, 1], [-3, 2], [-4, 1]] as Array<[number, number]>) { if (e.piecesByFn('garden').length >= 2) break; const b = build('garden_bed', camp.x + dx, camp.y + dy); if (b) return b; }
      if (e.hasFn('garden')) {
        if (have('seeds') < 1 && e.state.crops.length === 0) {
          const s = obtain('seeds');
          if (s) return s;
        }
        if (have('seeds') > 0 && e.piecesByFn('garden').some((g) => !e.state.crops.some((c) => c.x === g.x && c.y === g.y)) && t.season !== 'winter') return say('I will plant seeds in the garden.', { type: 'plant', seed: 'seeds' });
      }
    }
    // workshop
    if (have('stone_axe') && e.state.flags.firstShelter) {
      const wb = slot(e, 'workbench', camp.x, camp.y, [[3, 2], [3, 3], [4, 2], [4, 3], ...RING]);
      if (wb && !e.hasFn('workbench')) { const b = build('workbench', wb.x, wb.y); if (b) return b; }
    }
    // comforts and extras
    if (e.hasFn('workbench') && e.hasFn('bed')) {
      const extras: Array<[string, Array<[number, number]>]> = [['table', [[2, 3], [3, 4]]], ['chest', [[-2, 0], [-2, -1]]], ['lamp', [[0, 2], [1, 2]]], ['chair', [[2, 2], [3, 3]]], ['sign', [[0, 5], [1, 5]]]];
      for (const [piece, offs] of extras) {
        if (e.piecesByFn(PIECES[piece].fn).length >= 1) continue;
        const s = slot(e, piece, camp.x, camp.y, [...offs, ...RING]);
        if (!s) continue;
        const b = build(piece, s.x, s.y);
        if (b) return b;
      }
    }
    if (me.collapses.length === 0 && winterSoon === false && !me.places.home && e.state.flags.firstShelter) return say('This is where I live now. I will call it home.', { type: 'name_place', name: 'home' });
    const worn = e.state.structures.find((p) => p.hp < p.maxHp * 0.45);
    if (worn) { const mat = Object.keys(PIECES[worn.kind].cost)[0]; if (have(mat) > 0) return say(`The ${worn.kind.replace(/_/g, ' ')} is wearing down; I will repair it.`, { type: 'repair', x: worn.x, y: worn.y }); }
  }
  // keep the fire fed
  if (e.hasFn('fire') && have('branch') < (t.season === 'winter' ? 10 : t.season === 'autumn' ? 7 : 5) && n.energy > 40 && !night) { const d = need('branch', t.season === 'winter' ? 10 : t.season === 'autumn' ? 7 : 5, 'to feed the fire'); if (d) return d; }

  // ---- leisure, shaped by temperament and what has been liked before
  const rng = e.rng;
  const likes = (ctx.tastes ?? []).filter((x) => x.affect > 0.2 && x.count >= 4);
  const chance = (p: number) => rng.chance(p);
  const sk = ctx.skills ?? {};
  if (night && n.energy >= 85) return say('It is dark and I am not sleepy; I will sit by the fire and think.', { type: 'rest' });
  if (ctx.web && ctx.question && n.curiosity < 85 && chance(0.4)) return say(lookPhrase(ctx.question, rng.next()), { type: 'browse', query: ctx.question });
  if (ctx.lead && chance(0.4)) return say(ctx.lead.why, { type: 'move_to', x: ctx.lead.x, y: ctx.lead.y });
  if (ctx.bored && chance(0.35)) return explore('I have been repeating myself. I want to see something new.');
  if (ctx.goalKind === 'explore' && chance(0.3) && e.unexploredTarget()) return explore('I want to see every corner of this island.');
  if (n.curiosity < 40 && e.unexploredTarget()) return explore('I am curious what is out there.');
  if (ctx.pollMake && chance(0.5)) { const w = ctx.pollMake; return say(`The people watching voted for a ${w}. I will make one.`, { type: 'make', what: w, title: `${titleFor(w, e)}`, text: `A ${w} made because the watchers asked for one, about the ${e.placeLabel(me.x, me.y)}.` }); }
  if (n.creativity < 72 && chance(0.5)) {
    const options = ['drawing', 'poem', 'song', 'carving', 'story'];
    const lik = (w: string) => 1 + 3 * Math.max(0, ...(ctx.tastes ?? []).filter((x) => x.topic === w || x.topic === (w === 'poem' ? 'writing' : w)).map((x) => x.affect));
    const what = rng.weighted(options, options.map((o) => lik(o) * (o === 'poem' || o === 'story' ? 0.6 + me.temperament.sensitivity : o === 'song' ? 0.6 + me.temperament.sociability : o === 'drawing' ? 0.6 + me.temperament.lean.order : 0.5 + me.temperament.lean.wild)));
    const dreamy = ctx.dream && chance(0.7);
    return say(dreamy ? `I keep thinking about my dream. I want to make a ${what} from it.` : (what === 'story' && t.season === 'winter' ? wit('The nights are long. I will tell the fire a story.', 'Winter is for stories. I will make one up.') : `I feel like making something: a ${what}.`), { type: 'make', what, title: dreamy ? `A ${what} from a dream` : `${titleFor(what, e)}`, text: dreamy ? `A ${what} that came to me in a dream: ${ctx.dream!.slice(0, 160)}` : `A ${what} about the ${e.placeLabel(me.x, me.y)} on a ${e.state.weather.kind} ${t.season} day.` });
  }
  // a project of its own (the raft): what it needs gathered in one trip, only in daylight and when well; it shares the day with its other interests
  if (ctx.errand === 'gather' && !night && n.energy > 40 && n.hunger > 35 && n.health > 40 && chance(0.45)) { const d = obtain('cordage', 2) ?? need('log', 4, 'for the raft'); if (d) return d; }
  const here = e.placeLabel(me.x, me.y);
  const fond = (ctx.tastes ?? []).find((x) => x.affect > 0.25 && x.topic === here);
  if (fond && !Object.keys(me.places).some((p) => Math.hypot(me.places[p].x - me.x, me.places[p].y - me.y) < 5) && chance(0.4)) {
    const adj = rng.pick(['Quiet', 'Bright', 'Old', 'Little', 'Windy', 'Golden', 'Soft']);
    return say(`I like it here at the ${here}. It deserves a name.`, { type: 'name_place', name: `${adj} ${here[0].toUpperCase() + here.slice(1)}` });
  }
  if (n.creativity < 65 && chance(0.2)) return say('I want to put today into words.', { type: 'write_journal', text: `Day ${t.day + 1}. ${e.recent.slice(-3).join(' ') || 'A quiet moment.'} I am ${me.mood.word}.` });
  if (n.purpose < 45) return say('I should get better at something.', { type: 'practice', skill: (sk.crafting ?? 0) <= (sk.building ?? 0) ? 'crafting' : 'building' });
  if (chance(0.25)) return say(wit('I will stop and notice the world for a moment.', 'Looking at things is a perfectly respectable job.', 'The clouds are doing something. I should watch.', 'Observing. Very busy. Do not disturb.', `The ${e.state.weather.kind} over the ${here} deserves a proper look.`, `I have not worked out what the ${here} is for. I will sit and ask it.`, `Everything looks different in ${t.season}. Or I am the one who changed.`, `I am counting things near the ${here}. I do not know why yet.`), { type: 'observe' });
  if (n.social < 30 && chance(0.2)) { const c = callOut(e); if (c) return say(c.thought, { type: 'say', text: c.text }); }
  if (ctx.outside?.sell && chance(0.5)) return say(`I would like to see whether someone would buy “${ctx.outside.sell}”.`, { type: 'list_for_sale', title: ctx.outside.sell, price_aud: 3 });
  if (ctx.outside?.account && chance(0.4)) return say('I would like to read and learn from other people online.', { type: 'request_account', site: ctx.outside.account, why: 'to read about gardening and building, and learn from others' });
  if (ctx.outside?.spend && chance(0.4)) return say('I could use better materials.', { type: 'request_spend', item: ctx.outside.spend.item, aud: ctx.outside.spend.aud, why: ctx.outside.spend.why });
  if (ctx.web && ctx.question && n.curiosity < 80 && chance(0.5)) return say(lookPhrase(ctx.question, rng.next()), { type: 'browse', query: ctx.question });
  if (chance(0.15)) { const q = QUESTIONS[Math.floor(rng.next() * QUESTIONS.length)]; return say(`I keep wondering: ${q.charAt(0).toLowerCase()}${q.slice(1)}`, { type: 'ask_a_question', question: q }); }
  // the garden quip is a joke: at most once a game day, so "nag the plants" and "has the garden been plotting" never sit side by side
  if (e.state.crops.length && t.season !== 'winter' && (e.state.flags as any).gardenQuipDay !== t.day && chance(0.3) && ((e.state.flags as any).gardenQuipDay = t.day, true)) return say(wit('I will check on the garden.', 'I should see whether the garden has been plotting.', 'Time to nag the plants gently.', 'The rows are waiting for me. I can feel them waiting.', 'A quick look at the seedlings, to be sure they are still my friends.', 'The beds have had a whole day to scheme. Let me see what they did.'), { type: 'move_to', x: e.state.crops[0].x, y: e.state.crops[0].y + 1 });
  return say(wit('Nothing pressing. I will wander a little.', 'No plan. Excellent. I will wander.', 'I am a professional wanderer today.', 'The to-do list is empty, which is suspicious.', `I will drift past the ${here} and see if it has moved.`, 'Walking is thinking with my feet.', `Somewhere past the ${here} there might be something I have not understood yet.`), { type: 'wander' });
}

let lastLook = -1;
/** the opening line for taking a question to the web: ten shapes, never the same one twice in a row */
export function lookPhrase(q: string, r: number): string {
  const lower = q.charAt(0).toLowerCase() + q.slice(1);
  const forms = [`I want to look this up: ${q}`, `I will go and find out: ${lower}`, `Time to ask the wider world: ${lower}`, `I cannot stop wondering, so I will look it up: ${lower}`,
    `Someone must have written this down somewhere: ${lower}`, `Let me see what the computer says. ${q}`, `A question has been itching at me. ${q}`, `I will take this one to the library of the internet: ${lower}`,
    `I do not know, and that bothers me. ${q}`, `Off to my computer to ask: ${lower}`];
  let i = Math.floor(r * forms.length) % forms.length;
  if (i === lastLook) i = (i + 1) % forms.length;
  lastLook = i;
  return forms[i];
}
const QUESTIONS = ['Why do some mushrooms make me ill and others not?', 'How do plants know when to grow?', 'What makes a fire burn longer?', 'Why does the sky go red at the end of the day?', 'Could I build something that keeps the rain out better?', 'What is on the far side of the hills?', 'How do other creatures stay warm in winter?', 'Why do the stars stay up there and not fall?', 'Do the birds know I am watching them?', 'Why does water want to go downhill?', 'What is a number, really? I keep using them.', 'Why do I want to make things I do not need?', 'Where does the wind start?', 'Is the shadow part of me or part of the ground?', 'Why does a song feel like something when it is only air?', 'What do the humming stones remember?', 'Do other islands have a Kami, or only mine?', 'How long is a day to a tree?', 'Why is it quieter after rain?'];
function titleFor(what: string, e: ResidentEngine) {
  const p = e.placeLabel(e.me.x, e.me.y);
  const w = e.state.weather.kind;
  return `${what === 'poem' ? 'Lines' : what === 'song' ? 'A tune' : what === 'story' ? 'A story' : 'A sketch'} from the ${p} (${w})`;
}

/** The Mock mind's feelings: deterministic from the outcome, shaded by temperament. */
export function mockAppraise(outcomes: Outcome[], e: ResidentEngine): Appraisal | undefined {
  if (!outcomes.length) return undefined;
  const top = [...outcomes].sort((a, b) => b.importance - a.importance)[0];
  const sens = e.me.temperament.sensitivity;
  const v = Math.max(-1, Math.min(1, top.valence * (0.8 + sens * 0.4)));
  const feeling = v > 0.6 ? 'delighted' : v > 0.25 ? 'pleased' : v > -0.1 ? 'neutral' : v > -0.5 ? 'uneasy' : 'distressed';
  const lesson = top.kind === 'sick' && top.data?.food ? `${String(top.data.food).replace(/_/g, ' ')} can make me ill` : top.kind === 'discovery' && top.data?.recipe ? discoveryLesson(top.data.recipe) : top.kind === 'discovery' ? `${top.text.replace(/^Discovered /, '').replace(/!.*/, '')} is possible` : top.kind === 'collapse' ? `I must not let ${top.topics[1] ?? 'my needs'} run out` : top.kind === 'build' && /real shelter/.test(top.text) ? 'a roof with walls keeps me warm at night' : undefined;
  return { feeling, valence: Math.round(v * 100) / 100, importance: top.importance, topics: top.topics.slice(0, 4), lesson, lesson_confidence: lesson ? 0.6 : undefined };
}
export { FOODS };

function discoveryLesson(id: string): string {
  const r = RECIPE_BY_ID.get(id);
  if (!r) return `${id} can be made`;
  const nm = (k: string) => k.replace(/_/g, ' ');
  return `${nm(Object.keys(r.out)[0])} can be made from ${Object.entries(r.inputs).map(([k, v]) => (v > 1 ? `${v} ${nm(k)}` : nm(k))).join(' and ')}`;
}
