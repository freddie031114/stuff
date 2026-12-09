import type { CharacterProfile } from '@town/shared';
import type { World } from './world.js';
import { newCharacterState } from './state.js';
import { NewcomerSchema, type NewcomerOut } from '../llm/schemas.js';
import { newcomerPrompt } from '../agent/prompts.js';
import { HOUSE_IDS, isWalkable } from '../world/map.js';
import { createFact, learn } from '../agent/gossip.js';
import { cleanGenerated } from '../safety/sanitize.js';
import { TILE } from '@town/shared';

const JOB_HOURS: Record<string, [number, number]> = { cafe: [9, 17], library: [10, 16], market: [9, 15], workshop: [9, 16], park: [9, 15] };

function slug(name: string): string {
  return name.toLowerCase().replace(/[^a-z]+/g, '').slice(0, 14) || 'guest';
}

function freeHouse(w: World): string | null {
  const taken = new Set(w.chars.map((c) => c.profile.home));
  return HOUSE_IDS.find((h) => !taken.has(h)) ?? null;
}

/** Where the coach drops them: the road tile nearest the map edge. */
function gatePoint(w: World) {
  let best = { x: 19, y: 19 };
  let bd = Infinity;
  for (let y = 0; y < w.map.height; y++)
    for (let x = 0; x < w.map.width; x++) {
      if (w.map.tiles[y * w.map.width + x] !== TILE.ROAD || !isWalkable(w.map, x, y)) continue;
      const d = Math.min(x, y, w.map.width - 1 - x, w.map.height - 1 - y);
      if (d < bd) (bd = d), (best = { x, y });
    }
  return best;
}

const clean = (s: string, n: number) => cleanGenerated(s, n);

export function profileFrom(w: World, out: NewcomerOut, home: string): CharacterProfile {
  let id = slug(out.name);
  while (w.char(id)) id += 'x';
  const loc = out.jobLocation !== 'none' ? out.jobLocation : null;
  const [start, end] = loc ? JOB_HOURS[loc] : [0, 0];
  const rng = w.rng;
  return {
    id,
    name: clean(out.name, 30),
    age: out.age,
    pronouns: clean(out.pronouns, 20),
    appearance: { ...out.look, height: Math.round((0.9 + rng.next() * 0.2) * 100) / 100, build: Math.round((0.95 + rng.next() * 0.2) * 100) / 100 },
    personality: clean(out.personality, 400),
    traits: out.traits.map((t) => clean(t, 30)),
    backstory: clean(out.backstory, 500),
    job: loc ? { title: clean(out.jobTitle, 60), location: loc, start, end, wage: 2 } : null,
    goals: { short: out.shortGoals.map((g) => clean(g, 120)), long: out.longGoals.map((g) => clean(g, 120)) },
    quirks: out.quirks.map((q) => clean(q, 120)),
    speechStyle: clean(out.speechStyle, 300),
    home,
    secret: { text: clean(out.secret, 300), shame: 5, confession: `Between us... ${clean(out.secret, 280)}` },
    catchphrases: out.catchphrases.map((q) => clean(q, 80)),
  };
}

/** Maybe a stranger arrives. Called at game-midnight. */
export async function maybeArrive(w: World, finishedDay: number): Promise<boolean> {
  const cfg = w.cfg;
  if (w.chars.length >= cfg.maxCharacters) return false;
  const home = freeHouse(w);
  if (!home) return false;
  if (finishedDay < 2) return false;
  const last = (w.state.flags.lastArrivalDay as number | undefined) ?? -99;
  if (finishedDay - last < 3) return false;
  if (!w.rng.chance(cfg.newcomerChancePerDay)) return false;

  const ctx = { existingNames: w.chars.map((c) => c.profile.name), traits: w.chars.flatMap((c) => c.profile.traits), day: finishedDay };
  let out: NewcomerOut;
  try {
    out = await w.llm.call({ kind: 'newcomer', system: 'You invent new characters for a cosy small-town simulation.', prompt: newcomerPrompt(ctx), context: ctx, schema: NewcomerSchema, smart: true, maxTokens: 900 }, w.rng);
  } catch (e) {
    console.error('[newcomer] generation failed:', (e as Error).message);
    return false;
  }
  if (w.chars.some((c) => c.profile.name.toLowerCase() === out.name.toLowerCase())) return false;
  const profile = profileFrom(w, out, home);
  const pos = gatePoint(w);
  const st = newCharacterState(profile, pos);
  st.coins = 45;
  st.locationId = null;
  st.action = 'arriving in town';
  w.state.chars[profile.id] = st;
  w.state.charOrder.push(profile.id);
  // their secret exists from the start
  const f = createFact(w, 'secret', profile.secret.text, profile.id, profile.id);
  ((w.state.flags.secretFacts ??= {}) as Record<string, number>)[profile.id] = f.id;
  learn(w, profile.id, f, null, { silent: true });
  w.state.flags.lastArrivalDay = finishedDay;
  (w.state.flags.arrivals ??= [] as string[]).push(profile.id);

  const job = profile.job ? ` and will be working as the ${profile.job.title.toLowerCase()} at the ${w.locName(profile.job.location)}` : '';
  w.log('arrival', `${profile.name} has arrived in Tiny Town${job}. “${clean(out.arrivalLine, 200)}”`, { actors: [profile.id], importance: 8 });
  w.addTimeline('arrival', `${profile.name} arrives`, `${profile.backstory}`, [profile.id]);
  w.remember(profile.id, `I arrived in Tiny Town today and moved into ${w.locName(home)}. ${out.arrivalLine}`, { importance: 8, place: home });
  for (const o of w.chars) if (o.id !== profile.id) w.remember(o.id, `A newcomer called ${profile.name} has moved to town (${profile.job?.title ?? 'no fixed job'}).`, { importance: 5, people: [profile.id] });
  return true;
}
