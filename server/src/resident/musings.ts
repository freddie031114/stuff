/**
 * Keeps instinct thoughts from repeating. When the instinct engine would say something it said recently, a short observation about the
 * real surroundings (place, weather, season, hour, mood, what it carries) is put in front. The action is never changed, only the words.
 */
export interface MusingCtx { place: string; weather: string; season: string; hour: number; mood: string; carrying: string[]; seed: number }

function pick<T>(xs: T[], seed: number): T { return xs[Math.abs(Math.floor(seed)) % xs.length]; }

export function observations(c: MusingCtx): string[] {
  const part = c.hour < 5 ? 'night' : c.hour < 9 ? 'early morning' : c.hour < 12 ? 'morning' : c.hour < 17 ? 'afternoon' : c.hour < 21 ? 'evening' : 'night';
  const out = [
    `The ${c.place} is quiet in the ${part}.`,
    `${c.weather[0].toUpperCase()}${c.weather.slice(1)} again over the ${c.place}.`,
    `It smells like ${c.season} out here.`,
    `Feeling ${c.mood}, for what that is worth.`,
    `The light is different at the ${c.place} in the ${part}.`,
    `Something small moved near the ${c.place}. Probably nothing.`,
    `I have been in the ${c.place} before, but never in ${c.weather} ${c.season} ${part}.`,
    `My feet know the ${c.place} better than I do.`,
    `A ${part} thought: ${c.season} has its own sort of silence.`,
  ];
  if (c.carrying.length) out.push(`I am carrying ${c.carrying.slice(0, 2).join(' and ')}. It makes me feel prepared.`, `I wonder what I will do with the ${pick(c.carrying, c.seed)}.`);
  return out;
}

/** Returns the thought unchanged if it is fresh; otherwise an unused observation + the thought (or the thought if nothing fresh is left). */
export function freshen(thought: string, recent: string[], c: MusingCtx): string {
  const norm = (s: string) => s.toLowerCase();
  const seen = new Set(recent.map(norm));
  if (!seen.has(norm(thought))) return thought;
  const fresh = observations(c).filter((o) => !seen.has(norm(o)) && !recent.some((r) => norm(r).includes(norm(o))));
  if (!fresh.length) return thought;
  return `${pick(fresh, c.seed)} ${thought}`;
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
