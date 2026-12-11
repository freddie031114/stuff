import type { Resident } from './resident.js';
import { Rng } from '../util/rng.js';

/**
 * Kami's side of a talk with a neighbor, composed from its real state (the interest it is deep in, what it last thought, its last
 * adventure, a thing it invented and uses, its song, the kite, what the neighbor just said) instead of one stock line. Never the same
 * reply twice in ten talks. Pure and cheap: no model call; the model path for whole exchanges lives in neighbors.ts.
 */
export type NbTag = 'friendship' | 'rivalry' | 'crush' | 'debt' | 'project' | 'gossip';
const norm = (s: string) => s.toLowerCase().replace(/[^a-z ]/g, '').replace(/\s+/g, ' ').trim();
/** lower-case the first letter to join after a name, but never the pronoun "I" ("I", "I'd", "I'll") or a name */
const lc = (s: string) => (/^I(\s|'|’|$)/.test(s) || /^[A-Z][a-z]+\b/.test(s) && /^(Odo|Mira|Pim|Kami)\b/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));
const CHORE = /\b(need \d|more (branch|stone|flint|reeds|log)|will make|hungry|thirsty|cold|tired|sleep|eat the|carrying)\b/i;

/** things it could truly say about its own life right now, each one about a real noun */
export function stateLines(r: Resident, other: string): string[] {
  const out: string[] = [];
  const e = r.engine, day = e.time.day;
  const i = r.interests.active[0];
  if (i) out.push(`I have been stuck on ${i.name} all week. I keep wondering about ${i.blurb.replace(/^(the |a )/, '')}.`, `Do you ever lose a whole afternoon to ${i.name}? I did, and I would do it again.`);
  const t = [...r.orch.thoughts].reverse().find((x) => x && !CHORE.test(x) && x.length > 24 && x.length < 120);
  if (t) out.push(`I was thinking, just before you came: ${lc(t.replace(/^["“]|["”]$/g, ''))}`);
  const adv = r.adventures.s.log[r.adventures.s.log.length - 1];
  if (adv && day - adv.day <= 5) out.push(`I tried to ${lc(adv.title.replace(/[.!]+$/, ''))} ${day - adv.day <= 1 ? 'yesterday' : 'the other day'}. I will tell you the true version if you promise not to laugh.`, `Ask me about the time I tried to ${lc(adv.title.replace(/[.!]+$/, ''))}. My knees still have thoughts.`);
  const inv = r.inventions.s.list.find((x) => (x.status === 'kept' || x.status === 'trial') && x.kind !== 'verb' && x.uses > 0);
  if (inv) out.push(`My ${inv.name} is still working. Come by after dark and see it.`, `I have used my ${inv.name} ${inv.uses} time${inv.uses === 1 ? '' : 's'} now. It has not let me down yet, which is more than I can say for my knees.`);
  const work = r.works.list(4).find((x: any) => x.kind === 'song' || x.kind === 'poem' || x.kind === 'story');
  if (work) out.push(`I have a ${work.kind} called “${work.title}”. It is not finished, but the fire has heard most of it.`);
  const cr = r.creatures?.thoughtLines?.() ?? []; if (cr.length) out.push(cr[0].replace(/^I /, 'I think I ').slice(0, 130));
  const post = r.sitelife?.cardsToday?.().slice(-1)[0]; if (post) out.push(`I looked out of the window this morning. ${post.text.split(/(?<=[.!?])\s+/)[0]}`);
  const raft = (r.voyage?.s.stage as string | undefined);
  if (raft === 'gather') out.push('I am building a raft. Four logs, some cordage and a lot of hope. Do you know a good tree?'); else if (raft === 'done' && r.voyage.s.island) out.push(`I have been across the water. There is an island, ${r.voyage.s.island}. I named it myself.`);
  out.push('The fire keeps its opinion to itself, but it burned well today.', `The weather has been trying to talk me out of ${e.time.season}, and failing.`);
  return out.filter((x) => !/\bundefined\b/.test(x) && !x.includes(other + other));
}

const REACT: Record<NbTag, string[]> = {
  friendship: ['It is good to see a face that is not a stone.', 'Sit down. You look like you have walked a long way to say something small.', 'I was hoping somebody would turn up.'],
  rivalry: ['I will stay out of it. Loudly, from a distance, with commentary.', 'You two could settle it with a race. I would bet on the weather.'],
  crush: ['Is that so? Go and say it to them, not to me. I am only a good listener.', 'I did not notice anything. I notice everything, but not that.'],
  debt: ['Keep the lantern as long as it is lighting something good.', 'Lanterns are like stories: they belong to wherever they are being used.'],
  project: ['If it leans, lean with it. That is how kites work.', 'Show me the knot. I have opinions about knots.'],
  gossip: ['I did not hear that, and I will remember it forever.', 'That is exactly what the pond said.'],
};
const ASKS = ['What do you think?', 'What would you have done?', 'Have you ever done something like that?', 'Tell me one thing you noticed today.', 'Which would you pick?'];

/** the reply, never one used in the last ten talks (`recent`), shaped by what the neighbor and Kami's own day gave it */
export function kamiSide(r: Resident, other: string, said: string, tag: NbTag, rng: Rng, recent: string[]): string {
  const state = stateLines(r, other), react = REACT[tag] ?? REACT.friendship;
  const seen = new Set(recent.map(norm));
  const make = (): string => {
    const a = rng.pick(state), b = rng.pick(react), k = rng.next();
    const ask = (t: string) => (/\?\s*$/.test(t) ? '' : rng.pick(ASKS));
    if (k < 0.4) return `${a} ${rng.chance(0.4) ? ask(a) : ''}`.trim();
    if (k < 0.75) return `${b} ${a}`;
    return `${other}, ${lc(b)} ${rng.chance(0.5) ? ask(b) : ''}`.trim();
  };
  for (let n = 0; n < 40; n++) { const t = make().replace(/\s+/g, ' ').trim(); if (t.length < 200 && !seen.has(norm(t)) && !/\bundefined\b/.test(t)) return t; }
  return `${rng.pick(react)} (Day ${r.engine.time.day + 1}, ${r.engine.time.label}.)`;
}
