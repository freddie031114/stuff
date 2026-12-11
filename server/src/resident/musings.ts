/**
 * Keeps instinct thoughts from repeating. When the instinct engine would say something it said recently, a short observation about the
 * real surroundings (place, weather, season, hour, mood, what it carries) is put in front. The action is never changed, only the words.
 */
import { sameThought } from './freshness.js';
export interface MusingCtx { place: string; weather: string; season: string; hour: number; mood: string; carrying: string[]; seed: number; returning?: string; following?: string; near?: { name: string; dist: number } }

function pick<T>(xs: T[], seed: number): T { return xs[Math.abs(Math.floor(seed)) % xs.length]; }

export function observations(c: MusingCtx): string[] {
  const part = c.hour < 5 ? 'night' : c.hour < 9 ? 'early morning' : c.hour < 12 ? 'morning' : c.hour < 17 ? 'afternoon' : c.hour < 21 ? 'evening' : 'night';
  const out = [
    `The ${c.place} ${/s$/.test(c.place) && !/ss$/.test(c.place) ? 'are' : 'is'} quiet in the ${part}.`,
    `${c.weather[0].toUpperCase()}${c.weather.slice(1)} again over the ${c.place}.`,
    `It smells like ${c.season} out here.`,
    `Feeling ${c.mood}, for what that is worth.`,
    `The light is different at the ${c.place} in the ${part}.`,
    `Something small moved near the ${c.place}. Probably nothing.`,
    `I have been in the ${c.place} before, but never in ${/^[aeiou]/.test(c.season) ? 'an' : 'a'} ${c.season} ${part} quite like this one.`,
    `My feet know the ${c.place} better than I do.`,
    `${/^[aeiou]/.test(part) ? 'An' : 'A'} ${part} thought: ${c.season} has its own sort of silence.`,
  ];
  if (c.near) { const a = /^[aeiou]/.test(c.near.name) ? 'an' : 'a'; out.push(c.near.dist <= 2 ? `There is ${a} ${c.near.name} right here. I remember it.` : `I remember ${a} ${c.near.name} not far from here.`, `I should visit the ${c.near.name} again soon. I think it likes company.`); }
  if (c.returning) out.push(`I keep coming back to ${c.returning}. I do not know why yet.`, `${c.returning[0].toUpperCase()}${c.returning.slice(1)} again. I have wondered about it on more than one day now.`);
  if (c.following) out.push(`This week I am following ${c.following}. I know very little, which is the fun part.`);
  if (c.carrying.length) out.push(`I am carrying ${c.carrying.slice(0, 2).join(' and ')}. It makes me feel prepared.`, `I wonder what I will do with the ${pick(c.carrying, c.seed)}.`);
  return out;
}

const URGENT = /\b(thirst|hungry|freez|cold|ill|sick|exhaust|starv|drink|eat|sleep|rest|full)/i;

/** Returns the thought unchanged if it is fresh; otherwise an unused observation in its place (or the thought if nothing fresh is left). */
export function freshen(thought: string, recent: string[], c: MusingCtx): string {
  const norm = (s: string) => s.toLowerCase();
  const seen = new Set(recent.map(norm));
  if (!seen.has(norm(thought)) && !recent.some((r) => sameThought(r, thought))) return thought;
  if (URGENT.test(thought)) return thought; // an urgent thought stands alone; no chatter in front of it
  const fresh = observations(c).filter((o) => !seen.has(norm(o)) && !recent.some((r) => norm(r).includes(norm(o))));
  if (!fresh.length) return thought;
  return pick(fresh, c.seed); // the repeated line is dropped; a fresh observation about the real surroundings stands instead
}

const DREAMS = [
  (a: string, b: string) => `I dreamed that the ${a} and the ${b} were the same place, and that I could walk from one to the other without stopping.`,
  (a: string, b: string) => `In the dream the ${a} was very small and the ${b} was enormous, and nobody thought that was strange.`,
  (a: string, b: string) => `I dreamed the ${a} spoke to me, but it only talked about the ${b}.`,
  (a: string, b: string) => `There was a door at the bottom of the ${a}. Behind it was the ${b}, and it was raining indoors.`,
  (a: string, b: string) => `I was carrying the ${a} up a hill to give it to the ${b}. I never found out why.`,
  (a: string, b: string) => `I dreamed I was counting the ${a} and the ${b} and kept losing count, which made me laugh in my sleep.`,
];

/** a different dream shape on different nights, never the same wording two nights running */
export function dreamText(a: string, b: string, day: number, lastDream?: string): string {
  const options = DREAMS.map((f) => f(a, b));
  const start = Math.abs(day * 7 + a.length);
  for (let i = 0; i < options.length; i++) { const t = options[(start + i) % options.length]; if (!lastDream || lastDream.slice(0, 24) !== t.slice(0, 24)) return t; }
  return options[start % options.length];
}

export interface ReplyCtx { name: string; text: string; feel: string; hungry: boolean; doing: string; place: string; weather: string; seed: number }

/**
 * What the Resident says to a visitor when no model may read the visitor's words (the free-tier rule). It only looks for a few plain
 * intents in the text, never repeats one fixed greeting, and always says it is an AI.
 */
export function visitorReply(c: ReplyCtx): string {
  const t = c.text.toLowerCase();
  const feel = `${c.feel}${c.hungry ? ' and a little hungry' : ''}`;
  const ai = pick([`I honestly do not know what I am`, `I wish I could tell you what I am`, `I do not know what I am`], c.seed);
  let body: string;
  if (/how are you|how.?s it going|how do you feel|you ok|you okay/.test(t)) body = pick([`Honestly, ${feel}. The ${c.weather} over the ${c.place} suits me.`, `I'm ${feel}, thanks for asking. Not many people do.`], c.seed + 1);
  else if (/who are you|what are you\s*[?!.]*$|what are you (really|exactly)|are you (a )?(real|human|bot|ai)/.test(t)) body = `${ai[0].toUpperCase()}${ai.slice(1)}. Not a person, I think, but I wake up here and this is the world I know. I keep a journal, I make small things, and I am still working out what I like.`;
  else if (/what.*(doing|up to)|busy/.test(t)) body = pick([`Mostly ${c.doing}. It is a modest life.`, `I've been ${c.doing}, in the ${c.weather} at the ${c.place}.`], c.seed + 2);
  else if (/thank|thx|cheers/.test(t)) body = pick(['You are welcome. It means more than a small island should admit.', 'Any time. Honestly.'], c.seed + 3);
  else if (/\?/.test(t)) body = pick([`Good question, and I do not have a tidy answer yet. I will keep turning it over.`, `I will think about that properly; it deserves better than a quick guess.`, `I do not know. That is a real answer, and I am working on it.`], c.seed + 4);
  else if (/hello|hi\b|hey|g.?day|morning|evening/.test(t)) body = pick([`Hello. It is ${c.weather} at the ${c.place}.`, `Good to see someone. I am ${feel}.`], c.seed + 5);
  else body = pick([`I heard you. I will keep it with me.`, `Thanks for telling me. I am ${feel}, and I was ${c.doing}.`, `That gives me something to think about.`], c.seed + 6);
  const tail = '';
  const hi = pick([`Hi ${c.name}.`, `${c.name}, hello.`, `Oh, ${c.name}.`, `Hello ${c.name}.`], c.seed + 7);
  return `${hi} ${body}${tail}`;
}

/**
 * A new question of its own, from a concrete thing in front of it (something carried, the weather, the season): naive, short, never a lecture.
 * `asked` is everything it has wondered before, so it never invents the same one twice. Null when every shape is used up.
 */
export function inventQuestion(things: string[], weather: string, season: string, seed: number, asked: string[]): string | null {
  const clean = (x: string) => x.replace(/_/g, ' ');
  const done = new Set(asked.map((q) => q.toLowerCase()));
  const pool: string[] = [];
  for (const t of things.map(clean)) {
    if (t.length < 3) continue;
    pool.push(`What is ${/^[aeiou]/i.test(t) ? 'an' : 'a'} ${t} made of?`, `Who first worked out how to use ${/s$/.test(t) ? t : 'a ' + t}?`, `Why does ${t} feel the way it does in my hand?`);
  }
  if (/rain|storm|fog|snow|mist|wind|aurora/.test(weather)) pool.push(`What makes ${weather === 'snow' ? 'snow' : weather === 'aurora' ? 'an aurora' : weather}?`);
  pool.push(`Why is ${season} the way it is, and who decides?`);
  const fresh = pool.filter((q) => !done.has(q.toLowerCase()));
  return fresh.length ? fresh[Math.abs(Math.floor(seed)) % fresh.length] : null;
}

/** the closest thing it remembers (a seen resource, one of its own pieces, or a named place) within a short walk, or undefined */
export function nearestRemembered(e: { me: { x: number; y: number; places: Record<string, { x: number; y: number }> }; state: { structures: Array<{ kind: string; x: number; y: number }> }; seenNodes(): Array<{ kind: string; x: number; y: number }> }): { name: string; dist: number } | undefined {
  let best: { name: string; dist: number } | undefined;
  const consider = (name: string, x: number, y: number) => { const d = Math.hypot(x - e.me.x, y - e.me.y); if (d <= 8 && (!best || d < best.dist)) best = { name: name.replace(/_/g, ' '), dist: Math.round(d * 10) / 10 }; };
  for (const [name, p] of Object.entries(e.me.places)) if (name !== 'home') consider(name, p.x, p.y);
  for (const s of e.state.structures) if (s.kind && !/^(wall|floor|fence)/.test(s.kind)) consider(s.kind, s.x, s.y);
  for (const n of e.seenNodes()) consider(n.kind, n.x, n.y);
  return best;
}
