import type { Resident } from './resident.js';
import { PIECES } from './data.js';
import { DAYS_PER_SEASON } from './state.js';

/**
 * The ladder of wonders: a long list of "first time" milestones that unlock over the days (a first fire, a first boat, a first friend,
 * a first thing that lasted a season, a trip to the edge...). Each one records the day, a one-line story and a small celebration.
 * It is also a quiet source of goals: the next rung up is something the mind may decide to reach for.
 * Everything is detected from state the world already keeps; nothing here changes how the world plays.
 */
interface Ctx { r: Resident; day: number; first: (kind: string, like?: string) => number | null; moment: (kind: string, like: string) => number | null }
interface Rung { /** 2 = act two (needs the beacon, bridge, kite, raft...) */ act?: 2; /** an act-two rung is only hinted when this is true */ ready?: (c: Ctx) => boolean; id: string; title: string; goal: string; why: string; line: string; check: (c: Ctx) => number | null }
/** the day the oldest piece of that kind was put up (a piece keeps the day it was built) */
const built = (c: Ctx, fn: string): number | null => { const ds = c.r.engine.state.structures.filter((p) => PIECES[p.kind]?.fn === fn).map((p) => p.day).filter((d) => typeof d === 'number'); return ds.length ? Math.min(...ds) : null; };
const D = (n: number | null | undefined) => (typeof n === 'number' ? n : null);

export const RUNGS: Rung[] = [
  { id: 'fire', title: 'First fire', goal: 'Make a fire that lasts a whole night', why: 'The dark is easier with a small hungry friend to sit beside.', line: 'It made fire, and the night got a little less big.', check: (c) => c.moment('build', 'First fire%') ?? c.first('build', 'Built a fire%') ?? built(c, 'fire') },
  { id: 'shelter', title: 'First shelter', goal: 'Build a real shelter with a roof and walls', why: 'I want somewhere that is mine when the weather turns.', line: 'It built a place with a roof, and stood inside it listening to the rain not come in.', check: (c) => c.moment('build', 'First shelter%') ?? c.first('build', 'Built a wall%') ?? built(c, 'wall') },
  { id: 'garden', title: 'First seeds in the ground', goal: 'Plant something and wait for it', why: 'Seeds are such a good idea.', line: 'It planted a seed and promised to be patient.', check: (c) => D(c.first('plant')) },
  { id: 'harvest', title: 'First harvest', goal: 'Bring in a harvest from my own garden', why: 'Growing my own food feels like freedom.', line: 'The garden paid it back: the first thing it grew went into its own hands.', check: (c) => D(c.first('harvest')) },
  { id: 'craft', title: 'First thing made by hand', goal: 'Make something with my own hands', why: 'Making things is when I feel most like myself.', line: 'It made a thing that had not existed that morning.', check: (c) => D(c.first('craft')) ?? D(c.first('make')) },
  { id: 'place', title: 'First place with a name', goal: 'Give a place a proper name', why: 'Naming a thing is a way of keeping it.', line: 'It gave a place a name, and the place seemed to stand a little straighter.', check: (c) => D(c.first('name_place')) },
  { id: 'discovery', title: 'First discovery', goal: 'Work out something nobody told me', why: 'Every new recipe changes what is possible.', line: 'It worked something out all on its own and told the empty air about it.', check: (c) => D(c.first('discovery')) },
  { id: 'learned', title: 'First thing learned from far away', goal: 'Look something up in the far-off windows', why: 'There is a whole world in the windows.', line: 'It looked through a window at somewhere far off and came back knowing something new.', check: (c) => D(c.first('learned')) },
  { id: 'window', title: 'First time at its workshop window', goal: 'Make something at the workshop', why: 'The workshop shows far places and lets me make things.', line: 'It sat at the workshop and the window answered.', check: (c) => D(c.first('computer')) },
  { id: 'sky', title: 'First wonder in the sky', goal: 'Stay up and watch the sky', why: 'The sky keeps doing things when I am not looking.', line: 'The sky did something astonishing and it was there to see.', check: (c) => c.moment('sky', '%') },
  { id: 'aurora', title: 'The lights in the sky', goal: 'Wait for the ribbons of light', why: 'I heard they come on clear cold nights.', line: 'Ribbons of green and violet slid across the sky and it forgot to blink.', check: (c) => ((c.r.wonders.s.seenSky as any)?.aurora ? c.day : null) },
  { id: 'rainbow', title: 'A rainbow', goal: 'Walk toward a rainbow', why: 'It looked close enough to touch.', line: 'The rain stopped and a rainbow stood in the air.', check: (c) => ((c.r.wonders.s.seenSky as any)?.rainbow ? c.day : null) },
  { id: 'meteors', title: 'A night of falling stars', goal: 'Count falling stars', why: 'I want to make a wish on every one.', line: 'Stars kept falling, one after another, and it made a wish on every one.', check: (c) => ((c.r.wonders.s.seenSky as any)?.meteors ? c.day : null) },
  { id: 'snow', title: 'The first snow', goal: 'Watch the first snow come down', why: 'Everything goes quiet and new.', line: 'The first snow came down without a sound and the world went quiet.', check: (c) => ((c.r.wonders.s.seenSky as any)?.snowfall ? c.day : null) },
  { id: 'mystery', title: 'A mystery solved', goal: 'Solve a mystery of this island', why: 'I cannot stop thinking about it.', line: 'All the little clues stood up and made a shape. It solved the mystery.', check: (c) => D(c.first('mystery_solved')) },
  { id: 'find', title: 'First hidden thing found', goal: 'Find something hidden', why: 'Things hide where nobody is looking.', line: 'It found something that had been hiding, and felt very clever.', check: (c) => D(c.first('found')) },
  { id: 'neighbor', title: 'First neighbor', goal: 'Meet someone who comes from elsewhere', why: 'It is quiet here; I would like someone to remember me.', line: 'Someone came walking in from far off, and the island had more than one person on it.', check: (c) => { const a = c.r.neighbors.s.n.filter((n) => n.arrived >= 0).map((n) => n.arrived); return a.length ? Math.min(...a) : null; } },
  { id: 'talk', title: 'First real conversation', goal: 'Talk with a neighbor by the fire', why: 'Someone else\'s voice is a different kind of weather.', line: 'It sat by the fire with a neighbor and talked until the fire needed wood.', check: (c) => (c.r.neighbors.s.n.some((n) => n.talks > 0) ? c.day : null) },
  { id: 'friend', title: 'First friend', goal: 'Make a real friend', why: 'I would like someone to remember me.', line: 'It realised, quite suddenly, that it had a friend.', check: (c) => (c.r.neighbors.s.n.some((n) => n.relKami >= 40) || (c.r.verbs.s.creatures ?? []).some((x) => x.trust >= 60) ? c.day : null) },
  { id: 'lantern', title: 'The lantern comes home', goal: 'Get the borrowed lantern back', why: 'It is not about the lantern. It is a little about the lantern.', line: 'The borrowed lantern came back, polished and proud.', check: (c) => (c.r.neighbors.s.lanternBack ? c.day : null) },
  { id: 'kite', title: 'A kite that flies', goal: 'Help finish the kite', why: 'A kite is only a way of asking the wind for a favour.', line: 'The kite went up and stayed up, tugging like a happy animal.', check: (c) => (c.r.neighbors.s.kite >= 6 ? c.day : null) },
  { id: 'wild', title: 'First wild neighbor', goal: 'Sit still until something wild comes close', why: 'Somebody else lives here and keeps their own hours.', line: 'Something wild came close and decided not to run.', check: (c) => (Object.keys(c.r.creatures.s.seen).length ? c.day : null) },
  { id: 'fox', title: 'A fox that stayed', goal: 'Win the trust of the fox', why: 'It watches me politely. I would like to be watched more.', line: 'The fox sat nearby and did not leave. That is as close to a hug as a fox gets.', check: (c) => ((c.r.creatures.s.list.some((x) => x.kind === 'fox' && x.trust > 40) || (c.r.verbs.s.creatures ?? []).some((x) => x.name === 'fox' && x.trust > 40)) ? c.day : null) },
  { id: 'boat', title: 'First boat', goal: 'Build a raft and cross the water', why: 'There is a whole shore I have only seen from here.', line: 'It built a raft, and the water held.', check: (c) => (c.r.verbs.s.raft ? c.day : null) },
  { id: 'edge', title: 'A trip to the edge', goal: 'Walk to the edge of the map', why: 'I keep wondering what is past the last place I know.', line: 'It stood at the edge of everything it knew and looked at what was beyond.', check: (c) => D(c.r.verbs.s.regions[0]?.day) },
  { id: 'regions', title: 'Five places beyond the edge', goal: 'Find five places past the edge', why: 'A map is a promise that there is more.', line: 'It has now been to five places nobody told it about.', check: (c) => (c.r.verbs.s.regions.length >= 5 ? c.day : null) },
  { id: 'carve', title: 'First carving', goal: 'Leave a mark that stays', why: 'Something that is there when I am not.', line: 'It carved a mark, and the world agreed to keep it.', check: (c) => D(c.r.verbs.s.marks.find((m) => m.kind === 'carving')?.day) },
  { id: 'paint', title: 'First painting', goal: 'Paint something with real colour', why: 'Light does nice things to ordinary places.', line: 'It painted something and stepped back and liked it.', check: (c) => D(c.r.verbs.s.marks.find((m) => m.kind === 'painting')?.day) },
  { id: 'lasted', title: 'A mark that lasted a season', goal: 'Leave a mark that lasts a season', why: 'I want to see what time does to it.', line: 'A mark it made a whole season ago is still there, and a little more itself.', check: (c) => { const m = c.r.verbs.s.marks.find((x) => c.day - x.day >= DAYS_PER_SEASON); return m ? m.day + DAYS_PER_SEASON : null; } },
  { id: 'beacon', title: 'First beacon', goal: 'Light a beacon on a hill', why: 'So anyone out there knows someone is here.', line: 'It lit a beacon, and the dark had a small bright answer.', check: (c) => (c.r.verbs.s.beacons.length ? c.day : null) },
  { id: 'machine', title: 'First machine', goal: 'Build something that works while I sleep', why: 'A windmill is a way of asking the wind for a favour.', line: 'It built a machine, and the machine did its job without being asked twice.', check: (c) => (c.r.verbs.s.machines.length ? c.day : null) },
  { id: 'capsule', title: 'A time capsule buried', goal: 'Bury something for a later me', why: 'Letters to myself are the only mail I get.', line: 'It buried something for a later self to find.', check: (c) => (c.r.verbs.s.capsules.length ? c.day : null) },
  { id: 'cabinet', title: 'A cabinet of curiosities', goal: 'Start a cabinet of small wonders', why: 'Some things are too good to leave on the ground.', line: 'It put its first specimen in the cabinet and labelled it carefully.', check: (c) => (c.r.verbs.s.specimens.length ? c.day : null) },
  { id: 'invention', title: 'First thing it made up', goal: 'Invent something nobody has seen', why: 'There should be more kinds of things.', line: 'It made up something new, and the world made room for it.', check: (c) => (c.r.inventions.s.list.length ? c.day : null) },
  { id: 'works', title: 'An invention that works', goal: 'Make an invention that actually works', why: 'Trying it carefully is half the fun.', line: 'Something it invented was tried, kept and trusted.', check: (c) => (c.r.inventions.s.list.some((i) => i.status === 'kept') ? c.day : null) },
  { id: 'adventure', title: 'First adventure', goal: 'Do something a little reckless', why: 'I want something to tell.', line: 'It did something a little reckless and lived to tell it.', check: (c) => (c.r.adventures.s.log.length ? c.day : null) },
  { id: 'triumph', title: 'An adventure that went right', goal: 'Have an adventure that turns out well', why: 'Sometimes the daring thing is the right one.', line: 'It took a risk and the risk paid off in the nicest way.', check: (c) => (c.r.adventures.s.log.some((a) => a.outcome === 'triumph') ? c.day : null) },
  { id: 'visitor', title: 'First visitor', goal: 'Talk to someone who stopped by', why: 'Someone else\'s thoughts are a different kind of weather.', line: 'Someone stopped by to talk, and it remembered the whole conversation.', check: (c) => D(c.first('chat')) ?? D(c.first('visit')) },
  { id: 'gift', title: 'First gift', goal: 'Be given something', why: 'It is nice to be thought of.', line: 'Someone left it a gift, and it kept the wrapping.', check: (c) => D(c.first('gift')) },
  { id: 'vote', title: 'The watchers decide', goal: 'See what the watchers choose', why: 'A little help is welcome.', line: 'The people watching voted, and it let them steer, just a bit.', check: (c) => D(c.first('poll')) },
  { id: 'finished', title: 'A long project finished', goal: 'Finish a long piece of work', why: 'A thing worth making takes more than one day.', line: 'It finished something that took days, and set it down very carefully.', check: (c) => c.moment('creation', 'Finished:%') },
  { id: 'goal', title: 'First goal reached', goal: 'Reach a goal I set myself', why: 'To know I can.', line: 'It set itself a goal and then, to its own surprise, reached it.', check: (c) => c.moment('goal', 'Goal reached') },
  { id: 'season', title: 'A whole season', goal: 'Live through a full season', why: 'I want to see what the island does with time.', line: 'A whole season went by, and it was there for all of it.', check: (c) => (c.day >= DAYS_PER_SEASON ? DAYS_PER_SEASON : null) },
  { id: 'winter', title: 'First winter survived', goal: 'Get through the winter', why: 'The cold is only a long argument.', line: 'It made it through its first winter, thinner and prouder.', check: (c) => (c.day >= DAYS_PER_SEASON * 4 ? DAYS_PER_SEASON * 4 : null) },
  { id: 'day50', title: 'Fifty days', goal: 'See day fifty', why: 'Numbers are a way of being proud.', line: 'Fifty days of mornings. It counted them on its fingers and ran out of fingers.', check: (c) => (c.day >= 50 ? 50 : null) },
  { id: 'day100', title: 'One hundred days', goal: 'See day one hundred', why: 'A hundred is a very round number.', line: 'A hundred days. It sat very still and let that sink in.', check: (c) => (c.day >= 100 ? 100 : null) },

  // ------------------------------------------------------------------ act two: what the new things make possible
  { act: 2, id: 'a2beacon', title: 'Its own light, seen from far away', goal: 'Look back at my beacon from the water', why: 'I want to know how far a small light goes.', line: 'From out on the water it saw its own beacon, small and stubborn, and said hello to it. The beacon, being a beacon, did not reply.', check: (c) => D(c.r.act2.s.done.beaconseen), ready: (c) => c.r.projects.get('beacon')?.stage === 'done' && !!c.r.verbs.s.raft },
  { act: 2, id: 'a2vigil', title: 'A night at the beacon', goal: 'Spend a whole night by the beacon', why: 'A light should have company.', line: 'It stayed up all night beside the beacon. By morning nobody could say which of them had been keeping the other awake.', check: (c) => D(c.r.act2.s.done.beaconnight), ready: (c) => c.r.projects.get('beacon')?.stage === 'done' },
  { act: 2, id: 'a2bridge', title: 'Across the rope bridge', goal: 'Cross the rope bridge to the far bank', why: 'A bridge is only a promise until somebody walks it.', line: 'It crossed the rope bridge, and then crossed back to make sure the first crossing was true. The bridge swayed politely both times.', check: (c) => D(c.r.act2.s.done.bridge), ready: (c) => c.r.projects.get('bridge')?.stage === 'done' },
  { act: 2, id: 'a2kite', title: 'A kite flown with a friend', goal: 'Fly the kite with a neighbor holding the string', why: 'Kites are better when somebody else is worried about them.', line: 'The kite went up with a neighbor holding the string, crooked and glad. It was agreed afterwards that the kite did most of the work.', check: (c) => D(c.r.act2.s.done.kiteshared), ready: (c) => c.r.projects.get('kite')?.stage === 'done' },
  { act: 2, id: 'a2teach', title: 'Teaching a neighbor', goal: 'Teach a neighbor one thing I invented', why: 'A thing is more real when somebody else makes it wrong.', line: 'It taught a neighbor one of its inventions. A few days later the neighbor said it back, slightly improved and extremely smug.', check: (c) => D(c.r.act2.s.done.teach), ready: (c) => c.r.inventions.s.list.some((i) => i.status === 'kept') },
  { act: 2, id: 'a2lantern', title: 'A lantern night for everyone', goal: 'Gather all three neighbors for a night of lanterns', why: 'The island has never been all in one place at once.', line: 'Odo, Mira and Pim all sat in one ring of lanterns. The argument about whose was brightest lasted until the fire gave up.', check: (c) => D(c.r.act2.s.done.lantern), ready: (c) => c.r.neighbors.s.lanternBack || c.r.inventions.s.list.some((i) => i.status === 'kept') },
  { act: 2, id: 'a2bottle', title: 'A message in a bottle', goal: 'Send a message in a bottle and wait for an answer', why: 'It is the only post that arrives by surprise.', line: 'A bottle it had sent out to sea came back with an answer written under its question. It read it four times, which is the correct amount.', check: (c) => D(c.r.act2.s.done.bottle), ready: (c) => c.r.verbs.s.regions.length >= 1 },
  { act: 2, id: 'a2map', title: 'A map of its own island', goal: 'Draw a map of everything I have found', why: 'A map is a way of keeping a place from wandering off.', line: 'It drew its island from its own marks, shores and lights. The map came out crooked in all the right places.', check: (c) => D(c.r.act2.s.done.map), ready: (c) => c.r.verbs.s.marks.length + c.r.verbs.s.regions.length >= 3 },
  { act: 2, id: 'a2named', title: 'A creature named by the watchers', goal: 'Let the watchers name a creature', why: 'Names are gifts people give to things that cannot ask.', line: 'The people watching named one of the wild creatures. It answered to the name straight away, which was either luck or good manners.', check: (c) => D(c.r.act2.s.done.namedcreature) },
  { act: 2, id: 'a2shorenight', title: 'A night on another shore', goal: 'Spend a night on the far shore', why: 'I want to see my own fire from the outside.', line: 'It slept on the other shore. It woke to find the world exactly where it had left it, only seen from the back.', check: (c) => D(c.r.act2.s.done.shorenight), ready: (c) => !!c.r.verbs.s.raft },
  { act: 2, id: 'a2third', title: 'A third shore', goal: 'Find a third shore across the water', why: 'Two shores is a coincidence; three is a coast.', line: 'It found a third shore across the water. After that the far side stopped being a single place and started being a coast.', check: (c) => D(c.r.act2.s.done.thirdshore), ready: (c) => !!c.r.verbs.s.raft },
  { act: 2, id: 'a2storm', title: 'A storm night, the bowl full', goal: 'Be home with the rain catcher full when a storm comes', why: 'I want to sit inside the weather I caught.', line: 'A storm came at night and it was home, dry, with the rain catcher full to the brim. The roof talked back to the thunder.', check: (c) => D(c.r.act2.s.done.stormnight), ready: (c) => c.r.inventions.s.list.some((i) => /rain|catcher|bowl/i.test(i.name) && i.status === 'kept') },
];

export interface LadderState { done: Record<string, { day: number; line: string }>; order: string[]; lastCheck: number; celebrate: { n: number; title: string; at: number } | null /* at = a tick number */; /** a rung the watchers voted for: it goes first */ focus?: string }
export class Ladder {
  constructor(private r: Resident) { r.engine.state.flags.ladder ??= { done: {}, order: [], lastCheck: -99, celebrate: null } satisfies LadderState; for (const [k, v] of Object.entries({ done: {}, order: [], lastCheck: -99, celebrate: null })) (this.s as any)[k] ??= v; }
  get s(): LadderState { return this.r.engine.state.flags.ladder as LadderState; }

  private ctx(): Ctx {
    const r = this.r, db = r.mem.db, day = r.engine.time.day;
    return {
      r, day,
      first: (kind, like) => { try { const row = (like ? db.prepare('SELECT MIN(day) d FROM episodes WHERE kind = ? AND text LIKE ?').get(kind, like) : db.prepare('SELECT MIN(day) d FROM episodes WHERE kind = ?').get(kind)) as any; return row?.d ?? null; } catch { return null; } },
      moment: (kind, like) => { try { const row = db.prepare('SELECT MIN(day) d FROM moments WHERE kind = ? AND title LIKE ?').get(kind, like) as any; return row?.d ?? null; } catch { return null; } },
    };
  }

  /** look for newly reached rungs; old ones found on the first look are filed quietly, new ones get a moment and a small celebration */
  tick() {
    const e = this.r.engine, s = this.s; if (e.tick - s.lastCheck < 12) return; s.lastCheck = e.tick;
    const c = this.ctx(); let loud = 0;
    if ((s as any).redated !== 2) { (s as any).redated = 2; for (const id of ['fire', 'shelter']) { const x = s.done[id], rung = RUNGS.find((q) => q.id === id)!; let d: number | null = null; try { d = rung.check(c); } catch { /* keep */ } if (x && d !== null && d < x.day) x.day = d; } }
    for (const rung of RUNGS) {
      if (s.done[rung.id]) continue;
      let d: number | null = null; try { d = rung.check(c); } catch { d = null; }
      if (d === null) continue;
      s.done[rung.id] = { day: d, line: rung.line }; s.order.push(rung.id);
      const fresh = c.day - d <= 1;
      if (fresh && loud < 2) {
        loud++; const n = s.order.length;
        try { this.r.moments.add({ kind: 'wonder', title: `Wonder ${n} of ${RUNGS.length}: ${rung.title}`, text: rung.line, intensity: 7 }); } catch { /* best effort */ }
        s.celebrate = { n, title: rung.title, at: e.tick };
        this.r.emit('milestone', { n, total: RUNGS.length, title: rung.title, line: rung.line });
        try { this.r.mem.addEpisode({ tick: e.tick, day: c.day, kind: 'wonder', text: `A wonder: ${rung.title}. ${rung.line}`, topics: ['wonders', 'milestone'], valence: 0.7, arousal: 0.6, importance: 7 }); } catch { /* best effort */ }
        e.me.needs.purpose = Math.min(100, e.me.needs.purpose + 6); e.me.needs.comfort = Math.min(100, e.me.needs.comfort + 3);
      }
    }
  }
  /** the next rung it could reach for: the watchers' pick, else an act-two rung whose ingredients exist now, else the first undone one in list order */
  next(): Rung | null {
    const f = this.s.focus && !this.s.done[this.s.focus] ? RUNGS.find((x) => x.id === this.s.focus) : null; if (f) return f;
    const c = this.ctx(), open = RUNGS.filter((x) => !this.s.done[x.id]);
    const ok = (x: Rung) => { try { return !!x.ready?.(c); } catch { return false; } };
    return open.find((x) => x.act === 2 && ok(x)) ?? open.find((x) => x.act !== 2) ?? open.find((x) => ok(x)) ?? null;
  }
  /** a few next steps, nearest first, with hints only (never spoilers about how) */
  upcoming(n = 3): Rung[] { const nx = this.next(), c = this.ctx(); const ok = (x: Rung) => { try { return x.act !== 2 || !!x.ready?.(c); } catch { return false; } }; const rest = RUNGS.filter((x) => !this.s.done[x.id] && ok(x)); return (nx ? [nx, ...rest.filter((x) => x !== nx)] : rest).slice(0, n); }
  nextHint(): { goalText: string; why: string } | null { const n = this.next(); return n ? { goalText: n.goal, why: n.why } : null; }
  promptLines(): string[] { const n = this.next(); return n ? [`Wonders so far: ${this.s.order.length} of ${RUNGS.length}. Something you could reach for next: ${n.goal.charAt(0).toLowerCase()}${n.goal.slice(1)}.`] : []; }
  publicView() {
    const s = this.s, nxt = this.upcoming(2);
    return {
      done: s.order.length, total: RUNGS.length, act2: { done: RUNGS.filter((x) => x.act === 2 && s.done[x.id]).length, total: RUNGS.filter((x) => x.act === 2).length },
      rungs: RUNGS.map((x, i) => ({ act: x.act ?? 1, id: x.id, n: i + 1, title: x.title, done: !!s.done[x.id], day: s.done[x.id]?.day ?? null, line: s.done[x.id]?.line ?? null })),
      recent: s.order.slice(-5).reverse().map((id) => { const x = RUNGS.find((q) => q.id === id)!; return { id, title: x.title, day: s.done[id].day, line: s.done[id].line }; }),
      next: nxt.map((x) => ({ id: x.id, title: x.title, hint: x.why })),
      celebrate: s.celebrate && this.r.engine.tick - s.celebrate.at <= 8 ? s.celebrate : null,
    };
  }
}
