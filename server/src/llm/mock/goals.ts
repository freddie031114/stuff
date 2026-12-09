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

/** Offline replacement for the "pick a new goal" call: a per-character pool, never repeating a goal. */
export function mockGoal(ctx: { id: string; term: 'short' | 'long'; current: string[]; history: string[] }, rng: Rng): { text: string } {
  const used = new Set([...ctx.current, ...ctx.history].map((s) => s.toLowerCase()));
  const own = (POOL[ctx.id]?.[ctx.term] ?? []).filter((g) => !used.has(g.toLowerCase()));
  const gen = GENERIC[ctx.term].filter((g) => !used.has(g.toLowerCase()));
  const pool = own.length ? own : gen.length ? gen : [`Do something kind for a neighbour (${ctx.history.length + 1})`];
  return { text: rng.pick(pool) };
}
