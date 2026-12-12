import type { Resident } from './resident.js';
import { Rng, hashString } from '../util/rng.js';
import { RECIPE_BY_ID } from './data.js';

/**
 * The sea beyond the map. Five islands exist from the start, but only the ones it has sighted or landed on are ever sent to the page or
 * named in a prompt: it does not know they are there. With the raft, a "boat" venture sails: a heading is chosen, and an island that lies
 * that way (and that it is ready for) may come up out of the haze. A sighted island is landed on by a later trip, where it gathers
 * things found nowhere on the home island, meets a creature, and on a return visit finds a secret that gives it something new to do.
 *
 * Tiers keep it from getting everything at once: tier 2 needs a landing on a tier 1 island, tier 3 needs a landing on a tier 2 island
 * (or the old chart from the lighthouse).
 */
export interface Isle {
  id: number; name: string; x: number; y: number; r: number; tier: 1 | 2 | 3; look: 'green' | 'marsh' | 'black' | 'orchard' | 'ruin';
  biome: string; features: string[]; gives: Array<[string, number, number]>; creature: [string, string];
  secret: { title: string; text: string; reward: string };
  state: 'hidden' | 'seen' | 'landed'; seenDay?: number; firstDay?: number; visits: number; lastDay: number; secretFound?: boolean;
}
export interface IslesState { list: Isle[]; trip: { to: number | null; label: string; until: number } | null; tried: number[]; chart: boolean; lastLoot: Record<string, number> }

const CENTER = 28;
const ARCH: Array<Omit<Isle, 'id' | 'x' | 'y' | 'state' | 'visits' | 'lastDay'>> = [
  { name: 'Kettle Isle', r: 3.2, tier: 1, look: 'green', biome: 'small island', features: ['one good tree', 'a ring of standing stones no taller than a chair'], gives: [['log', 1, 2], ['reeds', 1, 3], ['fish', 1, 2]], creature: ['tide hare', 'a hare that runs down to the water and back up again in time with the waves'], secret: { title: 'The sun stone', text: 'under the roots of the one good tree, a flat stone with a sun scratched on it, very old', reward: '' } },
  { name: 'Glassmarsh', r: 4, tier: 2, look: 'marsh', biome: 'salt marsh', features: ['pale salt pans', 'herons standing in the shallows like punctuation'], gives: [['clay', 2, 3], ['reeds', 2, 3], ['sea_salt', 1, 2]], creature: ['lantern heron', 'a heron that glows faintly at the edges, as if lit from inside'], secret: { title: 'The old salt pan', text: 'a salt pan lined with stones, older than any wall of mine, with a heap of dried fish still sleeping in the crust', reward: 'salted_fish' } },
  { name: 'Tallow Hill', r: 3.6, tier: 2, look: 'black', biome: 'warm black rock', features: ['a spring that comes out of the rock warm', 'a beach of black glass pebbles'], gives: [['obsidian', 1, 2], ['stone', 2, 3], ['flint', 1, 2]], creature: ['glass crab', 'a crab with a shell like a bottle, which clicked at me politely'], secret: { title: 'A knapper’s workshop', text: 'a cave mouth with a smooth floor, old soot on the roof, and a pile of flakes left by someone who knew exactly what they were doing', reward: 'obsidian_blade' } },
  { name: 'Far Orchard', r: 4.4, tier: 3, look: 'orchard', biome: 'wild orchard', features: ['trees hung with hundreds of tiny shells on strings', 'a hum that turned out to be bees'], gives: [['fruit', 2, 4], ['nuts', 2, 3], ['honey', 1, 2]], creature: ['bell frog', 'a frog whose call is one clear note, like a small bell'], secret: { title: 'The hollow tree', text: 'a hollow tree with a hive in it so old the comb has gone dark, and a clay jar set neatly beside it', reward: 'honey_cake' } },
  { name: 'Bellwether Rock', r: 2.8, tier: 3, look: 'ruin', biome: 'bare rock with a tower', features: ['a broken lighthouse', 'a seal lying on the rocks with moss on its back'], gives: [['old_iron', 1, 1], ['sea_glass', 1, 2], ['stone', 1, 2]], creature: ['moss seal', 'a seal lying on the rocks with moss on its back, entirely at peace'], secret: { title: 'The lamp room', text: 'at the top of the broken tower, a lamp room with a chart pinned to the wall, the sea drawn on it far wider than I have ever seen it', reward: 'sea_chart' } },
];
const DIRS = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'];
const angOf = (i: Isle) => Math.atan2(i.y - CENTER, i.x - CENTER);
const angDiff = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const dirName = (ang: number) => DIRS[(Math.round((ang + Math.PI / 2) / (Math.PI / 4)) + 8) % 8];

export class Islands {
  constructor(private r: Resident) {
    r.engine.state.flags.isles ??= this.seed();
  }
  get s(): IslesState { return this.r.engine.state.flags.isles as IslesState; }

  private seed(): IslesState {
    const rng = new Rng(hashString(`isles:${this.r.cfg.worldSeed}`)), start = rng.next() * Math.PI * 2;
    const list: Isle[] = ARCH.map((a, i) => {
      const ang = start + (i * Math.PI * 2) / ARCH.length + (rng.next() - 0.5) * 0.4, dist = a.tier === 1 ? 40 + rng.next() * 4 : a.tier === 2 ? 48 + rng.next() * 6 : 56 + rng.next() * 6;
      return { ...a, id: i + 1, x: Math.round((CENTER + Math.cos(ang) * dist) * 10) / 10, y: Math.round((CENTER + Math.sin(ang) * dist) * 10) / 10, state: 'hidden', visits: 0, lastDay: -1 } as Isle;
    });
    return { list, trip: null, tried: [], chart: false, lastLoot: {} };
  }

  /** the island the older voyage project found (by name) counts as landed, so that first crossing is not forgotten */
  markKettle(name: string) {
    const k = this.s.list[0]; if (k.state === 'landed') return;
    k.name = name; k.state = 'landed'; k.visits = Math.max(1, k.visits); k.firstDay = this.r.engine.time.day; k.lastDay = k.firstDay;
  }
  adopt() { try { const n = this.r.voyage?.s?.island; if (n && this.s.list[0].state !== 'landed') this.markKettle(n); } catch { /* ignore */ } }

  /** the page and the 3D scene only ever get what it knows about */
  view() {
    const s = this.s; this.adopt();
    return {
      islands: s.list.filter((i) => i.state !== 'hidden').map((i) => ({ id: i.id, name: i.name, x: i.x, y: i.y, r: i.r, look: i.look, state: i.state, features: i.state === 'landed' ? i.features : [], visits: i.visits })),
      trip: s.trip ? { to: s.trip.to, label: s.trip.label } : null,
      chart: s.chart,
    };
  }
  promptLines(): string[] {
    const s = this.s, known = s.list.filter((i) => i.state !== 'hidden'); if (!this.r.verbs.s.raft) return [];
    const L: string[] = [];
    for (const i of known) L.push(i.state === 'landed' ? `ISLAND YOU KNOW: ${i.name} (${i.biome}), across the water: ${i.features.join('; ')}. You can sail back on the raft.` : `On the horizon, a smudge you have not landed on yet: something out past the water to the ${dirName(angOf(i))}.`);
    if (!known.length) L.push('YOUR RAFT floats. The water goes on past anything you have seen; you could sail out and see if there is anything out there.');
    return L.slice(0, 4);
  }

  /** which islands it is ready to find */
  private eligible(i: Isle): boolean {
    const s = this.s; if (i.state !== 'hidden') return false;
    if (i.tier === 1) return true;
    if (i.tier === 2) return s.list.some((x) => x.tier === 1 && x.state === 'landed');
    return s.chart || s.list.some((x) => x.tier === 2 && x.state === 'landed');
  }

  /** a boat trip starts: where it goes and how long it takes (the scene shows the raft and the body out there for that long) */
  begin(): { ok: boolean; msg?: string; label?: string; ticks?: number } {
    const r = this.r, e = r.engine, me = e.me, s = this.s; this.adopt();
    if (!r.verbs.s.raft) return { ok: false, msg: 'I have no raft yet.' };
    if (me.needs.energy < 25 || me.needs.health < 40 || me.needs.hunger < 25 || me.needs.thirst < 25) return { ok: false, msg: 'I am not in a state to take the raft out; I need food, water and rest first.' };
    if (e.time.daylight < 0.3) return { ok: false, msg: 'It is too dark to take the raft out.' };
    const rng = new Rng(hashString(`sail:${e.tick}:${s.tried.length}`));
    const seen = s.list.filter((i) => i.state === 'seen'), landed = s.list.filter((i) => i.state === 'landed');
    let to: Isle | null = null;
    if (seen.length && rng.next() < 0.75) to = seen[0];
    else if (landed.length && !s.list.some((i) => this.eligible(i)) && rng.next() < 0.6) to = rng.pick(landed);
    else if (landed.length && rng.next() < 0.25) to = rng.pick(landed);
    s.trip = to ? { to: to.id, label: to.state === 'landed' ? `sailing back to ${to.name}` : 'sailing toward something on the horizon', until: e.tick + 8 } : { to: null, label: 'out on the raft', until: e.tick + 5 };
    return { ok: true, label: s.trip.label, ticks: to ? 8 : 5 };
  }

  /** the trip ends: what happened out there */
  arrive(): { ok: boolean; msg: string } {
    const r = this.r, e = r.engine, me = e.me, s = this.s, t = e.time; this.adopt();
    if (!r.verbs.s.raft) return { ok: false, msg: 'I have no raft yet.' };
    const rng = new Rng(hashString(`arrive:${e.tick}:${s.tried.length}`));
    const trip = s.trip; s.trip = null;
    me.needs.energy = Math.max(0, me.needs.energy - 12); me.needs.hunger = Math.max(0, me.needs.hunger - 6); me.needs.curiosity = Math.min(100, me.needs.curiosity + 10);
    const to = trip?.to ? s.list.find((i) => i.id === trip.to) : null;
    if (to) return this.land(to, rng);
    // open water: pick a heading; an island that lies that way, and that it is ready for, may come up out of the haze
    const heading = rng.next() * Math.PI * 2, hd = dirName(heading);
    s.tried.push(Math.round(heading * 100) / 100); if (s.tried.length > 40) s.tried.shift();
    const target = s.list.filter((i) => this.eligible(i)).sort((a, b) => angDiff(angOf(a), heading) - angDiff(angOf(b), heading))[0];
    const aligned = target && angDiff(angOf(target), heading) < 0.6;
    const chance = (s.chart ? 0.85 : 0.5) + Math.min(0.2, s.tried.length * 0.02);
    if (target && aligned && rng.next() < chance) {
      target.state = 'seen'; target.seenDay = t.day;
      return this.record('Something on the horizon', `I pushed out to the ${hd} and let the current take me. The haze thinned, and there was something: a low dark shape on the water, and the smell of land that was not mine. I cannot say what it is yet. I will have to go back and find out.`, 5, 0.7, target.biome);
    }
    const nothing = rng.pick(['a long grey nothing, with one gull for company', 'water, water, and a cloud that looked like a fox', 'a current that carried me in a slow circle and set me down where I began', 'a bank of fog I did not dare push into']);
    return this.record('Out on the water', `I took the raft out to the ${hd} and found ${nothing}. I did not find anything, and I came home glad of it. The water is bigger than I thought.`, 3, 0.2);
  }

  private land(i: Isle, rng: Rng): { ok: boolean; msg: string } {
    const r = this.r, e = r.engine, me = e.me, s = this.s, t = e.time, v = r.verbs.s;
    const first = i.state !== 'landed'; i.state = 'landed'; i.visits++; i.lastDay = t.day; if (first) i.firstDay = t.day;
    const got: string[] = [], key = `${i.id}:${t.day}`;
    if (!s.lastLoot[key]) { s.lastLoot[key] = 1; for (const [item, lo, hi] of i.gives) { const n = rng.int(lo, hi); me.inventory[item] = (me.inventory[item] ?? 0) + n; got.push(`${n} ${item.replace(/_/g, ' ')}`); } }
    for (const k of Object.keys(s.lastLoot)) if (Number(k.split(':')[1]) < t.day - 3) delete s.lastLoot[k];
    if (!v.creatures.some((c) => c.name === i.creature[0])) v.creatures.push({ name: i.creature[0], trust: 0, fed: 0, first: t.day, note: `only seen on ${i.name}` } as any);
    r.interests.notice(`${i.name} ${i.features[0]}`, t.day, 'find');
    me.needs.purpose = Math.min(100, me.needs.purpose + 8);
    if (first) return this.record(`Landed on ${i.name}`, `The raft scraped onto the sand of a place I had never stood: ${i.biome}. I am calling it ${i.name}. There was ${i.features[0]}, and ${i.features[1] ?? 'a quiet I could hear'}. ${upper(i.creature[1])}. I came back with ${got.join(', ') || 'my pockets full of sand'}.`, 7, 0.9, i.biome);
    let extra = '';
    if (i.visits >= 2 && !i.secretFound) { i.secretFound = true; extra = ` ${this.secret(i)}`; }
    return this.record(`Back on ${i.name}`, `I sailed back to ${i.name}. ${upper(i.creature[1])}. I gathered ${got.join(', ') || 'what the shore would give'}.${extra}`.slice(0, 420), extra ? 7 : 4, 0.5, i.biome);
  }

  private secret(i: Isle): string {
    const me = this.r.engine.me, t = this.r.engine.time, reward = i.secret.reward;
    if (reward === 'sea_chart') { this.s.chart = true; me.inventory.sea_chart = 1; }
    else if (reward) {
      if (RECIPE_BY_ID.get(reward)) me.known[reward] = { day: t.day, how: `found on ${i.name}`, story: i.secret.text };
      if (reward === 'obsidian_blade') me.inventory.obsidian_blade = (me.inventory.obsidian_blade ?? 0) + 1;
    }
    const gift: Record<string, string> = { salted_fish: 'I now know how salt keeps fish, and I brought some salt home to try it.', obsidian_blade: 'I took one of the blades, and I now see how the flakes were struck.', honey_cake: 'I learned that honey and grain make something that keeps, and tastes like a celebration.', sea_chart: 'I copied the chart into my head. The sea has a shape now, and I know where to point the raft.' };
    return `This time I looked harder and found ${i.secret.title.toLowerCase()}: ${i.secret.text}. ${gift[reward] ?? ''}`.trim();
  }

  private record(titleText: string, text: string, intensity: number, valence: number, topic?: string): { ok: boolean; msg: string } {
    const r = this.r, e = r.engine, t = e.time;
    r.mem.addJournal({ day: t.day, tick: e.tick, kind: 'note', title: titleText, text });
    r.mem.addEpisode({ tick: e.tick, day: t.day, place: 'the sea', kind: 'venture', text: `${titleText}. ${text}`.slice(0, 400), topics: ['venture', 'boat', 'island', ...(topic ? [topic] : [])], valence, importance: intensity });
    e.note({ kind: 'venture', text: text.slice(0, 200), valence });
    r.emit('venture', { verb: 'boat', title: titleText });
    r.moments.add({ kind: 'venture', title: titleText, text: text.slice(0, 220), intensity });
    return { ok: true, msg: text };
  }
}
