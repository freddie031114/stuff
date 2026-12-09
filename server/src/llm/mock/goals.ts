import type { Rng } from '../../util/rng.js';

const POOL: Record<string, { short: string[]; long: string[] }> = {
  mira: {
    short: ['Teach Pip to bake a proper scone', 'Redecorate the cafe window for the festival', 'Host a quiet tea for the whole town'],
    long: ['Put the cafe on the map of the whole valley', 'Finally write down grandma\'s recipes'],
  },
  odd: {
    short: ['Build a lamp for the Library', 'Invent a kettle that whistles in tune', 'Teach Pip how the clockwork works'],
    long: ['Win the Contraption Prize at last', 'Build something Juniper would actually keep'],
  },
  juniper: {
    short: ['Start a reading corner in the square', 'Reorganise the poetry shelf by mood', 'Write the first page of a new story'],
    long: ['Get the whole town reading', 'Write a novel that is actually finished'],
  },
  fenn: {
    short: ['Paint a proper sign for the stall', 'Win the pumpkin contest by fair means (mostly)', 'Find out what honest scales feel like'],
    long: ['Own a real shop with a real sign', 'Be someone people trust'],
  },
  pip: {
    short: ['Plant a row of sunflowers by the pond', 'Find out where the fireflies go', 'Teach Bea the names of the flowers'],
    long: ['Become the head gardener', "See what's beyond the hills"],
  },
  bea: {
    short: ['Write down the kraken story for the library shelf', 'Teach someone a sea shanty', 'Find the best fishing spot on the pond'],
    long: ["Pass her stories on to someone who'll tell them right", 'See the sea one more time'],
  },
};

const GENERIC = {
  short: ['Learn the names of everyone in town', 'Bring a gift to a friend', 'Find a favourite spot by the pond', 'Try every dish on the cafe menu'],
  long: ['Make this town a proper home', 'Be remembered fondly by everyone here', 'Leave something lasting in the square'],
};

const SOCIAL_SHORT = [
  (n: string) => `Spend a whole afternoon with ${n}`,
  (n: string) => `Learn ${n}'s favourite story`,
  (n: string) => `Cook something for ${n}`,
  (n: string) => `Ask ${n} for advice, and actually take it`,
  (n: string) => `Make ${n} laugh out loud`,
];
const SOCIAL_LONG = [(n: string) => `Become ${n}'s closest friend`, (n: string) => `Plan something big with ${n}`];
const THEME: Record<string, string[]> = {
  cafe: ['Invent a new cafe special', 'Fill the cafe with flowers for a week', 'Learn every regular\'s usual order'],
  library: ['Read every book on the bottom shelf', 'Start a lending box in the square', 'Find the oldest book in town'],
  workshop: ['Build a toy for the festival', 'Fix every broken bench in town', 'Make a music box that actually plays'],
  market: ['Haggle a fair deal for once', 'Learn where the apples really come from', 'Open the stall early on market day'],
  park: ['Grow something nobody has grown here before', 'Count every tree in the park', 'Build a bird feeder and name the regulars'],
  pond: ['Learn the pond\'s ducks by name', 'Sketch the pond in all four weather types', 'Skip a stone exactly seven times'],
};

/** Offline replacement for the "pick a new goal" call: a per-character pool, never repeating a goal. */
export function mockGoal(ctx: { id: string; term: 'short' | 'long'; current: string[]; history: string[]; job?: string | null; others?: string[] }, rng: Rng): { text: string } {
  const used = new Set([...ctx.current, ...ctx.history].map((s) => s.toLowerCase()));
  const fresh = (xs: string[]) => xs.filter((g) => !used.has(g.toLowerCase()));
  const own = fresh(POOL[ctx.id]?.[ctx.term] ?? []);
  if (own.length) return { text: rng.pick(own) };
  const gen = fresh(GENERIC[ctx.term]);
  const themed = ctx.term === 'short' ? fresh(Object.values(THEME).flat()) : [];
  const social = ctx.others?.length ? fresh((ctx.term === 'short' ? SOCIAL_SHORT : SOCIAL_LONG).map((f) => f(rng.pick(ctx.others!)))) : [];
  const pool = [...gen, ...themed, ...social];
  if (pool.length) return { text: rng.pick(pool) };
  const old = ctx.history.length ? rng.pick(ctx.history).replace(/^(Try again|Once more): /, '') : 'be kind';
  return { text: `Once more, but better: ${old.charAt(0).toLowerCase()}${old.slice(1)}`.slice(0, 118) };
}
