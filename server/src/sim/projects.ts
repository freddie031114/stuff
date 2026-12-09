import type { World } from './world.js';
import type { CharacterState } from './state.js';
import { adjustRel } from '../agent/relationships.js';
import { freeSpot, addCreation } from './crafting.js';
import { recordGoalEvent } from './goals.js';

/** Joint projects: two villagers who like each other team up on something that ends up standing in the town. */
export interface Project {
  id: string;
  template: string;
  title: string;
  members: string[];
  place: string;
  count: number;
  target: number;
  status: 'active' | 'done';
  startedDay: number;
  doneDay?: number;
  product: { sub: string; name: string; desc: string; place: string };
}

interface Template {
  id: string;
  title: (names: string[]) => string;
  /** preferred pair of founders; otherwise any friendly pair */
  pair?: [string, string];
  place: string;
  target: number;
  product: Project['product'];
}

const TEMPLATES: Template[] = [
  { id: 'sign', pair: ['fenn', 'odd'], title: () => "A proper sign for Fenn's stall", place: 'market', target: 60, product: { sub: 'sign', name: "“Fenn's Fine Imports” sign", desc: 'Hand-lettered, slightly crooked, and entirely honest about the name.', place: 'market' } },
  { id: 'spoon', pair: ['odd', 'mira'], title: () => 'Trial of the soup spoon at the cafe', place: 'cafe', target: 55, product: { sub: 'invention', name: 'The Cafe Edition Soup Spoon', desc: 'Mira approves of it. Mira also hides it from the dishwasher.', place: 'cafe' } },
  { id: 'story_corner', pair: ['juniper', 'bea'], title: () => 'A story corner in the library', place: 'library', target: 55, product: { sub: 'book', name: 'Tall Tales as Told to Juniper', desc: 'Bea insists every word is true. Juniper has footnoted it anyway.', place: 'library' } },
  { id: 'pumpkin_patch', pair: ['pip', 'fenn'], title: () => 'A pumpkin patch with a sales plan', place: 'park', target: 60, product: { sub: 'flowers', name: 'The Pumpkin Patch & Honesty Box', desc: 'Take a pumpkin, leave a coin. Fenn is watching from the bench.', place: 'park' } },
  { id: 'mural', title: (n) => `A mural for the square (${n.join(' & ')})`, place: 'square', target: 70, product: { sub: 'mural', name: 'The Square Mural', desc: 'It shows everyone in town, roughly, and a lot of ducks.', place: 'square' } },
  { id: 'bunting', title: (n) => `Festival bunting (${n.join(' & ')})`, place: 'square', target: 50, product: { sub: 'bunting', name: 'Festival Bunting', desc: 'Strung across the square. It makes every Sunday look like a party.', place: 'square' } },
  { id: 'bench', title: (n) => `A new bench by the pond (${n.join(' & ')})`, place: 'pond', target: 55, product: { sub: 'bench', name: 'The Pond Bench', desc: 'Best seat for watching ducks, ripples and the occasional heron.', place: 'pond' } },
];

export const projectsOf = (w: World) => (w.state.flags.projects ??= []) as Project[];

const mutualAffinity = (w: World, a: string, b: string) => ((w.state.rels[`${a}>${b}`]?.affinity ?? 0) + (w.state.rels[`${b}>${a}`]?.affinity ?? 0)) / 2;

/** Midnight: maybe two friends decide to build something. */
export function maybeStartProject(w: World) {
  const all = projectsOf(w);
  const active = all.filter((p) => p.status === 'active');
  if (active.length >= 2 || !w.rng.chance(0.6)) return;
  const busy = new Set(active.flatMap((p) => p.members));
  const used = new Set(all.map((p) => p.template));
  const free = (id: string) => w.char(id) && !busy.has(id);
  // 1. a scripted pair who get along
  const cands = TEMPLATES.filter((t) => !used.has(t.id) && t.pair && free(t.pair[0]) && free(t.pair[1]) && mutualAffinity(w, t.pair[0], t.pair[1]) >= 10);
  // 2. else a friendly pair + a generic template
  let chosen: { t: Template; members: string[] } | null = cands.length ? { t: w.rng.pick(cands), members: [] } : null;
  if (chosen) chosen.members = [...chosen.t.pair!];
  else {
    const generic = TEMPLATES.filter((t) => !t.pair && !used.has(t.id));
    const pairs: Array<[string, string, number]> = [];
    for (const a of w.chars) for (const b of w.chars) if (a.id < b.id && free(a.id) && free(b.id)) pairs.push([a.id, b.id, mutualAffinity(w, a.id, b.id)]);
    pairs.sort((x, y) => y[2] - x[2]);
    if (generic.length && pairs.length && pairs[0][2] >= 20) chosen = { t: w.rng.pick(generic), members: [pairs[0][0], pairs[0][1]] };
  }
  if (!chosen) return;
  const names = chosen.members.map((m) => w.name(m));
  const p: Project = {
    id: `${chosen.t.id}-${w.time.day}`,
    template: chosen.t.id,
    title: chosen.t.title(names),
    members: chosen.members,
    place: chosen.t.place,
    count: 0,
    target: chosen.t.target,
    status: 'active',
    startedDay: w.time.day,
    product: chosen.t.product,
  };
  all.push(p);
  w.log('goal', `${names.join(' and ')} are teaming up: ${p.title}.`, { actors: p.members, place: p.place, importance: 5.5 });
  w.addTimeline('project', 'A joint project', `${names.join(' and ')}: ${p.title}.`, p.members);
  for (const id of p.members) w.remember(id, `${names.filter((n) => n !== w.name(id)).join('')} and I decided to work together on this: ${p.title}.`, { importance: 6, people: p.members.filter((m) => m !== id), place: p.place });
}

/** Called every tick: members working side by side move the project forward. */
export function tickProjects(w: World) {
  for (const p of projectsOf(w)) {
    if (p.status !== 'active') continue;
    const ms = p.members.map((id) => w.char(id)).filter(Boolean) as CharacterState[];
    if (ms.length < 2) continue;
    const here = ms.filter((c) => c.locationId === p.place && c.status !== 'sleeping' && c.status !== 'walking');
    if (here.length < 2) continue;
    p.count += 1;
    if (p.count % 4 === 0) for (const c of here) c.needs.purpose = Math.min(100, c.needs.purpose + 1.5);
    if (p.count % 6 === 0) {
      adjustRel(w.state.rels, ms[0].id, ms[1].id, { affinity: 0.7, trust: 0.5, familiarity: 0.6 }, w.state.tick);
      adjustRel(w.state.rels, ms[1].id, ms[0].id, { affinity: 0.7, trust: 0.5, familiarity: 0.6 }, w.state.tick);
    }
    if (p.count >= p.target) finish(w, p, ms);
  }
}

function finish(w: World, p: Project, ms: CharacterState[]) {
  p.status = 'done';
  p.doneDay = w.time.day;
  const spot = freeSpot(w, p.product.place);
  if (spot) addCreation(w, { name: p.product.name, desc: p.product.desc, locId: p.product.place, x: spot.x, y: spot.y, creator: ms[0].id, sub: p.product.sub });
  const names = ms.map((m) => m.profile.name).join(' and ');
  w.log('craft', `${names} finished their project: ${p.title}. “${p.product.name}” now stands in the ${w.locName(p.product.place)}.`, { actors: p.members, place: p.product.place, importance: 7 });
  w.addTimeline('project', 'Project finished', `${names}: ${p.title}.`, p.members);
  for (const c of ms) {
    c.moodResidue = Math.min(1, c.moodResidue + 0.35);
    c.needs.purpose = Math.min(100, c.needs.purpose + 25);
    w.remember(c.id, `We finished it: ${p.title}. ${p.product.desc}`, { importance: 8, people: p.members.filter((m) => m !== c.id), place: p.product.place });
  }
  adjustRel(w.state.rels, ms[0].id, ms[1].id, { affinity: 6, trust: 5 }, w.state.tick, 'built something together');
  adjustRel(w.state.rels, ms[1].id, ms[0].id, { affinity: 6, trust: 5 }, w.state.tick, 'built something together');
  recordGoalEvent(w, 'project_done', { project: p.template, members: p.members });
}

/** Lines for the decision context: members drift to their project in free hours. */
export function projectLines(w: World, c: CharacterState): string[] {
  const out: string[] = [];
  const h = w.time.hour + w.time.minute / 60;
  const job = c.profile.job;
  const onDuty = !!job && h >= job.start && h < job.end;
  if (onDuty || h < 8 || h >= 20.5) return out;
  for (const p of projectsOf(w)) {
    if (p.status !== 'active' || !p.members.includes(c.id)) continue;
    const mate = p.members.find((m) => m !== c.id);
    const other = mate ? w.char(mate) : undefined;
    if (!other || other.status === 'sleeping') continue;
    out.push(`Working on “${p.title}” with ${other.profile.name} (now on) @${p.place}`);
  }
  return out;
}

export function projectViews(w: World) {
  return projectsOf(w).map((p) => ({ id: p.id, title: p.title, members: p.members, place: p.place, progress: Math.round((p.count / p.target) * 100) / 100, status: p.status, startedDay: p.startedDay, doneDay: p.doneDay ?? null }));
}
