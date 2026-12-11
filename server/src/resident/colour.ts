import type { Resident } from './resident.js';
import { isRepeat, todaysTold } from './freshness.js';

/**
 * Colour for idle thoughts. When the instinct engine has nothing urgent to say ("Nothing pressing. I will wander."), most of the time
 * the thought is replaced by one that names something concrete from its own life: the interest it is deep in, the adventure it just had,
 * a dare it has not answered, something it invented, the person it met, the water, the windmill, the lantern. Only a small share of
 * thoughts stays generic filler, and a line is never used twice in a short while. Cosmetic only: the action is untouched.
 */
const URGENT = /\b(thirst|hungry|freez|cold|ill\b|sick|exhaust|starv|drink|eat|sleep|rest|full|fire will need|hurt)/i;

const BANK: Record<string, string[]> = {
  water: ['Where does the pond put the rain afterwards? I keep wondering where water goes.', 'I want to follow a stream all the way down, just to see where it gives up.', 'Water takes the shape of whatever holds it. I could learn something from that.'],
  gardens: ['The garden is up to something. I should check whether it has been plotting.', 'If I ask the soil nicely, will it grow me something I have not met yet?', 'Seeds are such a good idea. A whole plan, folded very small.'],
  weather: ['The sky has moods and I have not been introduced.', 'I keep trying to guess the weather and the weather keeps trying to surprise me. We are even.', 'Clouds are doing something again. I am taking notes.'],
  stories: ['A story is only a true thing that has not happened yet. I am working on one.', 'I should tell the fire a story tonight and see if it burns brighter.'],
  stones: ['I have been thinking about stones. They hold still better than anything I know.', 'That stone hummed again, I am nearly sure.'],
  'old things': ['Someone was here before me. I keep thinking about their hands.', 'What was here before me, and where did it go? I would like to dig more carefully.'],
  'the stars': ['Tonight I will count the stars again and lose count again. It is my favourite way to lose.', 'The stars wheel overhead as if nothing mattered. It is very restful.'],
  words: ['I have decided that naming a thing is a way of keeping it.', 'There should be a word for the smell of rain on warm stones. I am working on one.'],
  maps: ['I keep wondering what is past the last place I know.', 'A map is a promise that there is more. I want to make one.'],
  birds: ['The wren sings something different every morning. I think it is making it up.'],
  fire: ['The fire is a small hungry living thing and I am its friend.'],
  music: ['I hummed a tune and the hill hummed back. I will try again tomorrow.'],
  machines: ['I want to build something that works while I am asleep.', 'A windmill is just a way of asking the wind for a favour.'],
  light: ['Light does the nicest things to ordinary places. I wish I could keep some.'],
  dreams: ['Last night I dreamed again. I am going to remember more of it this time.'],
  animals: ['Somebody else lives here and they keep their own hours. I should leave something out.'],
  mushrooms: ['I wonder what the mushrooms talk about down there in the dark.'],
};
const fixI = (t: string) => t.replace(/\bi\b/g, 'I').replace(/\bi'(m|ll|ve|d)\b/g, "I'$1");
const generic = (name: string, blurb: string) => [`I keep coming back to ${name}: ${blurb}.`, `${name[0].toUpperCase()}${name.slice(1)} again. I could think about it all day, and I might.`];

/** concrete, first-person lines from the real state, best first; the caller picks one it has not used lately */
export function lifeThoughts(r: Resident): string[] {
  const out: string[] = [];
  const e = r.engine, day = e.time.day;
  const adv = r.adventures.s;
  out.push(...(r.sitelife?.thoughtLines() ?? []), ...(r.creatures?.thoughtLines() ?? []), ...(r.neighbors?.thoughtLines() ?? []));
  if (adv.pending) out.push(`I am still thinking about it: ${fixI(adv.pending.title.toLowerCase())}.`, `${adv.pending.title}. I should not be this excited.`);
  const last = adv.log[adv.log.length - 1];
  if (last && day - last.day <= 4) out.push(`I keep replaying it: “${fixI(last.title.toLowerCase())}”. Mostly the ${last.outcome === 'triumph' ? 'good' : last.outcome === 'strange' ? 'strange' : 'silly'} parts.`);
  const q = adv.dares.find((d) => d.status === 'queued');
  if (q) out.push(`${q.from} dared me to ${fixI(q.text.replace(/[.!]+$/, '').toLowerCase())}. I have not decided if I will.`);
  for (const i of r.interests.active.slice(0, 3)) { const b = BANK[i.name] ?? (i.from ? [`${i.name}. Two odd loves become one odd question: ${i.blurb}.`] : generic(i.name, i.blurb)); out.push(...b); if (i.depth >= 2) out.push(`I am deep down the rabbit hole of ${i.name} now and I do not want to come out.`); }
  out.unshift(...(r.inventions?.thoughtLines() ?? []));
  const inv = r.inventions.s.list.filter((x) => x.status !== 'discarded' && x.status !== 'disabled').slice(-2);
  for (const x of inv) out.push(...(x.kind === 'verb' ? [`I want to try “${x.name}” again, just to see if it still works.`] : [`I wonder whether my ${x.name} will work again tomorrow.`, `My ${x.name} is still my favourite thing I made up.`]));
  const v = r.verbs.s;
  const reg = v.regions[v.regions.length - 1]; if (reg) out.push(`${reg.name} is out there past the edge, and I know it exists because I stood in it.`);
  const cr = v.creatures[0]; if (cr) out.push(`I wonder what ${cr.name} is doing right now.`);
  const mk = v.marks[v.marks.length - 1]; if (mk) out.push(`My ${mk.kind} at ${mk.place} is still there. I check on it in my head.`);
  const g = r.inner.active[0]; if (g) out.push(`What I am trying to do: ${g.text}. It is a slow, nice kind of trying.`);
  const ppl = r.inner.relationships().find((p: any) => p.name);
  if (ppl) out.push(`${(ppl as any).name} said something to me that I have been turning over like a stone.`);
  const talk = r.neighbors?.s.log[r.neighbors.s.log.length - 1];
  if (talk && day - talk.day <= 2) { const l = talk.lines.find((x: any) => x.who && x.who !== 'Kami' && x.text); if (l) out.push(`${l.who} said, “${String(l.text).split(/\s+/).slice(0, 9).join(' ')}${String(l.text).split(/\s+/).length > 9 ? '…' : ''}” and I am still chewing on it.`); }
  const wk = r.works.list(3).find((x: any) => !x.finishedDay || e.time.day - x.finishedDay <= 6); if (wk) out.push(wk.finishedDay ? `My ${wk.kind} “${wk.title}” is finished. I read it to the fire.` : `Chapter by chapter, “${wk.title}” is getting longer than I planned.`);
  const w = e.state.weather.kind;
  if (/rain|storm|snow|fog/.test(w)) out.push(`The ${w} and I have an understanding: it makes things difficult and I notice it.`);
  const ws = r.workshop.publicView?.()?.project; if (ws?.title) out.push(`The ${ws.title} on my workshop is not finished. It will be better than I planned, or at least stranger.`);
  return out;
}

/** replace idle filler with something concrete from its life ~85% of the time; never repeat one used recently */
/** a line that only says which material is missing or which small job is next */
export const CHORE_LINE = /^(I need \d+ more|\d+ more |Off to find \d+|The fire is hungry too|I will make |I will craft |I wonder what happens if I put|I have not seen any .* I will explore|I need .*some are in the chest|The chest has|I put .* away earlier|I will build a |I will repair|My hands are full|Too much to carry)/i;
/** what the mind says while the hands are busy and it has nothing of its own yet: the real place, weather, season and light */
function workMind(r: Resident): string[] {
  const e = r.engine, me = e.me, w = e.state.weather.kind, place = e.placeLabel(me.x, me.y), season = e.time.season, h = e.time.hour;
  const part = h < 9 ? 'early morning' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : h < 21 ? 'evening' : 'night';
  return [
    `Hands busy, head wandering: the ${w === 'clear' ? 'open sky' : w} over the ${place} is worth a look.`,
    `Working in the ${part} light at the ${place}. It is the kind of ${season} light I would like to keep.`,
    `The ${place} does not mind me working. It has seen worse.`,
    `There is a rhythm to this. I could almost hum it, and now I am.`,
    `A good ${part} for getting things done, and for noticing that I am getting things done.`,
    `I wonder who first worked out that ${season} would come back every year.`,
    `${w === 'rain' || w === 'storm' ? 'Rain on my shoulders' : w === 'snow' ? 'Snow on my sleeves' : 'The air on my hands'}: I should write this feeling down.`,
    `While I work, the ${place} keeps changing a little. I keep missing the exact moment.`,
  ];
}
const WORK = new Set(['gather', 'craft', 'combine', 'take', 'store', 'build', 'repair']);
export function colourThought(r: Resident, d: { thought: string; action: { type: string } }, recent: string[], seed: number): string {
  const thought = d.thought;
  // chore lines are rationed: at most one in six thoughts (so at most two in twelve); the rest of the time the body works and the mind is on its interests
  if (WORK.has(d.action.type) && CHORE_LINE.test(thought)) {
    const lastSix = recent.slice(-6).filter((t) => CHORE_LINE.test(t)).length, lastTwelve = recent.slice(-11).filter((t) => CHORE_LINE.test(t)).length;
    if (lastSix === 0 && lastTwelve < 2) return thought;
    const told = todaysTold(r.engine.state.flags, r.engine.time.day);
    const all = [...lifeThoughts(r), ...workMind(r)].filter((t) => !CHORE_LINE.test(t));
    const pool = all.filter((t) => !isRepeat(t, recent, told)); const loose = all.filter((t) => !recent.slice(-12).includes(t));
    return pool.length ? pool[Math.floor((((seed * 40503) >>> 0) / 4294967296) * pool.length)] : loose.length ? loose[Math.floor((((seed * 40503) >>> 0) / 4294967296) * loose.length)]  : thought;
  }
  if (!['wander', 'observe'].includes(d.action.type) || URGENT.test(thought)) return thought; // the words must match what the body does
  const roll = ((seed * 2654435761) >>> 0) / 4294967296;
  if (roll < 0.15) return thought; // a little honest filler is fine
  const told = todaysTold(r.engine.state.flags, r.engine.time.day);
  const pool = lifeThoughts(r).filter((t) => !isRepeat(t, recent, told));
  if (!pool.length) return thought;
  return pool[Math.floor((((seed * 40503) >>> 0) / 4294967296) * pool.length)];
}
