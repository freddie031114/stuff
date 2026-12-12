import type { Resident } from './resident.js';
import { nounPhrase } from './phrases.js';
import { Rng, hashString } from '../util/rng.js';
import { W, H, T } from './state.js';

/**
 * The wider world: one cheap action, `venture`, with a verb. Each verb resolves in a single turn (the model only names the verb and, at
 * most, a short phrase), then the result is written down as data so it persists, shows in the story feed and on the watch page:
 *   explore  - go past the edge of the known map and find a new region (with a biome, features, sometimes a visitor from elsewhere)
 *   dig      - dig at the spot; finds things, sometimes a buried thing worth keeping
 *   fish     - at water; patience gets a catch (or a story about the one that got away)
 *   boat     - needs a raft (4 logs, 2 cordage); crossing water reaches regions otherwise out of reach
 *   carve / paint - leave a persistent mark at the spot (kept, public, looked at later)
 *   tame     - feed or befriend a creature; trust grows per creature and remembers
 *   beacon   - light a beacon on high ground (wood); makes the place easy to find and well loved
 *   trap     - set / check a small trap for tracks and specimens
 *   specimen - put a found thing in the cabinet (a small museum)
 *   shrine   - leave a gift at a shrine; sometimes something answers
 *   climb    - climb the highest thing nearby
 *   machine  - build a toy machine (windmill, water wheel, music box, kite) from materials
 *   name     - name a region or place, and put it on its own map
 *   capsule  - bury a note to open on a later day
 * Everything is recoverable: the worst result is a scrape, a lost afternoon or an empty net. Nothing here touches the real world.
 */
export const VERBS = ['explore', 'dig', 'fish', 'boat', 'carve', 'paint', 'tame', 'beacon', 'trap', 'specimen', 'shrine', 'climb', 'machine', 'name', 'capsule'] as const;
export type Verb = (typeof VERBS)[number];

export interface Region { id: number; name: string; biome: string; day: number; features: string[]; visited: number; named?: boolean }
export interface Mark { id: number; kind: 'carving' | 'painting'; text: string; x: number; y: number; day: number; place: string }
export interface Creature { name: string; trust: number; fed: number; first: number; note?: string }
export interface Capsule { id: number; text: string; buriedDay: number; openDay: number; opened?: boolean; x: number; y: number }
export interface VerbsState {
  regions: Region[]; marks: Mark[]; creatures: Creature[]; specimens: { name: string; day: number; where: string; story: string }[];
  beacons: { x: number; y: number; day: number }[]; traps: { x: number; y: number; set: number }[]; machines: { kind: string; x: number; y: number; day: number }[];
  shrines: { x: number; y: number; gifts: number }[]; capsules: Capsule[]; raft: boolean; visitors: { name: string; from: string; day: number; line: string }[];
  nextId: number; uses: Record<string, number>; day: number; today: number; lastTick: number;
  /** a venture it is walking to a fitting place for, or doing right now: the result lands when the doing ends */
  walking?: { verb: Verb; text?: string; tick: number } | null; doing?: { verb: Verb; text?: string; tick: number } | null;
}

const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
const BIOMES: { biome: string; names: string[]; features: string[] }[] = [
  { biome: 'salt flats', names: ['the Pale Table', 'Whitefall', 'the Quiet Plate'], features: ['a glittering crust', 'bleached bones of old driftwood', 'a mirror that is only a puddle'] },
  { biome: 'bamboo hollow', names: ['the Clicking Hollow', 'Greenreed', 'the Tall Hush'], features: ['stalks that knock like doors', 'a path someone cut and forgot', 'light in green slices'] },
  { biome: 'glass dunes', names: ['Singing Sand', 'the Bright Back', 'Sunwake'], features: ['dunes that hum at dusk', 'glassy ridges', 'a bowl of warm sand'] },
  { biome: 'fog marsh', names: ['the Grey Mouth', 'Softwater', 'Lanternmire'], features: ['pale lights over the water', 'stepping stones that move', 'frogs with opinions'] },
  { biome: 'ember hills', names: ['Red Knuckle', 'the Slow Fire', 'Cinderbrow'], features: ['warm rock', 'steam from small cracks', 'black glass in the grass'] },
  { biome: 'drowned orchard', names: ['the Wet Orchard', 'Understory', 'Appleglass'], features: ['trees standing in still water', 'fruit under the surface', 'fish in the branches'] },
  { biome: 'whistling cliffs', names: ['the Flute Wall', 'Windtooth', 'Highsong'], features: ['holes that whistle', 'nests in impossible places', 'a long drop with a good echo'] },
  { biome: 'moss caves', names: ['Green Under', 'the Soft Dark', 'Mossmouth'], features: ['glowing moss', 'water ticking in the dark', 'old handprints'] },
];
const CREATURES = ['fox', 'wren', 'heron', 'otter', 'mole', 'stag', 'moth swarm', 'toad', 'hare', 'old crow'];
const VISITORS = [
  { name: 'a peddler of weather in jars', from: 'beyond the salt', line: 'Jar of drizzle for a story. Fair trade, no refunds.' },
  { name: 'a tall traveller with a lantern for a head', from: 'the fog', line: 'I am only passing. Tell the road I said hello.' },
  { name: 'two children made of wind', from: 'the cliffs', line: 'We race. You are the finish line. Hold still!' },
  { name: 'a slow giant tortoise with a bookshelf', from: 'the far hills', line: 'I have been walking to the sea for sixty years. Is it this way?' },
];

const SPECIMEN_FALLBACK = ['a curious stone', 'a smooth pebble', 'a twist of root', 'a small grey feather', 'a snail shell', 'a curl of bark', 'a bit of green glass'];

export class WorldVerbs {
  constructor(private r: Resident) {
    r.engine.state.flags.verbs ??= { regions: [], marks: [], creatures: [], specimens: [], beacons: [], traps: [], machines: [], shrines: [], capsules: [], raft: false, visitors: [], nextId: 1, uses: {}, day: -1, today: 0, lastTick: -99 } satisfies VerbsState;
    { const sp = (r.engine.state.flags.verbs as VerbsState).specimens; sp.forEach((x, k) => { if (/^\w+ing\b/i.test(x.name) || /[.!?;:]/.test(x.name) || /^(i|it|my|this|that)\b/i.test(x.name)) x.name = SPECIMEN_FALLBACK[k % SPECIMEN_FALLBACK.length]; }); }
  }
  get s(): VerbsState { return this.r.engine.state.flags.verbs as VerbsState; }

  /** Called every day change: capsules open, traps fill. */
  onNewDay(day: number) {
    const s = this.s; s.day = day; s.today = 0;
    for (const c of s.capsules) if (!c.opened && day >= c.openDay) {
      c.opened = true;
      this.record(`Time capsule`, `I dug up the note I buried on day ${c.buriedDay + 1}: “${c.text}”. I did not expect to be so fond of whoever wrote it.`, 'capsule', 5, 0.6);
    }
  }

  /** Perform one venture. Always returns a plain-language result; never throws. */
  /** the wall it ran into becomes a wish for a thing ("I wish I had a boat"), once, so it can show on its page and the engineer can read it */
  do(verb: Verb, text?: string): { ok: boolean; msg: string } {
    const res = this.act(verb, text);
    try {
      const WANT: Partial<Record<Verb, string>> = { boat: 'a raft or a boat sturdy enough to cross the water', paint: 'colours to paint with, real ones', trap: 'a length of rope for traps', machine: 'the right parts for a machine', beacon: 'a good armful of dry wood for a beacon', dig: 'a digging stick, so my hands stop doing all the work' };
      if (!res.ok && /\b(need|nothing to|would need)\b/i.test(res.msg) && WANT[verb]) this.r.inventions.wish(WANT[verb]!, 'it', 'have');
    } catch { /* a wish is a nicety */ }
    return res;
  }
  private act(verb: Verb, text?: string): { ok: boolean; msg: string } {
    const r = this.r, e = r.engine, me = e.me, s = this.s, t = e.time;
    if (s.today >= 12) return { ok: false, msg: 'I have done enough wandering about for one day.' };
    if (me.needs.energy < 12 && verb !== 'name') return { ok: false, msg: 'I am too tired for that right now.' };
    const rng = new Rng(hashString(`verb:${verb}:${e.tick}:${s.nextId}`));
    const place = e.placeLabel(me.x, me.y), clean = (text ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
    s.uses[verb] = (s.uses[verb] ?? 0) + 1; s.today++; s.lastTick = e.tick; me.lastTurnTick = e.tick;
    const spend = (n: number) => { me.needs.energy = clamp(me.needs.energy - n); };
    const have = (item: string, n: number) => (me.inventory[item] ?? 0) >= n;
    const use = (item: string, n: number) => { me.inventory[item] = (me.inventory[item] ?? 0) - n; if (me.inventory[item] <= 0) delete me.inventory[item]; };
    const give = (item: string, n = 1) => { e.receiveGift(item, n); };

    switch (verb) {
      case 'explore': {
        spend(10);
        const far = s.regions.length;
        if (far >= 14) { const g = rng.pick(s.regions); g.visited++; return this.record('Back to the far country', `I walked out to ${g.name} again. It was ${g.biome}, and as strange as I remembered. I looked for something new and found ${rng.pick(g.features)}.`, 'explore', 4, 0.4); }
        const b = rng.pick(BIOMES), name = rng.pick(b.names) + (far >= b.names.length ? ` ${far + 1}` : '');
        const reg: Region = { id: s.nextId++, name, biome: b.biome, day: t.day, features: (() => { const f1 = rng.pick(b.features); const rest = b.features.filter((x) => x !== f1); return [f1, rng.pick(rest)]; })(), visited: 1 };
        // the far country is behind water or at the very edge; without a raft it is a long walk and a worse outcome
        const hard = rng.next() < (s.raft ? 0.12 : 0.3);
        if (hard) { me.needs.health = Math.max(25, me.needs.health - 6); me.needs.energy = clamp(me.needs.energy - 8); }
        s.regions.push(reg);
        e.act({ type: 'move_to', x: rng.int(2, W - 3), y: rng.pick([2, H - 3]) });
        const visitor = rng.next() < 0.35 ? rng.pick(VISITORS) : null;
        if (visitor) s.visitors.push({ ...visitor, day: t.day });
        me.needs.curiosity = clamp(me.needs.curiosity + 18); me.needs.purpose = clamp(me.needs.purpose + 6);
        r.interests.notice(`${b.biome} ${reg.features.join(' ')}`, t.day, 'find');
        return this.record(`Found a new country: ${name}`, `Past the edge of what I knew there was ${b.biome}. I am calling it ${name}. ${reg.features[0][0].toUpperCase()}${reg.features[0].slice(1)}, and ${reg.features[1]}.${hard ? ' It was not an easy walk; I came back scraped but pleased.' : ''}${visitor ? ` Someone was there: ${visitor.name}, from ${visitor.from}. “${visitor.line}”` : ''}`, 'explore', 7, 0.8);
      }
      case 'dig': {
        spend(7);
        const roll = rng.next();
        if (roll < 0.35) { const item = rng.pick(['clay', 'flint', 'stone', 'sand']); give(item, rng.int(1, 3)); return this.record('Dug a hole', `I dug a good deep hole at ${place} and got ${item} for my trouble.`, 'dig', 3, 0.3); }
        if (roll < 0.6) { const old = rng.pick(['a bent copper ring', 'a clay whistle', 'a flat blue pebble with a hole in it', 'a spoon older than the trees around it', 'a tiny stone fish']); s.specimens.push({ name: old, day: t.day, where: place, story: 'dug up' }); me.needs.curiosity = clamp(me.needs.curiosity + 12); return this.record('Something buried', `Under the dirt at ${place}: ${old}. Someone was here before me, or the ground makes things when it is bored.`, 'dig', 6, 0.7); }
        if (roll < 0.8) { me.needs.comfort = clamp(me.needs.comfort - 5); this.r.inventions.wish('a digging stick, so my hands stop doing all the work', 'it', 'have'); return this.record('A very deep nothing', 'I dug and dug and found only more dirt and one confused worm. I apologised to it.', 'dig', 2, 0.1); }
        me.needs.health = Math.max(25, me.needs.health - 4); return this.record('The hole fought back', 'The side of my hole came down on my boots. I got out, muddy and unharmed, and put a stick in the spot to warn future me.', 'dig', 3, -0.1);
      }
      case 'fish': {
        const w = e.world.nearestWater(me.x, me.y);
        if (!w || Math.hypot(w.x - me.x, w.y - me.y) > 6) { e.act({ type: 'move_to', x: w?.x, y: w?.y }); return { ok: false, msg: 'I need to be at the water to fish. I am heading there.' }; }
        spend(5);
        if (rng.next() < 0.55) { give('fish', rng.int(1, 2)); me.needs.purpose = clamp(me.needs.purpose + 5); return this.record('Caught something', `I sat at the water at ${place} and waited. Something silver finally decided I was trustworthy.`, 'fish', 3, 0.5); }
        return this.record('The one that got away', 'It was this big. Or bigger. I have only my word for it, and my word is wet.', 'fish', 2, 0.1);
      }
      case 'boat': {
        if (!s.raft) {
          const bind = have('cordage', 2) ? 'cordage' : have('rope', 2) ? 'rope' : have('fibre', 2) ? 'fibre' : '';
          if (!have('log', 4) || !bind) return { ok: false, msg: 'To cross water I would need a raft: four logs and two lengths of cordage to bind them.' };
          use('log', 4); use(bind, 2); s.raft = true; spend(10);
          return this.record('A raft', 'I lashed four logs into something that floats if I do not look at it too hard. It is ugly. It is mine.', 'boat', 7, 0.8);
        }
        return this.r.islands.arrive();
      }
      case 'carve': case 'paint': {
        if (!clean || clean.length < 3) return { ok: false, msg: 'I need to know what to put there: a few words or a picture in words.' };
        if (verb === 'paint' && !have('pigment', 1) && !have('ink', 1) && !have('charcoal', 1) && !have('clay', 1)) return { ok: false, msg: 'I have nothing to paint with. Charcoal, clay, pigment or ink would do.' };
        spend(4);
        if (s.marks.length >= 60) s.marks.shift();
        const m: Mark = { id: s.nextId++, kind: verb === 'carve' ? 'carving' : 'painting', text: clean, x: Math.round(me.x), y: Math.round(me.y), day: t.day, place };
        s.marks.push(m); me.needs.creativity = clamp(me.needs.creativity + 14);
        return this.record(verb === 'carve' ? 'Carved a mark' : 'Painted a mark', `At ${place} I ${verb === 'carve' ? 'carved' : 'painted'}: “${clean}”. It will be there when I am not.`, verb, 5, 0.6);
      }
      case 'tame': {
        spend(3);
        const name = (clean || rng.pick(CREATURES)).toLowerCase().slice(0, 30), now = s.creatures.find((c) => c.name === name) ?? (() => { const c: Creature = { name, trust: 0, fed: 0, first: t.day }; s.creatures.push(c); return c; })();
        const food = ['nuts', 'berries', 'fruit', 'grain', 'fish', 'seeds'].find((f) => have(f, 1));
        if (food) { use(food, 1); now.fed++; now.trust = clamp(now.trust + 12 + Math.round(rng.next() * 6)); } else now.trust = clamp(now.trust + 4);
        now.note = now.trust > 70 ? 'follows me about' : now.trust > 40 ? 'lets me sit close' : now.trust > 15 ? 'watches me from a distance' : 'only a shape in the grass';
        me.needs.comfort = clamp(me.needs.comfort + 5); me.needs.curiosity = clamp(me.needs.curiosity + 4);
        r.interests.notice(`animals ${name}`, t.day, 'saw');
        const real = r.creatures?.noteTame(name, now.trust) ?? '';
        return this.record(`The ${name}`, `${food ? `I held out ${food.replace(/_/g, ' ')} and sat very still. ` : 'I sat still, with nothing to offer but patience. '}The ${name} ${now.note}.${real}`, 'tame', now.trust > 40 ? 6 : 3, 0.5);
      }
      case 'beacon': {
        if (!have('log', 2) && !have('stick', 4)) return { ok: false, msg: 'A beacon needs fuel: two logs or a good armful of sticks.' };
        if (have('log', 2)) use('log', 2); else use('stick', 4);
        spend(6); s.beacons.push({ x: Math.round(me.x), y: Math.round(me.y), day: t.day }); if (s.beacons.length > 8) s.beacons.shift();
        me.needs.purpose = clamp(me.needs.purpose + 8);
        return this.record('A beacon', `I stacked it high at ${place} and lit it. From far out, someone could find their way by it, even if the someone is only me.`, 'beacon', 5, 0.7);
      }
      case 'trap': {
        spend(3);
        const mine = s.traps.find((x) => Math.hypot(x.x - me.x, x.y - me.y) < 4);
        if (!mine) { if (!have('stick', 2) && !have('rope', 1) && !have('fibre', 1)) return { ok: false, msg: 'A trap needs sticks and a bit of fibre or rope.' }; if (have('stick', 2)) use('stick', 2); s.traps.push({ x: Math.round(me.x), y: Math.round(me.y), set: e.tick }); if (s.traps.length > 6) s.traps.shift(); return this.record('A trap, set gently', `I set a small trap at ${place}. It is a trap for looking, not for hurting: a box with the door propped.`, 'trap', 3, 0.3); }
        s.traps.splice(s.traps.indexOf(mine), 1);
        const found = rng.pick(['tracks the shape of a heart', 'a feather I could not name', 'nothing but a very smug beetle', 'a tuft of fur and one confused mouse who left']);
        if (found.includes('feather') || found.includes('tuft')) s.specimens.push({ name: found, day: t.day, where: place, story: 'from the trap' });
        return this.record('Checked the trap', `The trap held ${found}.`, 'trap', 3, 0.3);
      }
      case 'specimen': {
        const nm = nounPhrase(clean) ?? rng.pick(SPECIMEN_FALLBACK);
        if (s.specimens.length >= 40) s.specimens.shift();
        s.specimens.push({ name: nm, day: t.day, where: place, story: 'put in the cabinet' });
        me.needs.purpose = clamp(me.needs.purpose + 4);
        return this.record('The cabinet', `I put “${nm}” in the cabinet. The cabinet holds ${s.specimens.length} things now, each one smaller than the story attached to it.`, 'specimen', 3, 0.4);
      }
      case 'shrine': {
        const sh = s.shrines.find((x) => Math.hypot(x.x - me.x, x.y - me.y) < 4) ?? (() => { const n = { x: Math.round(me.x), y: Math.round(me.y), gifts: 0 }; s.shrines.push(n); return n; })();
        const item = Object.keys(me.inventory).find((k) => !['log', 'stick', 'water', 'fish', 'nuts', 'berries', 'fruit', 'grain'].includes(k) && me.inventory[k] > 0);
        if (!item) return { ok: false, msg: 'I have nothing small to leave on the shrine.' };
        use(item, 1); sh.gifts++; spend(2);
        const answered = rng.next() < 0.3 + Math.min(0.3, sh.gifts * 0.04);
        if (answered) { give(rng.pick(['flint', 'sand', 'seeds', 'clay']), 1); me.needs.comfort = clamp(me.needs.comfort + 8); }
        return this.record('A shrine gift', `I left ${item.replace(/_/g, ' ')} at the little shrine by ${place}. ${answered ? 'The next morning there was something there for me. I will not say what I think that means.' : 'Nothing answered. That is also an answer, and a polite one.'}`, 'shrine', answered ? 5 : 3, answered ? 0.7 : 0.3);
      }
      case 'climb': {
        spend(8);
        const roll = rng.next();
        if (roll < 0.15) { me.needs.health = Math.max(25, me.needs.health - 5); return this.record('A slip', 'I got most of the way up and then the rock decided otherwise. I came down faster than planned, and will be sore tomorrow.', 'climb', 3, -0.2); }
        me.needs.curiosity = clamp(me.needs.curiosity + 10);
        return this.record('From up high', rng.pick([`From the top near ${place} everything has a size I can hold in one hand. I named three things I can see, and they have not objected.`, 'Up here the wind has nothing to say to me and says it anyway. I stayed until the light changed.', 'I found a flat stone at the top, warm. Someone has sat here before. We nodded across the years.']), 'climb', 5, 0.6);
      }
      case 'machine': {
        const kinds: { k: string; need: Record<string, number> }[] = [{ k: 'windmill', need: { log: 2, stick: 4 } }, { k: 'water wheel', need: { log: 2, stick: 2 } }, { k: 'music box', need: { stick: 3, stone: 1 } }, { k: 'kite', need: { stick: 2, fibre: 1 } }];
        const pick = kinds.find((m) => clean && clean.toLowerCase().includes(m.k.split(' ')[0])) ?? kinds.find((m) => Object.entries(m.need).every(([i, n]) => have(i, n)));
        if (!pick) return { ok: false, msg: 'I would need logs, sticks and a little cleverness to make a machine: a windmill, a water wheel, a music box or a kite.' };
        for (const [i, n] of Object.entries(pick.need)) { if (!have(i, n)) return { ok: false, msg: `For a ${pick.k} I would need ${Object.entries(pick.need).map(([a, b]) => `${b} ${a}`).join(' and ')}.` }; }
        for (const [i, n] of Object.entries(pick.need)) use(i, n);
        spend(10); s.machines.push({ kind: pick.k, x: Math.round(me.x), y: Math.round(me.y), day: t.day }); if (s.machines.length > 8) s.machines.shift();
        me.needs.creativity = clamp(me.needs.creativity + 16); me.needs.purpose = clamp(me.needs.purpose + 8);
        r.interests.notice('machines', t.day, 'make');
        return this.record(`A ${pick.k}`, `I built a ${pick.k} at ${place}. It ${pick.k === 'kite' ? 'pulled at my arms like it had a better idea' : pick.k === 'music box' ? 'plinked one honest, crooked tune' : 'turned, creaked, and kept turning'}. I watched it far longer than a sensible person would.`, 'machine', 6, 0.8);
      }
      case 'name': {
        if (!clean || clean.length < 3) return { ok: false, msg: 'A name needs to be a word or two.' };
        const reg = [...s.regions].reverse().find((g) => !g.named);
        if (reg) { const old = reg.name; reg.name = clean.slice(0, 40); reg.named = true; return this.record('A new name', `I used to call it ${old}. Now it is ${reg.name}, and the map agrees.`, 'name', 4, 0.5); }
        e.act({ type: 'name_place', name: clean.slice(0, 40) });
        return { ok: true, msg: `I named this place ${clean}.` };
      }
      case 'capsule': {
        if (!clean || clean.length < 6) return { ok: false, msg: 'A time capsule needs a note, a sentence at least.' };
        if (s.capsules.filter((c) => !c.opened).length >= 4) return { ok: false, msg: 'I already have four capsules in the ground. I will wait for one to open.' };
        s.capsules.push({ id: s.nextId++, text: clean, buriedDay: t.day, openDay: t.day + rng.int(3, 8), x: Math.round(me.x), y: Math.round(me.y) });
        return this.record('Buried a note', `I buried a note at ${place} to be opened in a few days. It says: “${clean}”. Whoever digs it up will be me, but a different me.`, 'capsule', 4, 0.5);
      }
    }
  }

  private record(title: string, text: string, kind: string, importance: number, valence: number): { ok: boolean; msg: string } {
    const r = this.r, e = r.engine, t = e.time;
    r.mem.addJournal({ day: t.day, tick: e.tick, kind: 'note', title, text });
    r.mem.addEpisode({ tick: e.tick, day: t.day, place: e.placeLabel(e.me.x, e.me.y), kind: 'venture', text: `${title}. ${text}`.slice(0, 400), topics: ['venture', kind], valence, importance });
    e.note({ kind: 'venture', text: text.slice(0, 200), valence });
    r.emit('venture', { verb: kind, title });
    if (importance >= 6) r.moments.add({ kind: 'venture', title, text: text.slice(0, 200), intensity: Math.min(5, importance - 2) });
    return { ok: true, msg: text };
  }

  // ------------------------------------------------------------------ doing it where it belongs, in view
  /** what the body shows while it happens, and for how many ticks */
  static readonly POSE: Partial<Record<Verb, [string, number]>> = { dig: ['digging', 3], fish: ['fishing', 3], carve: ['carving', 3], paint: ['painting', 3], trap: ['setting a trap', 2], specimen: ['looking closely at something', 2], shrine: ['building a shrine', 3], beacon: ['laying a beacon', 3], machine: ['tinkering', 3], tame: ['coaxing a creature close', 3], climb: ['climbing', 3], capsule: ['burying a capsule', 3], name: ['naming a place', 1] };
  /** a walkable tile next to (or on) the first tile where `pred` holds, nearest to `from` */
  private nearTile(pred: (x: number, y: number) => boolean, from: { x: number; y: number }, adjacent = false): { x: number; y: number } | null {
    const w = this.r.engine.world; let best: { x: number; y: number } | null = null, bd = 1e9;
    for (let yy = 0; yy < 56; yy++) for (let xx = 0; xx < 56; xx++) {
      if (!pred(xx, yy)) continue;
      const spots = adjacent ? [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: xx + dx, y: yy + dy })) : [{ x: xx, y: yy }];
      for (const p of spots) { if (p.x < 0 || p.y < 0 || p.x >= 56 || p.y >= 56 || !w.walkable(p.x, p.y)) continue; const d = Math.hypot(p.x - from.x, p.y - from.y); if (d < bd) { bd = d; best = p; } }
    }
    return best;
  }
  /** the place a venture belongs: the water's edge for fishing and the raft, the rock for climbing; elsewhere it is done where it stands */
  siteFor(verb: Verb): { x: number; y: number } | null {
    const e = this.r.engine, me = e.me;
    if (verb === 'fish') return this.nearTile((x, y) => e.world.terrainAt(x, y) === T.Water, me, true);
    if (verb === 'boat' && this.s.raft) { const home = me.places.home ?? { x: 28, y: 28 }; const w = e.world.nearestWater(home.x, home.y); return w ? this.nearTile((x, y) => x === w.x && y === w.y, me, true) : null; }
    if (verb === 'climb') return this.nearTile((x, y) => e.world.terrainAt(x, y) === T.Rock, me, false);
    return null;
  }
  /** a venture decision: go to the right place first, then do it with the body showing it, and only then get the result */
  start(verb: Verb, text?: string) {
    const r = this.r, e = r.engine, me = e.me, s = this.s;
    if (s.walking || s.doing) return; // already busy with one
    const fail = (msg: string) => { e.note({ kind: 'cannot', text: msg, valence: -0.05, importance: 1, topics: [verb] }); me.lastTurnTick = e.tick; };
    if (verb === 'boat' && s.raft) { const b = r.islands.begin(); if (!b.ok) return fail(b.msg ?? 'I cannot take the raft out now.'); }
    const site = this.siteFor(verb);
    if (site && Math.hypot(site.x - me.x, site.y - me.y) > 1.6) {
      const mv = e.act({ type: 'move_to', x: site.x, y: site.y });
      if (!mv.ok && !/already/i.test(mv.msg)) { r.islands.s.trip = null; return fail(verb === 'fish' ? 'I could not find a way down to the water.' : verb === 'climb' ? 'There is nothing high enough here to climb.' : 'I could not reach the water.'); }
      s.walking = { verb, text, tick: e.tick }; me.lastTurnTick = e.tick; return;
    }
    this.begin(verb, text);
  }
  private begin(verb: Verb, text?: string) {
    const e = this.r.engine, me = e.me, s = this.s;
    const pose = verb === 'boat' && s.raft ? ([this.r.islands.s.trip?.label ?? 'out on the raft', this.r.islands.s.trip?.to ? 8 : 5] as [string, number]) : WorldVerbs.POSE[verb];
    s.walking = null; me.lastTurnTick = e.tick;
    if (!pose) { this.finish(verb, text); return; }
    s.doing = { verb, text, tick: e.tick }; e.pose(pose[0], pose[1]);
  }
  private finish(verb: Verb, text?: string) {
    const e = this.r.engine, res = this.do(verb, text);
    if (!res.ok) e.note({ kind: 'cannot', text: res.msg, valence: -0.05, importance: 1, topics: [verb] });
    this.r.islands.s.trip = null;
  }
  /** every few ticks: arrive and begin, or finish when the doing is over */
  tickStage() {
    const e = this.r.engine, s = this.s;
    if (s.walking) { if (e.tick - s.walking.tick > 80) { s.walking = null; this.r.islands.s.trip = null; } else if (!e.busy) { const w = s.walking; this.begin(w.verb, w.text); } return; }
    if (s.doing && !e.busy) { const d = s.doing; s.doing = null; this.finish(d.verb, d.text); }
  }

  publicView() {
    const s = this.s;
    return {
      regions: s.regions.slice(-14).reverse(), marks: s.marks.slice(-20).reverse(), creatures: s.creatures.slice(-12), specimens: s.specimens.slice(-20).reverse(),
      beacons: s.beacons, machines: s.machines, shrines: s.shrines.length, raft: s.raft, visitors: s.visitors.slice(-6).reverse(),
      capsules: s.capsules.map((c) => ({ id: c.id, buriedDay: c.buriedDay, openDay: c.openDay, opened: !!c.opened, text: c.opened ? c.text : null })),
      /** what the 3D scene draws: only places and kinds (no private text) */
      scene: {
        marks: s.marks.slice(-24).map((m) => ({ id: m.id, kind: m.kind, x: m.x, y: m.y, hue: [...m.text].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 360, 7) })),
        beacons: s.beacons.map((b) => ({ x: b.x, y: b.y })), machines: s.machines.map((m) => ({ kind: m.kind, x: m.x, y: m.y })), shrines: s.shrines.map((h) => ({ x: h.x, y: h.y, gifts: h.gifts })),
        raft: s.raft, traps: s.traps.map((t) => ({ x: t.x, y: t.y })), capsules: s.capsules.filter((c) => !c.opened).map((c) => ({ x: c.x, y: c.y })), specimens: s.specimens.length,
      },
    };
  }
  promptLines(): string[] {
    const s = this.s, bits: string[] = [];
    if (s.regions.length) bits.push(`far places you know: ${s.regions.slice(-4).map((g) => g.name).join(', ')}`);
    if (s.creatures.length) bits.push(`creatures that know you: ${s.creatures.slice(-3).map((c) => `${c.name} (${c.note ?? 'a shape in the grass'})`).join(', ')}`);
    if (s.raft) bits.push('you have a raft');
    const open = s.capsules.filter((c) => !c.opened).length; if (open) bits.push(`${open} note${open > 1 ? 's' : ''} buried for later`);
    return [`THE WIDER WORLD (venture verbs: ${VERBS.join(', ')}): ${bits.join('; ') || 'you have not been past the edge yet'}.`];
  }
}
