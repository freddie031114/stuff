import type { Resident } from './resident.js';
import type { Invention } from './inventions.js';
import { CAST } from './neighbors.js';
import { hashString } from '../util/rng.js';

/**
 * What a kept invention does when it is used in daily life. Each kind has its own LASTING, CAPPED effect on tracked state (a bowl that fills
 * and is drunk from, a lamp that widens how far it sees at night and lights the home, a chime that makes whoever is near turn to look, a
 * little scene a creature-thing makes in the rain) and at least five lines of its own. A line is never reused within a game week.
 * Nothing here touches the real world; every number is clamped.
 */
export interface FxState { bowl: number; bowlDrinks: number; glowTick: number; glowDay: number; glances: number; glanceTick: number; glanceWho?: string; scenes: number; sceneDay: number; lines: Array<{ day: number; text: string }>; uses: Record<string, number> }
export const NEW_FX = (): FxState => ({ bowl: 0, bowlDrinks: 0, glowTick: -9999, glowDay: -1, glances: 0, glanceTick: -9999, scenes: 0, sceneDay: -1, lines: [], uses: {} });
const BOWL_MAX = 5;
const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

type Bank = (n: string, who?: string) => string[];
const BANK: Record<string, Bank> = {
  lampHome: (n) => [
    `I set my ${n} down at home and the corner went soft and bright.`,
    `With the ${n} lit, the walls of home stopped being walls and started being a room.`,
    `I kept working after dark with my ${n} beside me; the night stayed at the door, politely.`,
    `My ${n} made a small gold island on the floor, and I sat on it.`,
    `The shadows in the corner leaned toward my ${n}, curious, and I let them.`,
    `I watched the stars through the doorway by the light of my ${n}. They looked closer for it.`,
  ],
  lampCarried: (n) => [
    `I carried my ${n} out into the dark and it made a small brave circle around my feet.`,
    `By the light of my ${n} I could see a little further than the dark had meant me to.`,
    `My ${n} swung as I walked, and the whole meadow swayed with it.`,
    `The dark kept an arm's length from my ${n}. I took that as respect.`,
    `With my ${n} in my hand, a rock became a very good shape instead of a worry.`,
  ],
  bowlFill: (n) => [
    `My ${n} is filling up. I like keeping a little of the storm.`,
    `Every drop that lands in my ${n} is a small coin from the sky.`,
    `I listened to the rain ring in my ${n}: one note, over and over, getting lower as it filled.`,
    `The ${n} is half full of weather now. I am a very rich person.`,
    `I moved my ${n} two steps to the left and the rain was pleased with me.`,
  ],
  bowlDrink: (n) => [
    `I drank from my ${n}. The storm tastes of far-away roofs.`,
    `A cool mouthful from my ${n}, and I did not have to walk to the pond. Tiny victory.`,
    `I tipped my ${n} up and drank yesterday's rain. It was better than it had any right to be.`,
    `The water in my ${n} was cold and clean and entirely mine.`,
    `I shared the last of my ${n} with a thirsty beetle, and then had some myself.`,
  ],
  chime: (n, who) => who ? [
    `${who} stopped what they were doing and turned toward my ${n}.`,
    `My ${n} spoke and ${who} looked up, as if called by name.`,
    `${who} tilted their head at my ${n} for a long moment and then, quite seriously, nodded.`,
    `The wind found my ${n}, and ${who} smiled before they knew why.`,
    `${who} wandered over to listen to my ${n} and stayed longer than they meant to.`,
  ] : [
    `My ${n} sang to nobody in particular, and I counted that as company.`,
    `The wind learned a new tune on my ${n} and kept trying it again.`,
    `Something small in the grass went quiet to listen to my ${n}.`,
    `My ${n} rang once, thoughtfully, like someone clearing their throat.`,
    `I hummed along to my ${n} and for a minute we were a very small band.`,
  ],
  scene: (n) => [
    `A little scene happened around my ${n}: ripples, a tiny shine, and then nothing, with great dignity.`,
    `My ${n} came out in the wet and did a slow turn, as if to prove it had never been gone.`,
    `I knelt by the puddle and my ${n} peeked out, then ducked back, offended by being noticed.`,
    `The ${n} made a ring of light on the water and left it there for me like a note.`,
    `I did not look straight at my ${n}. That seems to be the rule. It stayed twice as long.`,
  ],
  warm: (n) => [
    `I held my ${n} against my chest until my fingers came back.`,
    `My ${n} is a small summer I can keep in my hands.`,
    `I warmed my palms on my ${n} and the whole winter took a step back.`,
    `With my ${n} tucked in my sleeve, I forgave the wind a little.`,
    `My ${n} glowed faintly warm, and my shoulders came down from around my ears.`,
  ],
  sound: (n) => [
    `My ${n} sang a little while I worked, and I hummed along.`,
    `I tapped my ${n} twice and it answered, a bit late, like a polite hill.`,
    `Working beside my ${n} made the afternoon go by in a better key.`,
    `My ${n} has one good note, and I found it again today.`,
    `I played my ${n} for the fox-shaped quiet at the edge of the field.`,
  ],
  thing: (n) => [
    `I carried my ${n} for the afternoon, and it made the walk feel less like a walk and more like an errand of importance.`,
    `I turned my ${n} over in my hands and found one more thing about it I had not planned.`,
    `My ${n} sat beside me while I thought, which is all a good ${n} needs to do.`,
    `I showed my ${n} to the sky, in case the sky had opinions.`,
    `Today my ${n} was exactly the right size for the problem in front of me.`,
  ],
};

export class InvUse {
  constructor(private r: Resident) {}
  fx(): FxState { const s = this.r.inventions.s as any; s.fx ??= NEW_FX(); const f = s.fx as FxState; f.lines ??= []; f.uses ??= {}; return f; }

  /** a line from this bank that was not used in the last 7 game days (the oldest one if all were) */
  line(bankKey: string, n: string, who?: string): string {
    const f = this.fx(), day = this.r.engine.time.day, opts = BANK[bankKey](n, who);
    f.lines = f.lines.filter((l) => day - l.day < 7);
    const fresh = opts.filter((o) => !f.lines.some((l) => l.text === o));
    const base = hashString(`${bankKey}:${n}:${day}:${f.uses[n] ?? 0}`);
    const text = (fresh.length ? fresh : opts)[base % (fresh.length ? fresh.length : opts.length)];
    f.lines.push({ day, text }); if (f.lines.length > 60) f.lines.shift();
    return text;
  }

  /** how far it sees at night: 8 while a lamp it lit is still burning, else 5 */
  nightSight(): number { return this.r.engine.tick - this.fx().glowTick < 90 ? 8 : 5; }
  /** the home glow for the scene (null in daylight or when no lamp was lit lately) */
  glow(): { x: number; y: number; r: number } | null {
    const e = this.r.engine, f = this.fx(), home = e.me.places.home; if (!home) return null;
    return e.tick - f.glowTick < 90 && e.time.daylight < 0.55 ? { x: home.x, y: home.y, r: 8 } : null;
  }

  /** one use of one kept invention, if the moment calls for it: returns what happened (text, thought) or null. Tracked state changes here. */
  use(i: Invention, ctx: { nearHome: boolean; dusk: boolean; cold: boolean; rain: boolean; used: string[] }): { text: string; thought: string } | null {
    const r = this.r, e = r.engine, me = e.me, t = e.time, f = this.fx(), n = i.name;
    const prop = (k: string) => (i.found ?? i.props)[k] ?? 0;
    const name = n.toLowerCase();
    const done = (text: string, thought: string) => { f.uses[n] = (f.uses[n] ?? 0) + 1; return { text, thought }; };
    // a bowl that catches rain and is drunk from
    if (/rain|bowl|catcher|cup/.test(name) && ctx.nearHome) {
      if (me.needs.thirst < 60 && f.bowl >= 1) { f.bowl = clamp(f.bowl - 1, 0, BOWL_MAX); f.bowlDrinks++; me.needs.thirst = clamp(me.needs.thirst + 25); const text = this.line('bowlDrink', n); return done(text, text); }
      if (ctx.rain && f.bowl < BOWL_MAX) { f.bowl = clamp(f.bowl + 1, 0, BOWL_MAX); me.needs.curiosity = clamp(me.needs.curiosity + 3); const text = this.line('bowlFill', n); return done(text, text); }
      return null;
    }
    // a creature-thing that makes a little scene in the wet or at dusk
    if (i.kind === 'creature' && (ctx.rain || ctx.dusk)) { f.scenes++; f.sceneDay = t.day; me.needs.curiosity = clamp(me.needs.curiosity + 4); const text = this.line('scene', n); return done(text, text); }
    // a lamp: lights the home at dusk (3D glow), and widens how far it sees at night
    if (prop('light') >= 1 && ctx.dusk) {
      f.glowTick = e.tick; f.glowDay = t.day; e.nightSight = 8;
      me.needs.comfort = clamp(me.needs.comfort + (ctx.nearHome ? 5 : 2)); me.needs.curiosity = clamp(me.needs.curiosity + 2);
      const text = this.line(ctx.nearHome ? 'lampHome' : 'lampCarried', n);
      return done(text, ctx.nearHome ? `With my ${n} lit I can work a while after dark, and the night does not mind.` : text);
    }
    if (prop('warmth') >= 2 && ctx.cold) { me.needs.warmth = clamp(me.needs.warmth + 6); const text = this.line('warm', n); return done(text, text); }
    // a chime or bell: whoever is near turns to look
    if (/chime|bell|whirligig|weathervane|whistle/.test(name) || (prop('sound') >= 2 && /chime/.test(name))) {
      if (!ctx.nearHome || t.daylight < 0.3) return null;
      let who: string | undefined;
      try { const h = r.neighbors.here(); const c = h.length ? CAST.find((x) => x.id === h[0].id) : null; who = c?.name; } catch { /* none here */ }
      if (who) { f.glances++; f.glanceTick = e.tick; f.glanceWho = who; me.needs.social = clamp(((me.needs as any).social ?? 50) + 4); }
      me.needs.creativity = clamp(me.needs.creativity + 3);
      const text = this.line('chime', n, who); return done(text, text);
    }
    if (prop('sound') >= 2 && !ctx.dusk && t.daylight > 0.5 && ctx.nearHome) { me.needs.creativity = clamp(me.needs.creativity + 4); const text = this.line('sound', n); return done(text, text); }
    if ((i.kind === 'machine' || prop('sturdy') >= 2) && t.daylight > 0.4 && (e.tick % 4 === 0)) { me.needs.curiosity = clamp(me.needs.curiosity + 3); const text = this.line('thing', n); return done(text, text); }
    return null;
  }
}
