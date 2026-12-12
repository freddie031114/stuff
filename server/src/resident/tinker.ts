import type { Resident } from './resident.js';
import { Rng, hashString } from '../util/rng.js';

/**
 * The tinkering habit: a steady source of new inventions that answer something real (a wish it cannot grant, cold hands, a dark night,
 * a thing it keeps forgetting), instead of one fixed pool that runs dry. Everything here only *proposes* an invention; `Inventions.invent`
 * still validates, caps and sandboxes it. Verb scripts only use the small requests the sandbox understands (say, give, mood, mark, ask,
 * remind, combine) and nothing reaches the real world.
 */
export interface Problem { tag: string; why: string; urgent: boolean }
export interface Idea { kind: 'item' | 'machine' | 'creature' | 'verb'; name: string; text: string; props?: Record<string, number>; script?: string; answers: string[]; /** a script that looks at the world with sense() */ sense?: boolean; /** why this one, in its own words, when it is not simply the pressing problem */ why?: string }

const clean = (s: string) => s.toLowerCase().replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 28);
const q = (s: string) => clean(s);

/** what is bothering it, or missing, right now (most pressing first) */
export function problems(r: Resident): Problem[] {
  const e = r.engine, me = e.me, t = e.time, out: Problem[] = [];
  for (const w of r.inventions.s.wishes) {
    if (w.status !== 'open') continue;
    const x = w.text.toLowerCase();
    if (/\b(raft|boat|cross)\b/.test(x)) out.push({ tag: 'water', why: `I kept wishing for ${w.text.replace(/^an? /, 'a ').replace(/[.]+$/, '')}`, urgent: true });
    else if (/\b(dig|digging|shovel|spade)\b/.test(x)) out.push({ tag: 'dig', why: `my hands were doing all the digging, and I wished for ${w.text.replace(/[.]+$/, '')}`, urgent: true });
    else out.push({ tag: 'wish', why: `I kept wishing for ${w.text.replace(/[.]+$/, '')}`, urgent: true });
  }
  if (me.needs.warmth < 50 || (t.season === 'winter' && t.daylight < 0.6)) out.push({ tag: 'cold', why: 'my hands kept going cold', urgent: true });
  if (t.daylight < 0.35) out.push({ tag: 'dark', why: 'the nights were too dark for my liking', urgent: true });
  if ((me.needs as any).social < 40) out.push({ tag: 'lonely', why: 'I wanted someone to ask things', urgent: false });
  if ((me.needs.curiosity ?? 50) < 40) out.push({ tag: 'bored', why: 'I was getting bored of my own corner', urgent: false });
  out.push({ tag: 'forget', why: 'I kept forgetting what I meant to go back to', urgent: false });
  return out;
}

const V = {
  sky: () => `function run(world){ var w = world.sense('weather'); var p = world.sense('timeofday'); var s = world.sense('season'); world.say('The sky in the ' + p + ' is doing ' + w + ', the way it does in ' + s + '.'); world.mood('curiosity', 2); }`,
  moon: () => `function run(world){ var m = world.sense('moon'); var p = world.sense('timeofday'); world.say('The moon is a ' + m + ' and, in the ' + p + ', it is busy being that.'); world.mood('creativity', 2); world.mood('curiosity', 1); }`,
  stock: () => `function run(world){ var r = world.sense('regions'); var b = world.sense('beacons'); var n = world.sense('neighbor'); var h = world.sense('headline'); world.say((r > 0 ? 'I know ' + r + ' places beyond home' + (b > 0 ? ' and keep ' + b + ' lights.' : '.') : 'Everything I know is still home.') + (n ? ' ' + n + ' is close.' : '') + (h ? ' Far off they were saying: ' + h : '')); world.mood('purpose', 2); }`,
  mark: (n: string) => `function run(world){ world.mark('${q(n)}, found on day ' + world.day); world.say('I marked the ${q(n)} on my map so that it stays found.'); world.mood('curiosity', 2); }`,
  ask: (n: string) => `function run(world){ if (world.near.length > 0) { world.ask(world.near[Math.floor(world.rand() * world.near.length)], 'what do you make of the ${q(n)}'); } else { world.say('Nobody was near, so I asked the air about the ${q(n)}. It said nothing, politely.'); } world.mood('social', 2); }`,
  count: () => `function run(world){ var n = 0; for (var k in world.inv) { n = n + world.inv[k]; } world.say(n > 0 ? 'I counted what I carry: ' + n + ' things, more than I thought.' : 'I counted my pockets. Empty. Very light.'); world.mood('purpose', 2); }`,
  remind: (n: string) => `function run(world){ world.remind('Go back and look at the ${q(n)}', 6); world.say('I tied a knot in my day so I would not forget the ${q(n)}.'); world.mood('purpose', 1); }`,
  combine: () => `function run(world){ if (world.kept.length >= 2) { var i = Math.floor(world.rand() * world.kept.length); var j = (i + 1) % world.kept.length; world.combine(world.kept[i], world.kept[j]); } else { world.say('I do not have two good things to put together yet.'); } }`,
  warm: () => `function run(world){ if (world.hour > 17 || world.weather === 'snow') { world.say('I rubbed two warm stones together in my head and my hands believed it.'); world.mood('comfort', 4); } else { world.say('I held my hands in the sun a while.'); world.mood('comfort', 2); } }`,
  stars: () => `function run(world){ var n = 2 + Math.floor(world.rand() * 6); world.say('I found ' + n + ' stars that I had not named yet.'); world.mood('curiosity', 3); world.mood('creativity', 2); }`,
  bank: () => `function run(world){ if (world.rand() < 0.5) { world.give('stick', 1); world.say('Under the bark there was a good stick, left over from yesterday.'); } else { world.say('I looked under the bark and found only my own curiosity.'); } world.mood('purpose', 2); }`,
  dig: () => `function run(world){ world.say('I pushed a broad stone against the ground and it gave way more easily than my hands.'); if (world.rand() < 0.5) { world.give('clay', 1); } world.mood('purpose', 3); }`,
  float: () => `function run(world){ world.say('I tied four reeds together and set them on the water. They held a leaf. A person is a different question.'); world.mood('curiosity', 3); world.mood('creativity', 3); }`,
};

/** ideas that answer a particular problem */
export const IDEAS: Idea[] = [
  { kind: 'verb', name: 'tell me what the sky is doing', text: 'ask the sky what it is up to and write down the answer', script: V.sky(), sense: true, answers: ['forget', 'bored', 'wish'], why: 'I kept looking up and not knowing what the sky was doing' },
  { kind: 'verb', name: 'what is the moon up to', text: 'ask after the moon and how much of it is there tonight', script: V.moon(), sense: true, answers: ['forget', 'dark', 'bored'], why: 'the moon kept changing and nobody told me' },
  { kind: 'verb', name: 'take stock of my world', text: 'count the places and lights I know, and who is near', script: V.stock(), sense: true, answers: ['forget', 'lonely'], why: 'I wanted to know how big my world had got' },
  { kind: 'machine', name: 'reed float', text: 'bundled reeds that hold a small load on the water; a start on the raft', props: { sturdy: 1 }, answers: ['water'] },
  { kind: 'verb', name: 'float a leaf test', text: 'try what floats before trusting my weight to it', script: V.float(), answers: ['water'] },
  { kind: 'item', name: 'flat digging stone', text: 'a flat stone with a good edge, so my hands can stop doing all the work', props: { sturdy: 3 }, answers: ['dig'] },
  { kind: 'verb', name: 'lever the ground', text: 'push a flat stone into the ground like a very slow spade', script: V.dig(), answers: ['dig'] },
  { kind: 'item', name: 'pocket sun', text: 'a warm round stone I carry to feel better about winter', props: { warmth: 3, light: 1 }, answers: ['cold'] },
  { kind: 'item', name: 'hand warmer', text: 'a clay cup of warm ash I can hold', props: { warmth: 3 }, answers: ['cold'] },
  { kind: 'verb', name: 'rub warm', text: 'warm the hands with a small thought of summer', script: V.warm(), answers: ['cold'] },
  { kind: 'item', name: 'moss lamp', text: 'glowing moss in a clay cup, for the dark hours', props: { light: 2, warmth: 1 }, answers: ['dark'] },
  { kind: 'item', name: 'firefly jar', text: 'a jar of the small lights that come out at dusk, borrowed for one night', props: { light: 2 }, answers: ['dark'] },
  { kind: 'verb', name: 'name the stars', text: 'count and name the stars I have not met yet', script: V.stars(), answers: ['dark', 'bored'], why: 'there were stars up there I still had no names for' },
  { kind: 'verb', name: 'count what I hold', text: 'count my pockets so nothing gets lost', script: V.count(), answers: ['forget', 'bored'], why: 'my pockets kept surprising me' },
  { kind: 'verb', name: 'tie a knot in the day', text: 'a note to my later self that I will actually find', script: V.remind('place I meant to return to'), answers: ['forget'], why: 'I kept forgetting what I meant to go back to' },
  { kind: 'verb', name: 'ask the neighbors', text: 'ask whoever is near what they make of the weather', script: V.ask('weather'), answers: ['lonely', 'bored'], why: 'I wanted to ask somebody what they made of things' },
  { kind: 'verb', name: 'mark it on my map', text: 'mark a place I liked so it stays found', script: V.mark('good place'), answers: ['forget', 'bored'], why: 'I kept finding good places and losing them again' },
  { kind: 'verb', name: 'look under the bark', text: 'look under bark for left-over sticks and secrets', script: V.bank(), answers: ['wish', 'bored'], why: 'I had a feeling someone had left a good stick behind' },
  { kind: 'verb', name: 'join two things', text: 'put two things I made together and see what they become', script: V.combine(), answers: ['wish', 'bored'], why: 'I was holding two things I had made and wondered what they would be as one' },
  { kind: 'machine', name: 'paper kite', text: 'a light frame and a long string, to ask the wind for a favour', props: { sturdy: 1, sound: 1 }, answers: ['bored', 'lonely'], why: 'Odo and Pim kept talking about their kite, and I wanted one that would really fly' },
  { kind: 'item', name: 'wind chime', text: 'sticks and stones on a string, to hear the wind think', props: { sound: 3, sturdy: 1 }, answers: ['bored', 'lonely'], why: 'the wind had a lot to say and nothing to say it with' },
  { kind: 'item', name: 'thinking stick', text: 'a smooth stick for walking next to a thought', props: { sturdy: 3 }, answers: ['wish', 'bored'], why: 'I wanted something to walk beside a thought with' },
  { kind: 'item', name: 'rain catcher', text: 'a bowl set out to keep a little of the storm', props: { sturdy: 2 }, answers: ['bored', 'wish'], why: 'I wanted to keep a little of the weather' },
  { kind: 'machine', name: 'sky mirror', text: 'a bowl of still water on a post, to watch clouds without craning', props: { light: 2 }, answers: ['bored'], why: 'my neck was tired of craning at clouds' },
  { kind: 'creature', name: 'lantern moth', text: 'a pale moth that brings its own small glow', props: { light: 2 }, answers: ['dark', 'lonely'] },
];

/** why each known invention exists, in its own words (also used to repair reasons recorded under older rules, when one reason was given to everything) */
export const REASONS: Record<string, string> = {
  'tell me what the sky is doing': 'I kept looking up and not knowing what the sky was doing', 'what is the moon up to': 'the moon kept changing and nobody told me', 'take stock of my world': 'I wanted to know how big my world had got',
  'moss lamp': 'the nights were too dark for my liking', 'lantern moth': 'I wanted something small to glow beside me', 'puddle sprite': 'the puddles seemed to have somebody in them', 'seed necklace': 'I wanted a very small garden I could wear',
  'sky mirror': 'my neck was tired of craning at clouds', 'ask the ground': 'I kept wondering what the ground was hiding', 'rain catcher': 'I wanted to keep a little of the weather', 'wind chime': 'the wind had a lot to say and nothing to say it with',
  'count what I hold': 'my pockets kept surprising me', 'mark it on my map': 'I kept finding good places and losing them again', 'join two things': 'I was holding two things I had made and wondered what they would be as one',
  'ask the neighbors': 'I wanted to ask somebody what they made of things', 'tie a knot in the day': 'I kept forgetting what I meant to go back to', 'look under the bark': 'I had a feeling someone had left a good stick behind', 'name the stars': 'there were stars up there I still had no names for',
  'thinking stick': 'I wanted something to walk beside a thought with', 'paper kite': 'Odo and Pim kept talking about their kite, and I wanted one that would really fly', 'pocket sun': 'my hands kept going cold', 'hand warmer': 'my hands kept going cold', 'bone whistle': 'I wanted to ask the hills a question',
};
const MATERIAL = ['moss', 'reed', 'clay', 'feather', 'shell', 'bark', 'pebble', 'twig', 'thistle', 'amber', 'wool', 'birch'];
const DEVICE: Array<{ n: string; kind: 'item' | 'machine'; p: Record<string, number>; why: string }> = [
  { n: 'lamp', kind: 'item', p: { light: 2 }, why: 'a little light of my own' }, { n: 'chime', kind: 'item', p: { sound: 3 }, why: 'something to listen to' },
  { n: 'warmer', kind: 'item', p: { warmth: 3 }, why: 'warm hands' }, { n: 'bell', kind: 'item', p: { sound: 4 }, why: 'a way to call across the field' },
  { n: 'cup', kind: 'item', p: { sturdy: 2, food: 1 }, why: 'holding small things' }, { n: 'charm', kind: 'item', p: { light: 1, sound: 1 }, why: 'luck, or at least company' },
  { n: 'weathervane', kind: 'machine', p: { sturdy: 2 }, why: 'asking the wind where it is going' }, { n: 'whirligig', kind: 'machine', p: { sound: 1, sturdy: 1 }, why: 'watching the wind do work' },
];
const SUBJECT = ['hill', 'pond', 'fox', 'cloud', 'big stone', 'old tree', 'creek', 'lantern', 'kite', 'north field'];

/** pick the next thing to invent: something that answers a problem when it can, otherwise a generated variation; null if it has everything */
export function chooseIdea(r: Resident, rng: Rng, probs: Problem[], have: Set<string>, wantVerb: boolean): { idea: Idea; because: string } | null {
  const tags = probs.map((p) => p.tag);
  const fits = (i: Idea) => !have.has(i.name) && i.answers.some((a) => tags.includes(a));
  const pool = IDEAS.filter(fits);
  const first = (kindOk: (i: Idea) => boolean) => {
    // more pressing problems first
    for (const p of probs) { const c = pool.filter((i) => i.answers.includes(p.tag) && kindOk(i)); const sv = c.filter((i) => i.sense); if (c.length) { const idea = rng.pick(sv.length && rng.chance(0.7) ? sv : c); return { idea, because: idea.why && ['forget', 'bored', 'lonely', 'wish'].includes(p.tag) ? idea.why : p.why }; } }
    return null;
  };
  const verbOk = (i: Idea) => i.kind === 'verb';
  const hit = (wantVerb ? first(verbOk) ?? first(() => true) : first((i) => i.kind !== 'verb') ?? first(() => true));
  if (hit) return hit;
  // generated variations, never short of names
  const interest = r.interests.active[0]?.name;
  const subj = clean(rng.pick(interest && rng.next() < 0.5 ? [interest, ...SUBJECT] : SUBJECT));
  const p0 = probs[0];
  for (let n = 0; n < 12; n++) {
    if (wantVerb) {
      const form = rng.pick(['mark', 'ask', 'remind'] as const);
      const name = form === 'mark' ? `map the ${subj}` : form === 'ask' ? `ask about the ${subj}` : `remember the ${subj}`;
      if (have.has(name)) continue;
      const script = form === 'mark' ? V.mark(subj) : form === 'ask' ? V.ask(subj) : V.remind(subj);
      return { idea: { kind: 'verb', name, text: form === 'mark' ? `mark the ${subj} so it stays found` : form === 'ask' ? `ask whoever is near what they think of the ${subj}` : `leave a note for later me about the ${subj}`, script, answers: [] }, because: form === 'mark' ? `I kept finding places like the ${subj} and losing them again` : form === 'ask' ? `I wanted to know what somebody thought of the ${subj}` : `the ${subj} would not leave my mind` };
    }
    const m = rng.pick(MATERIAL), d = rng.pick(DEVICE), name = `${m} ${d.n}`;
    if (have.has(name)) continue;
    return { idea: { kind: d.kind, name, text: `a ${d.n} made of ${m}, for ${d.why}`, props: d.p, answers: [] }, because: p0 && p0.tag !== 'forget' ? p0.why : `I wanted ${d.why}` };
  }
  return null;
}

/** the name of a combination of two kept things ("moss lamp" + "wind chime" = "moss chime") */
export function combinedName(a: string, b: string): string { const x = a.split(' ')[0], y = b.split(' ').slice(-1)[0]; return x === y ? `${x} twin` : `${x} ${y}`; }
export { hashString };
