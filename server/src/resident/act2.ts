import type { Resident } from './resident.js';
import { Rng, hashString } from '../util/rng.js';
import { CAST } from './neighbors.js';
import { T, W, H, START } from './state.js';
import { esc } from './story.js';

/**
 * Act two of the wonders ladder: twelve rungs that need the things it can do now (a lit beacon, a rope bridge, a kite, a raft, inventions,
 * neighbors). Most of them are small scenes it walks into (a night at the beacon, a look back from the water, a message in a bottle);
 * a few are noticed from what already happened (a third shore, a creature named by the watchers, a storm night with the bowl full).
 * Each scene adds one story line with a joke and the ladder adds the sparkle. No model call; everything is in-world and recoverable.
 */
export type A2Id = 'beaconseen' | 'beaconnight' | 'bridge' | 'kiteshared' | 'teach' | 'lantern' | 'bottle' | 'map' | 'namedcreature' | 'shorenight' | 'thirdshore' | 'stormnight';
export const A2_IDS: A2Id[] = ['beaconseen', 'beaconnight', 'bridge', 'kiteshared', 'teach', 'lantern', 'bottle', 'map', 'namedcreature', 'shorenight', 'thirdshore', 'stormnight'];
export interface A2State {
  done: Partial<Record<A2Id, number>>; taught: { nb: string; name: string; day: number; used: boolean } | null; bottle: { text: string; day: number; found: number; by?: string; reply?: string } | null;
  lanternTry: number; lastLaunch: number; mapDay: number; day: number;
}
const NEW = (): A2State => ({ done: {}, taught: null, bottle: null, lanternTry: -99, lastLaunch: -9, mapDay: -1, day: -1 });
const REPLIES = ['It is for something we have not named yet.', 'Mostly for looking at, I decided. And for wondering at, a little.', 'Ask me again in a year. I will have a better lie ready.', 'I think it is for being asked. You did that well.', 'I wrote my answer on the back, but the sea took it. It said yes, I think.'];

export class Act2 {
  constructor(private r: Resident) { const f = r.engine.state.flags as any; f.act2 ??= NEW(); for (const [k, v] of Object.entries(NEW())) (f.act2 as any)[k] ??= v; }
  get s(): A2State { return (this.r.engine.state.flags as any).act2 as A2State; }
  get doneCount() { return A2_IDS.filter((i) => this.s.done[i] !== undefined).length; }
  private get e() { return this.r.engine; }

  private mark(id: A2Id, day = this.e.time.day) { if (this.s.done[id] === undefined) this.s.done[id] = day; }
  private scene(title: string, text: string, intensity = 6, kind = 'venture') {
    const r = this.r, e = r.engine, t = e.time;
    r.mem.addJournal({ day: t.day, tick: e.tick, kind: 'note', title, text });
    r.mem.addEpisode({ tick: e.tick, day: t.day, place: e.placeLabel(e.me.x, e.me.y), kind: 'venture', text: `${title}. ${text}`.slice(0, 400), topics: ['venture', 'wonders'], valence: 0.7, importance: Math.min(9, intensity + 2) });
    e.note({ kind: 'venture', text: text.slice(0, 200), valence: 0.6 });
    try { r.moments.add({ kind, title, text: text.slice(0, 260), intensity }); } catch { /* a missing highlight never stops a life */ }
  }

  // ------------------------------------------------------------------ what the adventure scenes leave behind
  onAdventure(kind: string, outcome: string) {
    const lost = outcome === 'lost', day = this.e.time.day;
    if (kind === 'lookback' && !lost) this.mark('beaconseen', day);
    else if (kind === 'vigil') this.mark('beaconnight', day);
    else if (kind === 'bridgewalk') this.mark('bridge', day);
    else if (kind === 'shorenight' && !lost) this.mark('shorenight', day);
    else if (kind === 'bottle' && !this.s.bottle) {
      const it = this.r.interests.top()?.name, name = this.r.me.name ?? 'Kami';
      this.s.bottle = { text: `To whoever finds this: I am ${name}, and I keep wondering about ${it ?? 'the sky'}. What do you think it is for?`, day, found: -1 };
    }
  }

  // ------------------------------------------------------------------ the tick (from the urge loop, every few ticks)
  tick() {
    const r = this.r, e = r.engine, me = e.me, t = e.time, s = this.s;
    if (r.killed) return;
    if (s.day !== t.day) s.day = t.day;
    this.derived();
    if (me.status === 'sleeping' || me.status === 'collapsed') return;
    this.scenes();
    if (me.needs.health < 45 || me.needs.energy < 30 || e.urgent()) return;
    this.launches();
  }

  /** rungs that are only noticed from what already happened */
  private derived() {
    const r = this.r, e = r.engine, t = e.time, s = this.s, v = r.verbs.s;
    if (s.done.thirdshore === undefined && v.regions.filter((g) => ['small island', 'second shore', 'far bank'].includes(g.biome)).length >= 3) {
      this.mark('thirdshore'); this.scene('A third shore', `Another shore, and this one is the third. I now have three places on the far side of the water, and I keep counting them in case one has wandered off. (Counting is its own kind of weather.)`, 5);
    }
    if (s.done.namedcreature === undefined) {
      const x = r.audience.s.list.find((y) => y.kind === 'creature' && y.status === 'accepted');
      if (x) { this.mark('namedcreature'); this.scene('A creature with a borrowed name', `Somebody watching gave one of the animals a name, “${x.name}”, and I said it out loud and the animal did not run. I count that as a vote of confidence from both sides.`, 6); }
    }
    if (s.done.stormnight === undefined && t.daylight < 0.3 && /rain|storm/.test(e.state.weather.kind)) {
      const home = e.me.places.home, nearHome = !home || Math.hypot(home.x - e.me.x, home.y - e.me.y) <= 9, bowl = r.inventions.fx.fx().bowl ?? 0;
      if (nearHome && bowl >= 4) { this.mark('stormnight'); this.scene('A storm night, and the bowl full', `The storm came in at night and I sat at home with the roof talking over me and the rain catcher full to the brim. For once I had everything the weather was throwing, and nowhere to put the rest.`, 6); }
    }
    if (s.done.kiteshared === undefined) {
      const k = r.projects.get('kite'), kt = r.projects.s.kite;
      if (k && k.stage === 'done' && kt?.who) this.mark('kiteshared', kt.day);
    }
  }

  /** scenes that need no walking */
  private scenes() {
    const r = this.r, e = r.engine, me = e.me, t = e.time, s = this.s, h = t.hour, here = r.neighbors.here().filter((n) => n.mode !== 'sleep' && n.mode !== 'leaving' && n.mode !== 'arriving');
    // a kite flown with a neighbor, if the first flight was alone
    if (s.done.kiteshared === undefined) {
      const k = r.projects.get('kite'), kt = r.projects.s.kite, w = e.state.weather.kind;
      const who = here.find((n) => n.id === 'odo' || n.id === 'pim');
      if (k && k.stage === 'done' && kt && !kt.who && who && t.day > kt.day && t.daylight > 0.5 && !/rain|storm|snow|fog/.test(w) && h >= 10 && h < 17) {
        const name = CAST.find((c) => c.id === who.id)?.name ?? 'a neighbor'; kt.who = name; this.mark('kiteshared');
        this.scene('The kite, with a friend this time', `I flew the kite again today, and this time ${name} held the string while I ran. It went up crooked, as usual, and ${name} said it looked like it had been planned that way. I am not going to argue with a compliment that good.`, 6);
        who.relKami = Math.min(100, who.relKami + 4);
      }
    }
    // teaching a neighbor one of its inventions
    if (s.done.teach === undefined && !s.taught && here.length && h >= 10 && h < 20) {
      const inv = r.inventions.s.list.find((i) => i.status === 'kept' && i.kind !== 'recipe' && i.kind !== 'verb') ?? r.inventions.s.list.find((i) => i.status === 'kept');
      const n = here.find((x) => x.relKami >= 10) ?? here[0], c = n ? CAST.find((x) => x.id === n.id) : null;
      if (inv && n && c && t.day >= 3) {
        s.taught = { nb: n.id, name: inv.name, day: t.day, used: false };
        this.scene(`Taught ${c.name} the ${inv.name}`, `I showed ${c.name} how I make my ${inv.name}, slowly, twice, and ${c.name} said "hm" in a way that had a whole afternoon in it. I think that means yes.`, 5, 'neighbor');
        n.relKami = Math.min(100, n.relKami + 3);
      }
    }
    // a lantern night with all three neighbors (they are asked the day before; the usual comings and goings never put all three here at once)
    if (s.done.lantern === undefined) {
      const nb = r.neighbors.s, ready = nb.lanternBack || r.inventions.s.list.some((i) => i.status === 'kept' && ((i.found ?? i.props).light ?? 0) >= 1 && i.kind !== 'verb');
      if (ready && t.day >= 6 && nb.invite === undefined && t.day - s.lanternTry >= 8 && h < 15) { nb.invite = t.day + 1; s.lanternTry = t.day; }
      if (nb.invite === t.day && h >= 19 && h < 22) {
        const all = r.neighbors.here(), near = all.filter((n) => Math.hypot(n.x - me.x, n.y - me.y) <= 8);
        if (all.length >= 3 && near.length >= 3) {
          this.mark('lantern'); nb.invite = undefined;
          for (const n of all) n.relKami = Math.min(100, n.relKami + 4);
          this.scene('A lantern night, all four of us', `Odo, Mira and Pim all came, each with a lantern of a sort, and we sat in a ring of four small lights and argued gently about which was the brightest. Nobody won. The fire was very polite about it, and said nothing, and glowed.`, 7, 'neighbor');
        }
      } else if (nb.invite !== undefined && t.day > nb.invite) nb.invite = undefined; // the night passed; it tries again in a while
    }
    // the bottle comes back
    const b = s.bottle;
    if (b && b.found < 0 && t.day - b.day >= 2 && h >= 9 && h < 20) {
      const rng = new Rng(hashString(`bottle:${e.state.seed}:${t.day}`)), who = here.length ? CAST.find((c) => c.id === here[rng.int(0, here.length - 1)].id)?.name ?? null : null;
      b.found = t.day; b.by = who ?? 'a traveller'; b.reply = rng.pick(REPLIES); this.mark('bottle');
      const q = b.text.replace(/^To whoever finds this: /, '');
      this.scene('A bottle came back', who
        ? `${who} came up from the shore holding a clay bottle and said, "Is this yours? It was in the reeds, and it asked me a very hard question." I had written “${q}” and ${who} had written under it: “${b.reply}” I read it four times.`
        : `A traveller I had never met came ashore with a clay bottle in one hand and said they had found it drifting. Under my question they had written: “${b.reply}” By the time I looked up, they were already walking away. I think that is how the best letters go.`, 7);
    }
    // a map of its island, from its own marks and regions
    if (s.done.map === undefined && t.daylight > 0.4 && h >= 9 && h < 18 && r.verbs.s.marks.length + r.verbs.s.regions.length >= 5 && t.day >= 5) {
      this.mark('map'); s.mapDay = t.day;
      this.scene('I drew a map of my island', `I sat down at my workshop and drew all of it: the marks I have left, the shores I found, the beacon, the places with names. It came out wrong in lovely ways. It is at /map if you want to see how crooked my world really is.`, 6);
    }
  }

  /** scenes that need a walk: one a game day at most, when it is awake, well and idle */
  private launches() {
    const r = this.r, t = r.engine.time, s = this.s, h = t.hour, a = r.adventures;
    if (a.s.pending || s.lastLaunch === t.day) return;
    const bc = r.projects.get('beacon'), br = r.projects.get('bridge'), raft = r.verbs.s.raft && r.voyage.s.stage === 'done';
    const go = (id: string) => { if (a.launch(id)) s.lastLaunch = t.day; };
    if (br?.stage === 'done' && s.done.bridge === undefined && t.daylight > 0.4 && h >= 9 && h < 17) return go('bridgewalk');
    if (bc?.stage === 'done' && raft && s.done.beaconseen === undefined && t.day > bc.doneDay && h >= 16 && h < 20) return go('lookback');
    if (bc?.stage === 'done' && s.done.beaconnight === undefined && t.day > bc.doneDay && h >= 18 && h < 21 && (s.done.beaconseen !== undefined || t.day - bc.doneDay >= 3)) return go('vigil');
    if (raft && s.done.shorenight === undefined && h >= 16 && h < 19 && t.day - r.voyage.s.doneDay >= 2) return go('shorenight');
    if (!s.bottle && t.day >= 6 && t.daylight > 0.4 && h >= 10 && h < 16 && r.verbs.s.regions.length >= 1) return go('bottle');
  }

  /** a neighbor who was taught something uses it in what they say, once */
  talkHook(speakerId: string, speakerName: string, lines: Array<{ who: string; text: string }>): Array<{ who: string; text: string }> {
    const s = this.s, tg = s.taught;
    if (!tg || tg.used || tg.nb !== speakerId || this.e.time.day < tg.day) return lines;
    const i = lines.findIndex((l) => l.who === speakerName); if (i < 0) return lines;
    const said = [`Look, I made a ${tg.name} the way you showed me. Mine leans a bit. Yours does not. I am choosing to be proud of the lean.`, `I used the ${tg.name} again, the way you taught me. It worked for me too, which is rude of it.`, `Do you know, Kami, that ${tg.name} of yours is better in my hands than in yours? No? Well. Nearly.`][hashString(`${tg.nb}:${tg.day}`) % 3];
    tg.used = true; this.mark('teach');
    const out = lines.slice(); out[i] = { who: speakerName, text: said };
    this.scene(`${speakerName} used the ${tg.name} I taught`, `${speakerName} said it to my face: “${said}”`, 6, 'neighbor');
    return out;
  }
}

// ---------------------------------------------------------------------------------------------------- the map page
const TERRAIN_COLOR: Record<number, string> = { [T.Grass]: '#8fae6a', [T.Forest]: '#4f7a4a', [T.Water]: '#5b86b8', [T.Shore]: '#e0d4a0', [T.Rock]: '#9a958f', [T.Clay]: '#c08a5c' };

/** its own map of the island, from its marks, regions, beacons and bridges (a plain page; the Resident's world is the only data used) */
export function renderMap(r: Resident, base = ''): string {
  const e = r.engine, w = e.world, v = r.verbs.s, S = 10, pad = 60, vw = W * S + pad * 2, vh = H * S + pad * 2;
  const rects: string[] = [];
  for (let y = 0; y < H; y++) { let x = 0; while (x < W) { const k = w.terrainAt(x, y); let n = 1; while (x + n < W && w.terrainAt(x + n, y) === k) n++; rects.push(`<rect x="${pad + x * S}" y="${pad + y * S}" width="${n * S}" height="${S}" fill="${TERRAIN_COLOR[k] ?? '#8fae6a'}"/>`); x += n; } }
  const home = e.me.places.home ?? START, pt = (x: number, y: number): [number, number] => [pad + x * S + S / 2, pad + y * S + S / 2];
  const bits: string[] = [];
  for (const b of r.projects.s.bridges) { const [x1, y1] = pt(b.ax, b.ay), [x2, y2] = pt(b.bx, b.by); bits.push(`<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="#5a3d22" stroke-width="4" stroke-dasharray="5 3"/>`); }
  for (const m of v.marks) { const [x, y] = pt(m.x, m.y); bits.push(`<g><path d="M${x},${y - 7} l6,7 l-6,7 l-6,-7 z" fill="#f2e3a0" stroke="#3a2a10"/><title>${esc(m.text)}</title></g>`); }
  for (const b of v.beacons) { const [x, y] = pt(b.x, b.y); bits.push(`<g><circle cx="${x}" cy="${y}" r="9" fill="#ffb347" opacity=".35"/><circle cx="${x}" cy="${y}" r="4" fill="#ff7a1c"/><title>a beacon</title></g>`); }
  const [hx, hy] = pt(home.x, home.y); bits.push(`<g><rect x="${hx - 7}" y="${hy - 7}" width="14" height="14" fill="#fff" stroke="#222" stroke-width="2"/><text x="${hx + 12}" y="${hy + 4}" font-size="15" fill="#fff" stroke="#222" stroke-width=".6" font-weight="700">home</text></g>`);
  // places beyond the edge, set round the border by name so they never move
  const far = v.regions.map((g) => { const a = (hashString(g.name) % 628) / 100, x = pad + (W * S) / 2 + Math.cos(a) * (W * S) * 0.5, y = pad + (H * S) / 2 + Math.sin(a) * (H * S) * 0.5; return `<g><ellipse cx="${x.toFixed(0)}" cy="${y.toFixed(0)}" rx="46" ry="20" fill="#f4efe0" stroke="#7a6a4a"/><text x="${x.toFixed(0)}" y="${(y + 4).toFixed(0)}" text-anchor="middle" font-size="11" fill="#3a2a10">${esc(g.name.slice(0, 18))}</text></g>`; });
  const name = esc(r.me.name ?? 'Kami');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${name}'s map</title><meta name="description" content="A map of the island, drawn from the marks, shores and lights it has left."><style>body{margin:0;background:#14161b;color:#eceef2;font:16px/1.5 system-ui}main{max-width:48rem;margin:0 auto;padding:1rem}svg{width:100%;height:auto;border-radius:10px;background:#1c2330}a{color:#9cc4ff}small{color:#a3a9b8}</style></head><body><main><h1>${name}'s map of the island</h1><small>Drawn from what it has marked, found and lit. Home is the white square; diamonds are marks, orange dots are beacons, dashed lines are bridges, and the pale ovals are places beyond the edge.</small><svg viewBox="0 0 ${vw} ${vh}" role="img" aria-label="Map of the island">${rects.join('')}${bits.join('')}${far.join('')}</svg><p><a href="${esc(base || '/')}">Back to watching</a></p></main></body></html>`;
}
