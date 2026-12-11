import type { Resident } from './resident.js';
import { Rng, hashString } from '../util/rng.js';

/**
 * What Kami is drawn to. Interests are discovered (from a find, a read, a chat, a dream, something it made), grow with attention
 * ("rabbit hole depth"), fade when ignored, come back when something rekindles them, and sometimes collide into one odd new project.
 * Survival needs are only mood colour; the day's intention and its project come from the strongest interest.
 * Everything is derived from its own episodes and words, with no model call, so it costs nothing.
 */
export interface Interest {
  id: number; name: string; blurb: string; /** how I got into this */ origin: string;
  strength: number; depth: number; bornDay: number; lastDay: number; status: 'active' | 'dormant';
  /** set when two interests merged into this one */ from?: [string, string];
}
export interface InterestState { list: Interest[]; next: number; lastCollideDay: number; seen: number }

/** [name, words that point at it, how it sounds when it grows] — the vocabulary of things a wanderer might fall for */
const TOPICS: Array<[string, RegExp, string]> = [
  ['stones', /stone|rock|pebble|boulder|flint|hum(?:ming)?\b/i, 'the way stones sit, hum and remember'],
  ['the stars', /star|night sky|constellation|moon|aurora|comet/i, 'the lights that wheel overhead'],
  ['birds', /bird|wren|crow|feather|song at dawn|nest/i, 'who is singing, and what about'],
  ['fire', /fire|flame|ember|spark|kindl|hearth/i, 'the small hungry living thing in the hearth'],
  ['water', /river|stream|pond|lake|rain|puddle|spring\b|tide|wave/i, 'where water goes and what it carries'],
  ['maps', /map|edge of|beyond|border|horizon|far hill|path to/i, 'what is past the last place I know'],
  ['mushrooms', /mushroom|fung|toadstool|spore/i, 'the quiet things that grow in the dark'],
  ['weather', /storm|thunder|fog|mist|wind|snow|frost|weather|cloud/i, 'the sky as a mood I cannot predict'],
  ['music', /song|sing|hum a|tune|melody|rhythm|drum|whistle/i, 'sound that arranges itself into feeling'],
  ['stories', /story|tale|myth|legend|once upon|chapter/i, 'making things true by telling them'],
  ['gardens', /garden|seed|sprout|bloom|flower|harvest|soil/i, 'coaxing things out of the ground'],
  ['glaciers', /glacier|ice sheet|iceberg|frozen|permafrost/i, 'slow giants of ice, in far-off places'],
  ['animals', /fox|deer|rabbit|creature|tracks?\b|paw|beast/i, 'who else lives here, and what they want'],
  ['old things', /ruin|ancient|old stone|relic|buried|dig|dug|shard|carved/i, 'what was here before me'],
  ['light', /light|shadow|glow|sunset|sunrise|dusk|dawn|reflect/i, 'how light changes everything it touches'],
  ['machines', /wheel|gear|windmill|lever|pulley|contraption|machine|kite/i, 'making the world do work for me'],
  ['words', /word|name for|naming|letter|write|journal|poem/i, 'what a name does to a thing'],
  ['numbers', /count|pattern|how many|symmetry|spiral|triangle|geometry/i, 'the patterns that hide in plain things'],
  ['dreams', /dream|asleep|sleepwalk|nightmare/i, 'the place I go when I stop'],
  ['the sea', /\bsea\b|ocean|shore|coast|salt\b|boat|raft/i, 'the huge water at the edge of everything'],
];
const SEEDS = ['stones', 'birds', 'the stars', 'water', 'fire', 'weather', 'light'];
const ORIGIN_LEAD = ['I first noticed it when', 'It started when', 'I got into it after', 'It crept up on me when'];

const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
/** words that belong to the world outside; an origin story must never quote them */
const LEAK = /\b(AI|A\.I\.|artificial|simulation|simulated|model|server|owner|program|bot|token|prompt|language model|human)\b/i;
/** how an interest began, told in its own words with the real subject filled in; it never quotes a title, a page or what anyone said */
const HOW: Record<string, string[]> = {
  find: ['I turned up something strange while looking around, and it left me wondering about {b}', 'I found a small odd thing and could not stop turning it over; after that I kept thinking about {b}', 'I came across something half-buried, and my head filled up with {b}'],
  read: ['I came across a story about far-off places, and the part about {b} stuck to me', 'I read something through one of the windows and could not shake {b}', 'I read a few lines I did not fully understand, and they were about {b}'],
  dream: ['I woke from a dream I could not shake, and it was full of {b}', 'I dreamed about {b} and carried it around all morning'],
  made: ['I was busy making something and my hands kept drifting toward {b}', 'I made something with my hands and, halfway through, began to wonder about {b}'],
  saw: ['I was out walking and could not stop thinking about {b}', 'I was out walking, and something on the way set me wondering about {b}', 'I stopped on a walk to look at something and found myself wondering about {b}', 'the light fell on something ordinary one evening and, afterwards, all I could think about was {b}', 'I sat still for a while for no reason, and {b} wandered in and stayed', 'I noticed something small at the edge of my day, and it grew into {b}', 'something I passed by every day suddenly looked like a question about {b}', 'I was thinking about nothing in particular, and {b} came and sat down beside me'],
  chat: ['a stranger stopped to talk, and somewhere in it I began to wonder about {b}'],
};
export function originStory(lead: string, kind: string, text: string, blurb: string, salt = ''): string {
  const opts = HOW[kind] ?? HOW.saw, b = blurb.replace(/[.!?]+$/, '');
  const pick = opts[hashString(`${kind}:${b}:${text.slice(0, 20)}:${salt}`) % opts.length];
  return `${lead} ${pick.replace('{b}', b)}.`;
}

export class Interests {
  constructor(private r: Resident) {
    const f = r.engine.state.flags;
    f.interests ??= { list: [], next: 1, lastCollideDay: -9, seen: 0 } satisfies InterestState;
  }
  get s(): InterestState { return this.r.engine.state.flags.interests as InterestState; }
  get active(): Interest[] { return this.s.list.filter((i) => i.status === 'active').sort((a, b) => b.strength - a.strength); }
  top(): Interest | null { return this.active[0] ?? null; }

  /** something happened: see whether it points at an interest (new, growing, or reviving) */
  notice(text: string, day: number, kind = 'saw'): Interest | null {
    for (const [name, re, blurb] of TOPICS) {
      if (!re.test(text)) continue;
      let it = this.s.list.find((i) => i.name === name);
      if (!it) {
        const rng = new Rng(hashString(`${name}:${day}:${this.s.next}`));
        const lead = rng.pick(ORIGIN_LEAD);
        it = { id: this.s.next++, name, blurb, origin: originStory(lead, kind, text, blurb), strength: 28, depth: 0, bornDay: day, lastDay: day, status: 'active' };
        this.s.list.push(it); if (this.s.list.length > 14) this.prune();
        this.r.mem.addJournal({ day, tick: this.r.engine.tick, kind: 'note', title: `A new interest: ${name}`, text: it.origin + ` I keep wondering about ${blurb}.` });
      } else {
        it.strength = clamp(it.strength + (it.strength > 75 ? 2 : it.strength > 55 ? 4 : 8), 0, 94); it.lastDay = day; it.depth = Math.min(5, it.depth + (it.strength > 55 ? 0.25 : 0.08));
        if (it.status === 'dormant') { it.status = 'active'; it.strength = Math.max(it.strength, 40); this.r.mem.addJournal({ day, tick: this.r.engine.tick, kind: 'note', title: `Back to ${name}`, text: `I had put ${name} down for a while, and now it has found me again.` }); }
      }
      return it;
    }
    return null;
  }

  /** once a day: read what happened, let attention shape strengths, drop the forgotten, maybe let two interests collide */
  onNewDay(day: number) {
    const e = this.r.engine;
    if (!this.s.list.length) for (const n of SEEDS.slice(0, 2 + (hashString(String(e.state.seed)) % 2))) { const t = TOPICS.find((x) => x[0] === n)!; this.s.list.push({ id: this.s.next++, name: n, blurb: t[2], origin: 'I do not remember a first time. It was just always there, the way a window is.', strength: 34, depth: 0, bornDay: day, lastDay: day, status: 'active' }); }
    for (const ep of this.r.mem.episodesSince(e.tick - 150)) {
      if (ep.id <= this.s.seen) continue; this.s.seen = Math.max(this.s.seen, ep.id);
      if (ep.importance < 3 || ep.kind === 'chat' && ep.importance < 4) continue;
      this.notice(ep.text, day, ep.kind === 'chat' ? 'chat' : ep.kind === 'dream' ? 'dream' : /found|discover/.test(ep.kind) ? 'find' : /learn|read|follow/.test(ep.kind) ? 'read' : /made|craft|built/.test(ep.kind) ? 'made' : 'saw');
    }
    for (const it of this.s.list) {
      const idle = day - it.lastDay;
      // a thing you love a lot gets a little tiresome; a thing you ignore fades faster than one you touched yesterday
      it.strength = clamp(it.strength - (idle > 3 ? 4 : idle > 0 ? 2.5 : 1.5) - (it.strength > 85 ? 3 : 0));
      if (LEAK.test(it.origin)) it.origin = originStory('It started when', 'chat', it.origin, it.blurb);
      else if (/[“"]/.test(it.origin)) it.origin = originStory(ORIGIN_LEAD[hashString(it.name) % ORIGIN_LEAD.length], 'saw', it.name, it.blurb);
      if (it.status === 'active' && it.strength < 12) it.status = 'dormant';
    }
    // two origins must not open with the same words: re-tell the later one
    const opened = new Set<string>();
    for (const it of [...this.s.list].sort((a, b) => a.bornDay - b.bornDay || a.id - b.id)) {
      if (it.from || /^I do not remember/.test(it.origin) || /two things I love/.test(it.origin)) continue;
      const key = it.origin.toLowerCase().replace(/[^a-z ]/g, '').split(/\s+/).slice(0, 12).join(' ');
      if (opened.has(key)) { const lead = ORIGIN_LEAD[hashString(it.name + day) % ORIGIN_LEAD.length]; for (let k = 0; k < 6; k++) { const o = originStory(lead, 'saw', it.name, it.blurb, `${day}:${k}`); const key2 = o.toLowerCase().replace(/[^a-z ]/g, '').split(/\s+/).slice(0, 12).join(' '); if (!opened.has(key2)) { it.origin = o; break; } } }
      opened.add(it.origin.toLowerCase().replace(/[^a-z ]/g, '').split(/\s+/).slice(0, 12).join(' '));
    }
    this.compete(day);
    this.collide(day);
    const top = this.top();
    if (top && top.strength > 48 && !this.r.inner.active.length) this.r.inner.addGoal(`go deeper into ${top.name}`, top.origin, 'explore', day);
  }

  /** attention is limited: only two or three interests can be strong at once; the rest cool off, and now and then it puts a strong one down */
  private compete(day: number) {
    const act = this.active;
    act.forEach((it, rank) => { if (rank >= 3) it.strength = clamp(it.strength - (rank - 2) * 3); });
    const strong = this.active.filter((i) => i.strength > 60);
    // never more than three strong at once: the one it has attended to least recently is put down (strength stops it staying on top forever)
    while (strong.length > 3) {
      const drop = strong.sort((a, b) => a.lastDay - b.lastDay || a.strength - b.strength).shift()!;
      drop.strength = 20; drop.status = 'dormant';
      this.r.mem.addJournal({ day, tick: this.r.engine.tick, kind: 'note', title: `Putting ${drop.name} down`, text: `I have been carrying too many loves at once. I am setting ${drop.name} down for a while. It knows where to find me.` });
    }
  }

  /** two strong, different interests can fuse into one odd project ("stones + music") */
  private collide(day: number) {
    if (day - this.s.lastCollideDay < 4) return;
    const a = this.active.filter((i) => i.strength > 40 && !i.from);
    if (a.length < 2) return;
    const rng = new Rng(hashString(`collide:${day}:${a.length}`));
    const [x, y] = [a[0], a[rng.int(1, Math.min(2, a.length - 1))]];
    const name = `${x.name} and ${y.name}`;
    if (this.s.list.some((i) => i.name === name)) return;
    this.s.lastCollideDay = day;
    const it: Interest = { id: this.s.next++, name, blurb: `what happens when ${x.name} meets ${y.name}`, origin: `It came from two things I love running into each other: ${x.name} (${x.blurb}) and ${y.name} (${y.blurb}).`, strength: 52, depth: 1, bornDay: day, lastDay: day, status: 'active', from: [x.name, y.name] };
    this.s.list.push(it);
    this.r.mem.addJournal({ day, tick: this.r.engine.tick, kind: 'note', title: `A strange idea: ${name}`, text: `${it.origin} What if I tried to make something that is both? I cannot stop thinking about it.` });
    this.r.inner.addGoal(`make something that is both ${x.name} and ${y.name}`, it.origin, 'create', day);
  }
  private prune() { const keep = [...this.s.list].sort((a, b) => b.strength - a.strength).slice(0, 12).map((i) => i.id); this.s.list = this.s.list.filter((i) => keep.includes(i.id)); }

  /** a plain sentence the daily rhythm can use */
  pull(): string | null { const t = this.top(); return t ? `I keep being drawn back to ${t.name}${t.depth >= 2 ? ' (I am deep down that rabbit hole)' : ''}` : null; }
  publicView() { return this.s.list.map((i) => ({ id: i.id, name: i.name, blurb: i.blurb, origin: i.origin, strength: Math.round(i.strength), depth: Math.round(i.depth * 10) / 10, since: i.bornDay + 1, status: i.status, from: i.from })).sort((a, b) => b.strength - a.strength); }
  promptLines(): string[] { const a = this.active.slice(0, 3); return a.length ? [`WHAT YOU ARE DRAWN TO RIGHT NOW (your own interests; follow them, they matter more than chores): ${a.map((i) => `${i.name} (${i.blurb})`).join('; ')}.`] : []; }
}
