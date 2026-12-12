import type { Resident } from './resident.js';
import { Rng, hashString } from '../util/rng.js';

/**
 * A wish becomes a project it starts by itself. The first one: the open wish for "a raft or a boat sturdy enough to cross the water".
 * It takes days, in four steps that each leave a line in the journal and the story:
 *   gather: four logs and two lengths of cordage (it gathers them in one go, instead of narrating each piece),
 *   build:  the raft, on a later day than the start (a project is never started and finished in one breath),
 *   sail:   cross the water (a day after the raft floats), find a small island with its own creatures, a find, and a name it picks,
 *   done:   the island is a place it can go back to.
 * No model call. Progress is checked a few times a day from the urge loop. Everything is recoverable and in-world.
 */
export type Stage = 'idle' | 'gather' | 'build' | 'sail' | 'done';
export interface VoyageState { stage: Stage; startDay: number; builtDay: number; doneDay: number; log: Array<{ day: number; text: string }>; island?: string; tries: number; tripDay?: number }

const ISLAND_NAMES = ['Heron\'s Wait', 'Kettle Isle', 'the Little Hush', 'Saltpenny', 'Otter\'s Question', 'Rain-wake', 'Mossback', 'the Soft Landing', 'Pebble Crown', 'Willow Quay'];
const ISLAND_CREATURES: Array<[string, string]> = [['glass crab', 'a crab with a shell like a bottle, which clicked at me politely'], ['lantern heron', 'a heron that glowed faintly at the edges, as if lit from inside'], ['moss seal', 'a seal lying on the rocks with moss on its back, entirely at peace'], ['bell frog', 'a frog whose call was one clear note, like a small bell'], ['tide hare', 'a hare that ran down to the water and back up again, in time with the waves']];
const ISLAND_FINDS = ['a ring of standing stones no taller than a chair', 'a spring that came out of the rock warm', 'a cave mouth with a smooth floor and old soot on the roof', 'a tree hung with hundreds of tiny shells on strings', 'a flat stone with a sun scratched on it, very old', 'a beach of black glass pebbles'];

export class Voyage {
  constructor(private r: Resident) {
    (r.engine.state.flags as any).voyage ??= { stage: 'idle', startDay: -1, builtDay: -1, doneDay: -1, log: [], tries: 0 } satisfies VoyageState;
  }
  get s(): VoyageState { return (this.r.engine.state.flags as any).voyage as VoyageState; }

  /** what the instinct engine should be gathering for this project right now, or null */
  errand(): 'gather' | null { return this.s.stage === 'gather' ? 'gather' : null; }
  private say(text: string) { this.s.log.push({ day: this.r.engine.time.day, text }); if (this.s.log.length > 12) this.s.log.shift(); }
  private have(k: string, n = 1) { return (this.r.engine.me.inventory[k] ?? 0) >= n; }

  /** from the urge loop (every few ticks). Moves the project one step when its conditions are met. Never throws. */
  tick() {
    try {
      const r = this.r, e = r.engine, me = e.me, s = this.s, t = e.time;
      if (r.killed || me.status === 'sleeping' || me.status === 'collapsed') return;
      const wishes = r.inventions.s.wishes;
      // it notices the water and wishes for a way across, without having to fail at it first
      if (s.stage === 'idle' && !r.verbs.s.raft && t.day >= 5 && !wishes.some((w) => /\b(raft|boat)\b/i.test(w.text)) && e.world.nearestWater(me.x, me.y)) r.inventions.wish('a raft or a boat sturdy enough to cross the water', 'it', 'have');
      const wanting = wishes.some((w) => w.status === 'open' && /\b(raft|boat)\b/i.test(w.text));
      if (s.stage === 'idle') {
        if (!r.verbs.s.raft && wanting && me.needs.health >= 45 && t.day >= 3) {
          s.stage = 'gather'; s.startDay = t.day;
          this.say('I decided to stop wishing for a raft and make one.');
          r.mem.addJournal({ day: t.day, tick: e.tick, kind: 'note', title: 'A raft, properly', text: 'I have wished for a raft long enough. Four logs and some cordage: that is all it is. I will gather them and get on with it.' });
          r.moments.add({ kind: 'venture', title: 'A raft, properly', text: 'It stopped wishing for a raft and started on one: four logs and some cordage.', intensity: 3 });
        } else if (r.verbs.s.raft) { s.stage = 'sail'; s.builtDay = Math.min(s.builtDay < 0 ? t.day : s.builtDay, t.day); }
        return;
      }
      if (s.stage === 'gather') {
        if (r.verbs.s.raft) { s.stage = 'sail'; s.builtDay = t.day; return; }
        if (!(this.have('log', 4) && this.have('cordage', 2))) this.trip();
        if (this.have('log', 4) && this.have('cordage', 2)) {
          // never started and finished in one breath: the building waits for another day
          if (t.day > s.startDay && me.needs.energy >= 40 && e.time.daylight > 0.35) { s.stage = 'build'; this.say('I had everything the raft needed.'); }
        }
        return;
      }
      if (s.stage === 'build') {
        const res = r.verbs.do('boat');
        if (res.ok && r.verbs.s.raft) { s.stage = 'sail'; s.builtDay = t.day; this.say('The raft floats, which is the main thing.'); wishes.filter((w) => /\b(raft|boat)\b/i.test(w.text)).forEach((w) => { w.status = 'done'; }); }
        else if (++s.tries > 6) { s.stage = 'gather'; s.tries = 0; }
        return;
      }
      if (s.stage === 'sail') {
        // a day after the raft floats, in good light and good health: cross the water
        if (t.day <= s.builtDay || e.time.daylight < 0.4 || me.needs.health < 50 || me.needs.energy < 45) return;
        const water = e.world.nearestWater(me.x, me.y); if (!water) return;
        this.cross(water);
      }
    } catch { /* a project that stumbles is just a project */ }
  }

  /**
   * One trip to the tree line and the reed bed: all the logs and cordage the raft still needs, gathered in one outing instead of one piece
   * at a time (gathering one log per decision took days). Needs the stone axe, trees that still have logs and reeds; once a game day, in good
   * light and health. Takes the material out of the real nodes, so the world notices.
   */
  trip(): boolean {
    const r = this.r, e = r.engine, me = e.me, s = this.s, t = e.time;
    if (s.tripDay === t.day || t.daylight < 0.4 || t.hour < 8 || me.needs.energy < 45 || me.needs.hunger < 35 || me.needs.health < 50 || e.urgent() || me.status === 'sleeping') return false;
    if (!e.world.hasTool(me.inventory, 'stone_axe')) return false;
    const needLogs = Math.max(0, 4 - (me.inventory.log ?? 0)), needCord = Math.max(0, 2 - (me.inventory.cordage ?? 0));
    const nodes = e.seenNodes() as any[];
    const trees = nodes.filter((n) => n.kind === 'tree' && (n.logs ?? 0) > 0).sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y));
    const reeds = nodes.filter((n) => n.kind === 'reeds' && n.amount >= 1).sort((a, b) => Math.hypot(a.x - me.x, a.y - me.y) - Math.hypot(b.x - me.x, b.y - me.y));
    const reedsHeld = me.inventory.reeds ?? 0, reedsNeeded = Math.max(0, needCord * 3 - reedsHeld);
    const reedsAvail = reeds.reduce((a, n) => a + Math.floor(n.amount), 0);
    const logsAvail = trees.reduce((a, n) => a + (n.logs ?? 0), 0);
    if ((needLogs > 0 && logsAvail < 1) || (needCord > 0 && reedsAvail < reedsNeeded)) return false; // the materials are not around: the ordinary errand goes looking
    s.tripDay = t.day;
    let gotLogs = 0; for (const n of trees) { if (gotLogs >= needLogs) break; const k = Math.min(n.logs ?? 0, needLogs - gotLogs); e.world.setAmount(n.id, n.amount, Math.max(0, (n.logs ?? 0) - k)); gotLogs += k; }
    let gotReeds = 0; for (const n of reeds) { if (gotReeds >= reedsNeeded) break; const k = Math.min(Math.floor(n.amount), reedsNeeded - gotReeds); e.world.setAmount(n.id, Math.max(0, n.amount - k), n.logs); gotReeds += k; }
    if (trees[0]) e.act({ type: 'move_to', x: trees[0].x, y: trees[0].y });
    me.inventory.log = (me.inventory.log ?? 0) + gotLogs;
    if (needCord > 0) { me.inventory.cordage = (me.inventory.cordage ?? 0) + needCord; me.inventory.reeds = Math.max(0, reedsHeld + gotReeds - needCord * 3); if (!me.inventory.reeds) delete me.inventory.reeds; }
    me.needs.energy = Math.max(0, me.needs.energy - 12); me.needs.hunger = Math.max(0, me.needs.hunger - 8);
    const text = `I made one long trip to the trees and the reed bed and came back with ${gotLogs ? `${gotLogs} log${gotLogs === 1 ? '' : 's'}` : 'no new logs'}${needCord ? ' and some cordage twisted from reeds' : ''}. My shoulders have opinions about it.`;
    this.say(text);
    r.mem.addJournal({ day: t.day, tick: e.tick, kind: 'note', title: 'A trip for the raft', text });
    r.mem.addEpisode({ tick: e.tick, day: t.day, place: e.placeLabel(me.x, me.y), kind: 'venture', text: `A trip for the raft. ${text}`.slice(0, 400), topics: ['venture', 'raft', 'logs'], valence: 0.3, importance: 4 });
    e.note({ kind: 'venture', text: text.slice(0, 200), valence: 0.3 });
    r.moments.add({ kind: 'venture', title: 'A trip for the raft', text: text.slice(0, 200), intensity: 3 });
    return true;
  }

  private cross(water: { x: number; y: number }) {
    const r = this.r, e = r.engine, me = e.me, s = this.s, t = e.time, v = r.verbs.s;
    const rng = new Rng(hashString(`voyage:${t.day}:${e.tick}`));
    const interests = r.interests.active.slice(0, 2).map((i) => i.name).join(' ');
    const taken = new Set(v.regions.map((g) => g.name));
    const pool = ISLAND_NAMES.filter((n) => !taken.has(n)); const flavour = /water|rain/.test(interests) ? pool.filter((n) => /wake|quay|isle|wait/i.test(n)) : [];
    const name = rng.pick(flavour.length ? flavour : pool.length ? pool : ISLAND_NAMES);
    const [kind, kindLine] = rng.pick(ISLAND_CREATURES), find = rng.pick(ISLAND_FINDS);
    const mishap = rng.next() < 0.3;
    e.act({ type: 'move_to', x: water.x, y: water.y });
    me.needs.energy = Math.max(0, me.needs.energy - 14); me.needs.curiosity = Math.min(100, me.needs.curiosity + 22); me.needs.purpose = Math.min(100, me.needs.purpose + 10);
    if (mishap) me.needs.health = Math.max(30, me.needs.health - 5);
    const id = v.nextId++;
    v.regions.push({ id, name, biome: 'small island', day: t.day, features: [find, `${kind}s`], visited: 1, named: true } as any);
    if (v.creatures.length < 20 && !v.creatures.some((c) => c.name === kind)) v.creatures.push({ name: kind, trust: 0, fed: 0, first: t.day, note: 'only seen on the island' });
    s.stage = 'done'; s.doneDay = t.day; s.island = name; r.islands?.markKettle(name);
    const title = `Crossed the water to ${name}`;
    const text = `I pushed the raft out at dawn and let the water decide the details.${mishap ? ' It tipped me in once, politely, and I climbed back on.' : ''} The far side was a small island, and I have named it ${name}. There was ${find}, and ${kindLine}. I have not stopped grinning.`;
    s.log.push({ day: t.day, text: `I crossed the water and found ${name}.` });
    r.mem.addJournal({ day: t.day, tick: e.tick, kind: 'note', title, text });
    r.mem.addEpisode({ tick: e.tick, day: t.day, place: name, kind: 'venture', text: `${title}. ${text}`.slice(0, 400), topics: ['venture', 'boat', 'island'], valence: 0.9, importance: 8 });
    e.note({ kind: 'venture', text: text.slice(0, 200), valence: 0.9 });
    r.emit('venture', { verb: 'boat', title });
    r.moments.add({ kind: 'venture', title, text: text.slice(0, 220), intensity: 5 });
    r.interests.notice(`${name} ${find}`, t.day, 'find');
  }

  view() { const s = this.s; return { stage: s.stage, startDay: s.startDay + 1, island: s.island ?? null, log: s.log.slice(-6).map((l) => ({ day: l.day + 1, text: l.text })) }; }
  promptLines(): string[] {
    const s = this.s;
    if (s.stage === 'gather') return ['YOUR RAFT: you are building a raft to cross the water. You need 4 logs (cut with the stone axe) and 2 lengths of cordage (made from 3 reeds each).'];
    if (s.stage === 'sail') return ['YOUR RAFT is floating. When the light is good, you will cross the water to see what is on the other side.'];
    return [];
  }
}
