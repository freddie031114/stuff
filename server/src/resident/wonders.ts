import type { Resident } from './resident.js';
import { Rng, hashString } from '../util/rng.js';
import { W, H, START, type GameTime } from './state.js';

/**
 * The living world on top of the engine's physics: rare sky events, hidden things to find, small mysteries with clues,
 * and a world that keeps adding to itself over time. It has its OWN seeded random stream (never the simulation's), so it can never
 * change how survival plays out; it only adds things to notice, find and feel.
 */
export interface Hidden { id: number; kind: string; x: number; y: number; title: string; text: string; found: boolean; foundDay?: number; born: number; mystery?: number; order?: number; reward?: Record<string, number>; mood?: number }
export interface Mystery { id: number; title: string; intro: string; clues: number[]; reveal: string; status: 'open' | 'solved'; born: number; solvedDay?: number }
export interface SkyEvent { kind: string; label: string; start: number; until: number }
export interface WondersState { hidden: Hidden[]; mysteries: Mystery[]; nextId: number; nextMysteryDay: number; nextSpawnDay: number; sky: SkyEvent | null; lastSky: number; lastWeather: string; seenSky: Record<string, number>; mysteriesSeen: number; spawnSeq: number }

const NONE = (): WondersState => ({ hidden: [], mysteries: [], nextId: 1, nextMysteryDay: 2, nextSpawnDay: 3, sky: null, lastSky: -999, lastWeather: 'clear', seenSky: {}, mysteriesSeen: 0, spawnSeq: 0 });

interface SkyKind { kind: string; label: string; line: string; dur: [number, number]; p: number; ok: (t: GameTime, w: string) => boolean; bonus: { comfort?: number; curiosity?: number; purpose?: number; social?: number }; intensity: number }
const night = (t: GameTime) => t.hour >= 21 || t.hour < 4;
export const SKY: SkyKind[] = [
  { kind: 'aurora', label: 'an aurora', line: 'Green and violet ribbons slid across the whole sky. I stood still until my neck ached.', dur: [14, 30], p: 0.0022, ok: (t, w) => night(t) && w === 'clear' && (t.season === 'winter' || t.season === 'autumn'), bonus: { comfort: 6, curiosity: 8, purpose: 4 }, intensity: 9 },
  { kind: 'meteors', label: 'a meteor shower', line: 'Streaks of light kept falling, one after another, silent and quick. I made a wish on every one.', dur: [10, 22], p: 0.0016, ok: (t, w) => night(t) && w === 'clear', bonus: { comfort: 4, curiosity: 6 }, intensity: 8 },
  { kind: 'fireflies', label: 'fireflies', line: 'The dark filled with tiny drifting lights, as if the stars had come down to keep me company.', dur: [14, 28], p: 0.006, ok: (t, w) => (t.hour >= 19 || t.hour < 3) && (w === 'clear' || w === 'cloudy') && (t.season === 'summer' || t.season === 'spring'), bonus: { comfort: 6, social: 6 }, intensity: 6 },
  { kind: 'rainbow', label: 'a rainbow', line: 'The rain stopped and a rainbow stood in the air, so bright it looked like I could walk to it.', dur: [6, 12], p: 0.5, ok: (t) => t.hour >= 7 && t.hour <= 18, bonus: { comfort: 8, purpose: 3 }, intensity: 7 },
  { kind: 'bloom', label: 'a sudden bloom', line: 'Overnight, flowers opened everywhere — whole hillsides of colour that were not there yesterday.', dur: [30, 60], p: 0.004, ok: (t, w) => t.season === 'spring' && t.hour >= 7 && t.hour <= 17 && w !== 'storm', bonus: { comfort: 8, creativity: 0, curiosity: 4 } as any, intensity: 6 },
  { kind: 'goldmist', label: 'a golden mist', line: 'A low gold mist lay over the ground at dawn, and every spiderweb held a thousand beads of light.', dur: [10, 20], p: 0.005, ok: (t, w) => t.season === 'autumn' && t.hour >= 5 && t.hour <= 8 && (w === 'fog' || w === 'clear'), bonus: { comfort: 5, curiosity: 5 }, intensity: 6 },
  { kind: 'comet', label: 'a comet', line: 'A comet hung in the sky with a long pale tail. I thought: somewhere, it has been travelling for longer than anyone has been counting.', dur: [30, 60], p: 0.0004, ok: (t, w) => night(t) && w === 'clear', bonus: { comfort: 6, curiosity: 12, purpose: 8 }, intensity: 10 },
  { kind: 'snowfall', label: 'the first snow', line: 'The first snow of the year drifted down without a sound. The whole world went quiet and new.', dur: [12, 20], p: 0, ok: () => false, bonus: { comfort: 4, curiosity: 4 }, intensity: 6 },
];

interface HiddenKind { kind: string; titles: string[]; text: (title: string) => string; reward?: Record<string, number>; mood: number; intensity: number }
const SINGLES: HiddenKind[] = [
  { kind: 'spring', titles: ['a hidden spring', 'a spring under the ferns'], text: (t) => `I found ${t}: cold, clear water bubbling from between two stones. I drank, and felt better at once.`, mood: 0.5, intensity: 6 },
  { kind: 'ring', titles: ['a ring of old stones', 'a circle of standing stones'], text: (t) => `I found ${t}. Someone, long ago, set them here on purpose. I wonder what they were for, and who.`, mood: 0.45, intensity: 6 },
  { kind: 'view', titles: ['a place with a view', 'a high flat rock above everything'], text: (t) => `I found ${t}. From here the whole island is laid out like a map. I could stay all afternoon.`, mood: 0.55, intensity: 5 },
  { kind: 'nest', titles: ['an abandoned nest', 'a nest with one speckled egg shell'], text: (t) => `I found ${t}. It is very small, and very carefully made. I felt that I should not touch it.`, mood: 0.3, intensity: 4 },
  { kind: 'cache', titles: ['a little buried box', 'a rotted wooden box under a root'], text: (t) => `I found ${t}. Inside were a few useful things somebody left behind. Thank you, whoever you were.`, reward: { flint: 2, herbs: 2 }, mood: 0.5, intensity: 6 },
  { kind: 'shell', titles: ['a spiral shell far from any sea', 'an enormous spiral shell'], text: (t) => `I found ${t}. How did it get here? I held it to my ear and heard something that might be the sea.`, mood: 0.4, intensity: 5 },
  { kind: 'glowmoss', titles: ['moss that glows faintly at dusk', 'a hollow lit by glowing moss'], text: (t) => `I found ${t}. By day it is just green. When the light fades it begins to shine.`, mood: 0.5, intensity: 6 },
  { kind: 'bones', titles: ['the bones of something enormous', 'a long curved rib standing out of the ground'], text: (t) => `I found ${t}. Whatever it was, it lived here before me, and was much bigger.`, mood: 0.2, intensity: 6 },
  { kind: 'tree', titles: ['a tree that is much older than the others', 'a gnarled old tree with a hollow'], text: (t) => `I found ${t}. It is so old that it feels like meeting someone.`, mood: 0.4, intensity: 5 },
];

interface MysteryTpl { title: string; intro: string; clue: Array<{ kind: string; title: string; text: string }>; reveal: string; reward: Record<string, number> }
const MYSTERIES: MysteryTpl[] = [
  { title: 'the humming stones', intro: 'Sometimes, when the wind drops, I hear a faint note from somewhere out in the hills. I want to know where it comes from.',
    clue: [{ kind: 'stone', title: 'a stone that hums', text: 'A smooth grey stone hums softly when I rest my hand on it. The note is low and steady.' }, { kind: 'stone', title: 'a second humming stone', text: 'A second stone, far from the first, hums in the very same note. They are talking to each other.' }, { kind: 'stone', title: 'a third humming stone', text: 'A third stone. The three make a triangle, and in the middle the ground is hollow.' }],
    reveal: 'Under the middle of the triangle I found a clay whistle and some flint. When I blew the whistle, all three stones answered. Someone built a song into this place.', reward: { clay: 3, flint: 3 } },
  { title: 'the footprints that end', intro: 'I saw tiny footprints crossing the mud, neat as stitches. They stop in the middle of nowhere. Where did the creature go?',
    clue: [{ kind: 'prints', title: 'small prints in the mud', text: 'A line of small prints leads uphill. Whatever made them is light and quick and carries something heavy.' }, { kind: 'feather', title: 'a bright feather', text: 'A bright blue feather caught on a thorn, higher up. So the creature flies, at least part of the way.' }, { kind: 'nest', title: 'a hidden nest in the rocks', text: 'The prints end at a nest wedged between rocks, lined with shiny things: beads, a bit of glass, a coin with no face.' }],
    reveal: 'A magpie-like thing had been collecting shiny treasures here for years. I took only what it had no use for and left it a pretty stone in exchange.', reward: { sand: 2, flint: 2, berries: 3 } },
  { title: 'the lantern that lights itself', intro: 'Three nights now I have seen a small steady light far off between the trees. It does not move. It is not a fire.',
    clue: [{ kind: 'glow', title: 'a patch of glowing moss', text: 'Moss that glows green at dusk. It grows thicker the further I go in one direction.' }, { kind: 'lantern', title: 'a rusted lantern post', text: 'An old iron post with a glass lantern on top. The glass is clean, as if someone wipes it.' }, { kind: 'stump', title: 'a stump with a door', text: 'A hollow stump with a tiny round door, and a lit candle stub inside. Nobody is home; or nobody I can see.' }],
    reveal: 'There was a note under the candle: "For whoever is lost after dark. Rest here. Leave the light." I added a branch to the little woodpile beside it. It felt like being thanked.', reward: { branch: 4, herbs: 2 } },
  { title: 'the buried letter', intro: 'A corner of paper stuck out of the earth after the rain. I want to know who wrote it, and to whom.',
    clue: [{ kind: 'marker', title: 'a carved marker stone', text: 'A stone carved with an arrow and the words "three days north of the water". The carving is very old.' }, { kind: 'marker', title: 'a second marker, mossed over', text: 'Another marker with a second arrow, pointing toward a rock like a sleeping animal.' }, { kind: 'rock', title: 'a rock like a sleeping animal', text: 'Beneath the rock, in a rusted tin, is a letter. The ink has faded, but I can read the last line: "I hope you find this, and are not alone."' }],
    reveal: 'The letter was written to nobody in particular, to whoever came next. I wrote an answer, put it back in the tin, and buried it again. Now we are both someone\'s someone.', reward: { herbs: 3, berries: 3 } },
  { title: 'the circle of mushrooms', intro: 'There is a place where mushrooms grow in a perfect ring, and the grass inside never seems to grow.',
    clue: [{ kind: 'ring', title: 'a perfect ring of pale mushrooms', text: 'A ring of pale mushrooms, exactly round. Inside it the air feels warmer and very still.' }, { kind: 'bell', title: 'a bell with no clapper', text: 'A little brass bell with no clapper lies in the grass. When I shake it I hear it anyway.' }, { kind: 'door', title: 'a flat stone like a doorstep', text: 'A flat stone like a doorstep, with a faint outline of a door around it, sunk into the hillside.' }],
    reveal: 'The door did not open, but I sat on the doorstep and rang the bell I could not hear. Whatever is inside, I felt politely welcomed. I will not force it. Some mysteries are for keeping.', reward: { mushrooms: 3, nuts: 3 } },
];

export class Wonders {
  rng: Rng;
  constructor(private r: Resident) {
    (r.engine.state.flags.wonders ??= NONE()); for (const [k, v] of Object.entries(NONE())) (this.s as any)[k] ??= v;
    this.rng = new Rng(hashString(`wonders:${r.engine.state.seed}:${this.s.nextId}:${this.s.spawnSeq}`));
  }
  get s(): WondersState { return this.r.engine.state.flags.wonders as WondersState; }
  private get e() { return this.r.engine; }

  // ------------------------------------------------------------------ placement
  private place(minD: number, maxD: number, avoid: Array<{ x: number; y: number }> = []): { x: number; y: number } | null {
    const e = this.e;
    for (let i = 0; i < 90; i++) {
      const a = this.rng.next() * Math.PI * 2, d = minD + this.rng.next() * (maxD - minD);
      const x = Math.round(START.x + Math.cos(a) * d), y = Math.round(START.y + Math.sin(a) * d);
      if (x < 2 || y < 2 || x > W - 3 || y > H - 3) continue;
      const spot = e.world.walkable(x, y) ? { x, y } : e.world.freeSpotNear(x, y, 2);
      if (!spot) continue;
      if ([...this.s.hidden, ...avoid].some((h) => Math.hypot(h.x - spot.x, h.y - spot.y) < 6)) continue;
      return spot;
    }
    return null;
  }
  private addHidden(h: Omit<Hidden, 'id' | 'found' | 'born'>): Hidden { const s = this.s; const x: Hidden = { ...h, id: s.nextId++, found: false, born: this.e.time.day }; s.hidden.push(x); return x; }
  private spawnSingle() {
    const s = this.s, day = this.e.time.day; s.spawnSeq++; this.rng = new Rng(hashString(`wonders:${this.e.state.seed}:${s.nextId}:${s.spawnSeq}`));
    const have = new Set(s.hidden.filter((h) => !h.mystery).map((h) => h.kind));
    const kinds = SINGLES.filter((k) => !have.has(k.kind)); const k = kinds.length ? this.rng.pick(kinds) : this.rng.pick(SINGLES);
    const at = this.place(9, 24); if (!at) return;
    const title = this.rng.pick(k.titles);
    this.addHidden({ kind: k.kind, x: at.x, y: at.y, title, text: k.text(title), reward: k.reward, mood: k.mood });
    void day;
  }
  private spawnMystery() {
    const s = this.s; s.spawnSeq++; this.rng = new Rng(hashString(`wonders:${this.e.state.seed}:${s.nextId}:${s.spawnSeq}`));
    const tpl = MYSTERIES[s.mysteriesSeen % MYSTERIES.length]; const id = s.mysteries.length + 1;
    const pts: Array<{ x: number; y: number }> = []; let prev = START as { x: number; y: number };
    for (let i = 0; i < tpl.clue.length; i++) { const at = this.place(8 + i * 3, 20 + i * 2, pts); if (!at) return; pts.push(at); prev = at; } void prev;
    const ids = tpl.clue.map((c, i) => this.addHidden({ kind: c.kind, x: pts[i].x, y: pts[i].y, title: c.title, text: c.text, mystery: id, order: i, mood: 0.45 }).id);
    s.mysteries.push({ id, title: tpl.title, intro: tpl.intro, clues: ids, reveal: tpl.reveal, status: 'open', born: this.e.time.day });
    s.mysteriesSeen++;
    this.e.note({ kind: 'mystery', text: tpl.intro, topics: ['mystery', 'curiosity', tpl.title.replace(/^the /, '').replace(/ /g, '_')], valence: 0.2, importance: 5, arousal: 0.5 });
    this.r.moments?.add({ kind: 'mystery', title: `A mystery: ${tpl.title}`, text: tpl.intro, intensity: 6 });
    this.r.emit('announce', { text: `A new mystery has appeared: ${tpl.title}.` });
  }

  // ------------------------------------------------------------------ queries
  openMysteries() { return this.s.mysteries.filter((m) => m.status === 'open').length; }
  openMysteryTitles() { return this.s.mysteries.filter((m) => m.status === 'open').map((m) => m.title); }
  /** the next clue that can currently be found, if any */
  nextFindable(): Hidden | null {
    const s = this.s; let best: Hidden | null = null, bd = 1e9;
    for (const h of s.hidden) {
      if (h.found) continue;
      if (h.mystery && (h.order ?? 0) > 0) { const prev = s.hidden.find((x) => x.mystery === h.mystery && x.order === (h.order ?? 0) - 1); if (prev && !prev.found) continue; }
      const d = Math.hypot(h.x - this.e.me.x, h.y - this.e.me.y);
      if (d < bd) { bd = d; best = h; }
    }
    return best;
  }
  mysteryProgress(): number {
    const m = this.s.mysteries[this.s.mysteries.length - 1]; if (!m) return 0;
    const found = this.s.hidden.filter((h) => h.mystery === m.id && h.found).length;
    return m.status === 'solved' ? 1 : found / m.clues.length * 0.95;
  }
  /** A lead for the scripted mind: somewhere worth walking to. Only offered once the Resident has settled in a bit. */
  lead(): { x: number; y: number; why: string } | null {
    if (this.e.time.day < 2) return null;
    const h = this.nextFindable(); if (!h) return null;
    const m = h.mystery ? this.s.mysteries.find((x) => x.id === h.mystery) : null;
    return { x: h.x, y: h.y, why: m ? `I want to follow the trail of ${m.title}.` : 'I have a feeling there is something to find that way.' };
  }
  promptLines(): string[] {
    const s = this.s, L: string[] = [];
    if (s.sky) L.push(`IN THE SKY RIGHT NOW: ${s.sky.label}. (Rare. Worth stopping to look.)`);
    const open = s.mysteries.filter((m) => m.status === 'open');
    for (const m of open.slice(0, 1)) {
      const found = s.hidden.filter((h) => h.mystery === m.id && h.found);
      L.push(`AN OPEN MYSTERY: ${m.title}. ${m.intro} Clues found: ${found.length}/${m.clues.length}${found.length ? ` (latest: ${found[found.length - 1].title})` : ''}.`);
    }
    const nf = this.nextFindable();
    if (nf && this.e.time.day >= 2) { const dx = nf.x - this.e.me.x, dy = nf.y - this.e.me.y; const dir = Math.abs(dx) > Math.abs(dy) * 2 ? (dx > 0 ? 'east' : 'west') : Math.abs(dy) > Math.abs(dx) * 2 ? (dy > 0 ? 'south' : 'north') : `${dy > 0 ? 'south' : 'north'}${dx > 0 ? 'east' : 'west'}`; L.push(`A FAINT PULL: you sense something worth finding, perhaps ${Math.round(Math.hypot(dx, dy))} tiles to the ${dir} (x=${nf.x}, y=${nf.y}). You may move_to it if you like.`); }
    return L;
  }
  foundList() { return this.s.hidden.filter((h) => h.found).map((h) => ({ id: h.id, kind: h.kind, title: h.title, x: h.x, y: h.y, day: h.foundDay, mystery: h.mystery ?? null })); }
  publicView() {
    const s = this.s;
    return { sky: s.sky ? { kind: s.sky.kind, label: s.sky.label, until: s.sky.until } : null, found: this.foundList(), hiddenLeft: s.hidden.filter((h) => !h.found).length, mysteries: s.mysteries.map((m) => ({ id: m.id, title: m.title, status: m.status, intro: m.intro, clues: s.hidden.filter((h) => h.mystery === m.id).map((h) => (h.found ? { title: h.title, text: h.text, x: h.x, y: h.y } : null)), reveal: m.status === 'solved' ? m.reveal : null, born: m.born, solvedDay: m.solvedDay ?? null })), skySeen: s.seenSky };
  }

  // ------------------------------------------------------------------ per tick
  tick() {
    const e = this.e, s = this.s, t = e.time;
    if (e.tick === 0 || (!s.hidden.length && t.day >= 0 && e.tick > 2)) { if (!s.hidden.length) { for (let i = 0; i < 5; i++) this.spawnSingle(); } }
    // the world adds to itself over time
    if (t.day >= s.nextSpawnDay && s.hidden.filter((h) => !h.found && !h.mystery).length < 6) { s.nextSpawnDay = t.day + 4 + (s.spawnSeq % 3); this.spawnSingle(); this.e.note({ kind: 'change', text: 'Something about the island feels different today, as if it has been quietly rearranging itself.', topics: ['change', 'world'], valence: 0.1, importance: 2, arousal: 0.2 }); }
    if (t.day >= s.nextMysteryDay && this.openMysteries() === 0) { s.nextMysteryDay = t.day + 6; this.spawnMystery(); }
    // finding things
    const me = e.me;
    for (const h of s.hidden) {
      if (h.found) continue;
      if (h.mystery && (h.order ?? 0) > 0) { const prev = s.hidden.find((x) => x.mystery === h.mystery && x.order === (h.order ?? 0) - 1); if (prev && !prev.found) continue; }
      if (Math.hypot(h.x - me.x, h.y - me.y) <= 2.6) this.discover(h);
    }
    // the sky
    if (s.sky && e.tick >= s.sky.until) { s.sky = null; }
    this.skyTick(t);
  }
  private skyTick(t: GameTime) {
    const e = this.e, s = this.s; const w = e.state.weather.kind;
    const justCleared = (s.lastWeather === 'rain' || s.lastWeather === 'storm') && (w === 'clear' || w === 'cloudy');
    const justSnowed = s.lastWeather !== 'snow' && w === 'snow' && t.season === 'winter';
    s.lastWeather = w;
    if (s.sky || e.tick - s.lastSky < 40) return;
    const rng = new Rng(hashString(`sky:${e.state.seed}:${e.tick}`));
    for (const k of SKY) {
      let go = false;
      if (k.kind === 'rainbow') go = justCleared && k.ok(t, w) && rng.chance(k.p);
      else if (k.kind === 'snowfall') { go = justSnowed && (s.seenSky.snowfall_y ?? -1) < t.year; if (go) s.seenSky.snowfall_y = t.year; }
      else go = k.ok(t, w) && rng.chance(k.p);
      if (!go) continue;
      const dur = rng.int(k.dur[0], k.dur[1]);
      s.sky = { kind: k.kind, label: k.label, start: e.tick, until: e.tick + dur }; s.lastSky = e.tick; s.seenSky[k.kind] = (s.seenSky[k.kind] ?? 0) + 1;
      const first = s.seenSky[k.kind] === 1;
      e.note({ kind: 'wonder', text: `${k.line}${first ? ' I have never seen this before.' : ''}`, topics: ['sky', k.kind, 'wonder'], valence: 0.65, importance: first ? 8 : 6, arousal: 0.6 });
      for (const [n, v] of Object.entries(k.bonus)) (e.me.needs as any)[n] = Math.min(100, (e.me.needs as any)[n] + (v as number));
      e.me.mood.valence = Math.min(1, e.me.mood.valence + 0.12);
      this.r.moments?.add({ kind: 'sky', title: first ? `First ${k.kind === 'snowfall' ? 'snow' : k.label.replace(/^an? /, '')}` : k.label[0].toUpperCase() + k.label.slice(1), text: k.line, intensity: first ? k.intensity + 1 : k.intensity });
      this.r.inner?.noteNovelty(first ? 25 : 10);
      this.r.emit('announce', { text: `Look up: ${k.label}.` });
      return;
    }
  }
  private discover(h: Hidden) {
    const e = this.e, s = this.s, day = e.time.day; h.found = true; h.foundDay = day;
    e.note({ kind: 'found', text: h.text, topics: ['discovery', 'exploring', h.kind, ...(h.mystery ? ['mystery'] : [])], valence: Math.min(0.9, 0.3 + (h.mood ?? 0.4)), importance: h.mystery ? 7 : 6, arousal: 0.6, data: { hidden: h.id, kind: h.kind } });
    e.me.needs.curiosity = Math.min(100, e.me.needs.curiosity + 18); e.me.needs.purpose = Math.min(100, e.me.needs.purpose + 6); e.me.needs.comfort = Math.min(100, e.me.needs.comfort + 5);
    if (h.kind === 'spring') e.me.needs.health = Math.min(100, e.me.needs.health + 12);
    if (h.reward) for (const [item, n] of Object.entries(h.reward)) e.receiveGift(item, n);
    if (!h.mystery && h.kind === 'view' && !Object.keys(e.me.places).some((p) => /view|lookout/i.test(p))) e.me.places['Lookout'] = { x: h.x, y: h.y, day };
    this.r.inner?.noteNovelty(25);
    this.r.moments?.add({ kind: h.mystery ? 'clue' : 'find', title: `Found ${h.title}`, text: h.text, intensity: h.mystery ? 7 : 6, x: h.x, y: h.y });
    if (h.mystery) {
      const m = s.mysteries.find((x) => x.id === h.mystery)!; const all = s.hidden.filter((x) => x.mystery === m.id);
      if (all.every((x) => x.found) && m.status === 'open') {
        m.status = 'solved'; m.solvedDay = day;
        const tpl = MYSTERIES.find((t) => t.title === m.title); if (tpl) for (const [item, n] of Object.entries(tpl.reward)) e.receiveGift(item, n);
        e.note({ kind: 'mystery_solved', text: `I solved ${m.title}. ${m.reveal}`, topics: ['mystery', 'pride', 'discovery'], valence: 0.9, importance: 9, arousal: 0.7 });
        e.me.needs.purpose = Math.min(100, e.me.needs.purpose + 25); e.me.mood.valence = Math.min(1, e.me.mood.valence + 0.25);
        this.r.mem.addJournal({ day, tick: e.tick, kind: 'note', title: `Solved: ${m.title}`, text: m.reveal });
        this.r.moments?.add({ kind: 'mystery', title: `Solved: ${m.title}`, text: m.reveal, intensity: 9, x: h.x, y: h.y });
        this.r.emit('announce', { text: `Mystery solved: ${m.title}.` });
      }
    }
    this.r.emit('found', { title: h.title, kind: h.kind });
  }
}
