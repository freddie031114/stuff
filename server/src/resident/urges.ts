import type { Resident } from './resident.js';
import { Rng, hashString } from '../util/rng.js';
import { VERBS, type Verb } from './worldverbs.js';

/**
 * Urges: the wider world (venture verbs) and its habit of inventing used to happen only when the model chose them, so on a quiet free-tier day
 * (the model resting or foggy) the world offered no adventure at all: one new country in six days, no inventions. An urge is the Resident's own
 * itch to try something: no model turn, only small, recoverable things from the same verbs and the same validated inventing the model uses.
 * Everything still goes through `WorldVerbs.do` and `Inventions.invent` (their daily caps, screens and walls apply unchanged).
 */
const MAX_URGES_PER_DAY = 3;
const clamp01 = (v: number) => Math.max(0, Math.min(1, v));

/** which interests pull toward which verbs (substring match on the interest name) */
const PULL: Array<[RegExp, Verb[]]> = [
  [/water|river|rain|sea|lake|pond/, ['fish', 'boat', 'explore']],
  [/weather|sky|cloud|storm/, ['climb', 'beacon', 'carve']],
  [/star|night|moon|dark/, ['beacon', 'climb', 'capsule']],
  [/stor|word|poem|song|book|writ/, ['capsule', 'carve', 'name']],
  [/garden|plant|flower|seed|grow/, ['dig', 'specimen', 'tame']],
  [/animal|bird|fox|wren|creature/, ['tame', 'trap', 'specimen']],
  [/machine|build|wind|wheel|craft|old thing/, ['machine', 'dig', 'specimen']],
  [/map|place|far|edge|travel|wander/, ['explore', 'name', 'climb']],
];

const CARVINGS = ['I was here, and it was windy', 'the second stone is the kind one', 'someone should come back to this', 'do not trust the left path', 'nothing happened here. Good.', 'a good place for sitting', 'the rain knows this spot'];
const CAPSULES = ['Dear later me, I hope the fire is still lit and you still like rain.', 'If you are reading this, I was right about the stones. Tell nobody.', 'Today I walked a long way for no reason. I recommend it.', 'Remember how the grass smelled. Write it down better than I did.'];
const PLACE_NAMES = ['Quiet Elbow', 'the Long Shrug', 'Kettle Rise', 'Little Doubt', 'the Soft Corner', 'Sparrow Step', 'Mumble Hill'];
const SPECIMENS = ['a stone shaped like a thumb', 'a feather with a stripe', 'a very round pebble', 'a seed pod that rattles', 'a leaf with a hole where a thought was'];
const TAMEABLE = ['fox', 'wren', 'heron', 'otter', 'hare', 'toad'];

/** naive inventions: a name, what it is, a hope about its properties; the world finds out the truth by use */
interface Seed { kind: 'item' | 'creature' | 'machine'; name: string; text: string; props: Record<string, number>; like?: RegExp }
const SEEDS: Seed[] = [
  { kind: 'item', name: 'wind chime', text: 'sticks and stones on a string, to hear the wind think', props: { sound: 3, sturdy: 1 }, like: /wind|sky|weather/ },
  { kind: 'item', name: 'moss lamp', text: 'glowing moss in a clay cup, for the dark hours', props: { light: 2, warmth: 1 }, like: /star|night|moss|dark/ },
  { kind: 'item', name: 'rain catcher', text: 'a bowl set out to keep a little of the storm', props: { sturdy: 2 }, like: /water|rain|weather/ },
  { kind: 'item', name: 'pocket sun', text: 'a warm round stone I carry to feel better about winter', props: { warmth: 3, light: 1 }, like: /sun|winter|warm/ },
  { kind: 'item', name: 'thinking stick', text: 'a smooth stick for walking next to a thought', props: { sturdy: 3 } },
  { kind: 'item', name: 'seed necklace', text: 'seeds on a thread, a very small garden I can wear', props: { food: 1 }, like: /garden|seed|plant/ },
  { kind: 'item', name: 'bone whistle', text: 'a whistle that asks the hills a question', props: { sound: 4 }, like: /stor|song|hill|animal/ },
  { kind: 'machine', name: 'sky mirror', text: 'a bowl of still water on a post, to watch clouds without craning', props: { light: 2 }, like: /sky|weather|cloud|water/ },
  { kind: 'machine', name: 'wobble clock', text: 'a drip and a pebble that counts something, probably time', props: { sound: 2 }, like: /time|machine|water/ },
  { kind: 'creature', name: 'lantern moth', text: 'a pale moth that brings its own small glow', props: { light: 2 }, like: /star|night|moth|animal/ },
  { kind: 'creature', name: 'puddle sprite', text: 'a thing that lives in puddles and leaves when you look too hard', props: { sound: 1, light: 1 }, like: /water|rain|weather/ },
];

/** a few verb scripts that pass the sandbox screen; each only speaks, nudges a mood or hands over one small natural thing */
export const SCRIPTS: Array<{ name: string; text: string; script: string }> = [
  { name: 'listen to the weather', text: 'stand still and let the sky say something', script: "function run(world){ if (world.weather === 'rain') { world.say('The rain keeps a slow beat on the leaves, and I kept it company.'); world.mood('creativity', 3); } else { world.say('The air had something to say today. I did not catch all of it.'); world.mood('curiosity', 2); } }" },
  { name: 'count the quiet', text: 'count the small sounds until they run out', script: "function run(world){ var n = 3 + Math.floor(world.rand() * 5); world.say('I counted ' + n + ' small sounds before the quiet got shy.'); world.mood('comfort', 2); }" },
  { name: 'ask the ground', text: 'ask the ground what it is hiding', script: "function run(world){ world.say('I knelt and asked the ground. It was a good listener.'); if (world.rand() < 0.5) { world.give('stone', 1); world.say('It gave me a stone, which is rude and generous at once.'); } world.mood('curiosity', 3); }" },
];

export class Urges {
  constructor(private r: Resident) {}
  private get s(): { day: number; today: number; invented: number; lastTick: number; rej?: Record<string, number>; fired?: number; lastWhy?: string } {
    const f = this.r.engine.state.flags as any; f.urges ??= { day: -1, today: 0, invented: 0, lastTick: -1000 }; return f.urges;
  }
  /** why an urge did not fire (counted per day, shown in /api/wider so a silent picker is visible) */
  private no(why: string) { const s = this.s; s.rej ??= {}; s.rej[why] = (s.rej[why] ?? 0) + 1; s.lastWhy = why; }
  report() { const s = this.s; return { today: s.today, firedTotal: s.fired ?? 0, rejectedToday: s.rej ?? {}, last: s.lastWhy ?? null }; }

  /** quiet things it can do even when it is run down: leave a mark, name, bury a note, keep something, sit with an animal */
  static GENTLE: Verb[] = ['carve', 'name', 'capsule', 'specimen', 'tame'];

  /** every few ticks, from the main loop. Cheap when nothing is wanted. Never throws. */
  tick() {
    try {
      const r = this.r, e = r.engine, me = e.me, s = this.s, t = e.time;
      if (s.day !== t.day) { s.day = t.day; s.today = 0; s.invented = 0; s.rej = {}; }
      if (r.killed) return this.no('stopped');
      if (me.status === 'sleeping' || me.status === 'collapsed') return this.no('asleep');
      try { r.voyage.tick(); r.projects.tick(); r.act2.tick(); } catch { /* a project that stumbles is just a project */ }
      const weak = me.needs.health < 40 || me.needs.energy < 30; // run down: only quiet things
      if (me.needs.health < 25 || me.needs.energy < 15) return this.no('too run down');
      if (e.urgent()) return this.no('urgent need');
      if (r.adventures.s.pending) return this.no('an adventure is under way');
      // using what it made, as a person would: first, and not counted against the adventurous urges below
      if (!weak && r.inventions.lifeUse()) return;
      if (!weak && r.inventions.advanceTrial()) return;
      if (!weak && r.inventions.tinker()) { s.lastTick = e.tick; return; }
      const since = e.tick - s.lastTick;
      if (since < 14) return this.no('rested from the last one');
      const rng = new Rng(hashString(`urge:${e.tick}:${t.day}`));
      // inventing: first, rarely, only when the creative itch is strong
      if (!weak && s.invented < 1 && t.day >= 2 && me.needs.creativity >= 35 && rng.next() < 0.1) { s.lastTick = e.tick; if (this.inventSomething(rng)) { s.invented++; return; } }
      if (!weak && rng.next() < 0.07 && this.useSomething(rng)) { s.lastTick = e.tick; return; }
      if (s.today >= MAX_URGES_PER_DAY) return this.no('enough for today');
      // the longer it has been, the stronger the itch: a healthy, awake life is never without an urge for long
      let goalPull = 0; try { const g = r.inner.active[0]; if (g && r.inner.status(g).step.kind === 'adventure') goalPull = 0.12; } catch { /* no goal */ }
      const itch = 0.1 + goalPull + clamp01(r.adventures.boldness) * 0.14 + Math.min(0.5, Math.max(0, since - 30) * 0.01);
      if (rng.next() > itch) return this.no('no itch this time');
      const verb = this.pickVerb(rng, weak ? Urges.GENTLE : undefined); if (!verb) return this.no('nothing to try');
      s.lastTick = e.tick;
      if (r.verbs.s.walking || r.verbs.s.doing) return; // one venture at a time: it finishes the one it is on
      if (e.busy) e.cancelPlan('an itch to try something'); // an ordinary errand yields to an itch (sleep never does)
      r.verbs.start(verb, this.textFor(verb, rng)); s.today++; s.fired = (s.fired ?? 0) + 1;
    } catch { /* an itch that fails is just an itch */ }
  }

  /** the verb it feels like, weighted by what it is into and what it can actually do right now */
  pickVerb(rng: Rng, only?: Verb[]): Verb | null {
    const r = this.r, e = r.engine, me = e.me, have = (k: string, n = 1) => (me.inventory[k] ?? 0) >= n, night = e.time.daylight < 0.3;
    const interests = r.interests.active.slice(0, 4);
    const w: Partial<Record<Verb, number>> = {};
    const add = (v: Verb, n: number) => { w[v] = (w[v] ?? 0) + n; };
    const water = e.world.nearestWater(me.x, me.y), nearWater = !!water && Math.hypot(water.x - me.x, water.y - me.y) <= 6;
    for (const v of ['explore', 'dig', 'climb', 'capsule', 'name', 'specimen', 'tame'] as Verb[]) add(v, 1);
    if (nearWater) add('fish', 2); if (water && r.verbs.s.raft) add('boat', 2.5 + (r.islands.s.list.some((i) => i.state === 'seen') ? 2.5 : 0));
    if (have('stick', 2) || have('rope') || have('fibre')) add('trap', 1);
    if (have('pigment') || have('ink') || have('charcoal') || have('clay')) add('paint', 1.5);
    add('carve', 1);
    if (have('log', 2) || have('stick', 4)) add('beacon', night ? 3 : 0.3);
    if (have('log', 2) && have('stick', 4) || have('stick', 3) && have('stone') || have('stick', 2) && have('fibre')) add('machine', 1.5);
    const stuff = Object.keys(me.inventory).some((k) => me.inventory[k] > 0 && !['log', 'stick', 'water', 'fish', 'nuts', 'berries', 'fruit', 'grain'].includes(k));
    if (stuff) add('shrine', 1);
    if (r.verbs.s.regions.some((g) => !g.named)) add('name', 2);
    if (r.verbs.s.capsules.filter((c) => !c.opened).length >= 3) w.capsule = 0;
    if (r.verbs.s.regions.length >= 3 && !water) w.explore = 0.5;
    for (const it of interests) for (const [re, vs] of PULL) if (re.test(it.name)) for (const v of vs) add(v, 1 + it.strength / 100);
    // the verb it did least lately is a little more tempting: variety over habit
    const entries = (Object.entries(w) as Array<[Verb, number]>).filter(([v, n]) => n > 0 && VERBS.includes(v) && (!only || only.includes(v))).map(([v, n]) => [v, n / (1 + (r.verbs.s.uses[v] ?? 0) * 0.15)] as [Verb, number]);
    if (!entries.length) return null;
    const total = entries.reduce((a, [, n]) => a + n, 0); let x = rng.next() * total;
    for (const [v, n] of entries) { x -= n; if (x <= 0) return v; }
    return entries[0][0];
  }

  private textFor(verb: Verb, rng: Rng): string | undefined {
    const r = this.r, e = r.engine, me = e.me;
    switch (verb) {
      case 'carve': case 'paint': return rng.pick(CARVINGS);
      case 'capsule': return rng.pick(CAPSULES);
      case 'name': { const used = new Set(r.verbs.s.regions.map((g) => g.name.toLowerCase())); const free = PLACE_NAMES.filter((n) => !used.has(n.toLowerCase())); return free.length ? rng.pick(free) : `${rng.pick(['Little', 'Old', 'Quiet', 'Crooked', 'Sparrow'])} ${rng.pick(['Elbow', 'Hollow', 'Step', 'Bend', 'Rise', 'Corner'])} ${r.engine.time.day}`; }
      case 'specimen': { const held = Object.keys(me.inventory).find((k) => me.inventory[k] > 0 && !['log', 'stick', 'water', 'fish', 'nuts', 'berries', 'fruit', 'grain', 'branch'].includes(k)); return held ? `a ${held.replace(/_/g, ' ')} from ${e.placeLabel(me.x, me.y)}` : rng.pick(SPECIMENS); }
      case 'tame': { const known = r.verbs.s.creatures.filter((c) => c.trust < 90); return known.length && rng.next() < 0.65 ? rng.pick(known).name : rng.pick(TAMEABLE); }
      case 'machine': return undefined;
      default: return undefined;
    }
  }

  /** a naive invention from what it is into (or any), or now and then a tiny script */
  inventSomething(rng: Rng): boolean {
    const r = this.r, t = r.engine.time, inv = r.inventions;
    const mine = new Set(inv.s.list.filter((i) => i.status !== 'discarded').map((i) => i.name.toLowerCase()));
    const interests = r.interests.active.slice(0, 4).map((i) => i.name).join(' ');
    if (t.day >= 6 && rng.next() < 0.3) {
      const fresh = SCRIPTS.filter((x) => !mine.has(x.name)); if (fresh.length) { const p = rng.pick(fresh); return inv.invent({ kind: 'verb', name: p.name, text: p.text, script: p.script }, { because: 'I had an idea while my hands were idle' }).ok; }
    }
    const fresh = SEEDS.filter((x) => !mine.has(x.name)); if (!fresh.length) return false;
    const liked = fresh.filter((x) => x.like?.test(interests));
    const p = rng.pick(liked.length && rng.next() < 0.7 ? liked : fresh);
    // only things it can make from nothing but ideas and one thing from its pockets: it is naive about materials
    const held = Object.keys(r.engine.me.inventory).filter((k) => (r.engine.me.inventory[k] ?? 0) > 0 && ['stone', 'clay', 'flint', 'sand', 'seeds', 'stick', 'reeds', 'herbs'].includes(k));
    const needs = held.length && rng.next() < 0.5 ? { [rng.pick(held)]: 1 } : undefined;
    return inv.invent({ kind: p.kind, name: p.name, text: p.text, props: p.props, needs }, { because: interests ? `${interests.split(' ')[0]} had been on my mind` : 'my hands wanted something to make' }).ok;
  }

  /** try the invention it has used least (an untested thing reveals what it really does) */
  useSomething(rng: Rng): boolean {
    const list = this.r.inventions.s.list.filter((i) => i.status === 'kept' || i.status === 'trial');
    if (!list.length) return false;
    const fewest = Math.min(...list.map((i) => i.uses));
    return this.r.inventions.use(rng.pick(list.filter((i) => i.uses === fewest)).name).ok;
  }
}
