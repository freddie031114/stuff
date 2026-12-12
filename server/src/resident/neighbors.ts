import { z } from 'zod';
import { kamiSide } from './nbtalk.js';
import type { Resident } from './resident.js';
import { Rng, hashString } from '../util/rng.js';
import { W, H, START } from './state.js';

/**
 * Neighbors: three people who live near Kami for stretches, go away, and come back. Each has a name, a look, a temper, a routine, a few
 * memories and feelings about Kami and about each other (friendship, rivalry, a crush, a debt, a shared project, gossip).
 * Their walking, sleeping and meeting is plain code. Their talk is scripted, and sometimes (inside a hard daily allowance, only when the
 * free-tier models are healthy) written by a small model call, so they never starve Kami of quota. Like Kami, they do not know what they
 * are: they live in this world and that is all. Everything they say is screened before anyone sees it.
 */
export type Tag = 'friendship' | 'rivalry' | 'crush' | 'debt' | 'project' | 'gossip';
interface Cast { id: string; name: string; color: string; accent: string; shape: 'round' | 'tall' | 'long' | 'squat'; trait: string; job: string; quirk: string; angle: number; stay: number; away: number; offset: number; from: string }
export const CAST: Cast[] = [
  { id: 'odo', name: 'Odo', color: '#8a6a48', accent: '#d9a441', shape: 'squat', trait: 'gruff and quietly generous', job: 'mends broken things', quirk: 'talks to the things he mends', angle: 2.6, stay: 6, away: 4, offset: 0, from: 'the north hills' },
  { id: 'mira', name: 'Mira', color: '#5f8fb0', accent: '#f2e3a0', shape: 'tall', trait: 'chatty, sharp-eyed, loves gossip', job: 'weaves nets and sells fish', quirk: 'keeps count of everyone\'s mistakes, kindly', angle: 0.6, stay: 7, away: 3, offset: 3, from: 'the far shore' },
  { id: 'pim', name: 'Pim', color: '#b2658a', accent: '#8ee0c0', shape: 'round', trait: 'small, wide-eyed, counts stars', job: 'wanders and collects questions', quirk: 'asks why about everything twice', angle: 4.5, stay: 5, away: 5, offset: 6, from: 'somewhere past the reeds' },
];
const BY = new Map(CAST.map((c) => [c.id, c]));
const TAGS: Tag[] = ['friendship', 'rivalry', 'crush', 'debt', 'project', 'gossip'];

interface Rel { score: number; tag: Tag }
export interface NState { id: string; here: boolean; x: number; y: number; mode: 'arriving' | 'sleep' | 'work' | 'wander' | 'gather' | 'visit' | 'leaving'; mood: string; relKami: number; rel: Record<string, Rel>; mem: string[]; arrived: number; say: { text: string; until: number } | null; /* until = a tick number */ talks: number; gifts: number }
export interface Convo { id: number; tick: number; day: number; a: string; b: string; lines: Array<{ who: string; text: string }>; tag: Tag; via: 'model' | 'script' }
interface NbState { n: NState[]; log: Convo[]; nextId: number; llm: { key: string; n: number }; lastTalk: number; pairLast: Record<string, number>; day: number; momentsToday: number; kite: number; lanternBack: boolean; seeded: boolean; kamiSaid?: string[]; /** a day on which all three were asked to come (the lantern night) */ invite?: number }
const NONE = (): NbState => ({ n: [], log: [], nextId: 1, llm: { key: '', n: 0 }, lastTalk: -99, pairLast: {}, day: -1, momentsToday: 0, kite: 0, lanternBack: false, seeded: false });

const BANNED = /\b(AI|A\.I\.|simulation|simulated|artificial|language model|the model|the server|the owner|tokens?|programme?d?|chatbot|algorithm|computers?|software|internet)\b/i;
const LineSchema = z.object({ lines: z.array(z.object({ who: z.string().trim().min(1).max(20), text: z.string().trim().min(1).max(220) })).min(2).max(4), shift: z.number().min(-12).max(12).optional(), memory: z.string().trim().max(140).optional() });
const DAILY_CALLS = () => Math.max(0, Math.min(200, Number(process.env.RESIDENT_NEIGHBOR_CALLS ?? 24) || 24));
const MAX_MOMENTS_PER_DAY = 3;
const START_DAY = () => Number(process.env.RESIDENT_NEIGHBOR_START_DAY ?? 3);

// ------------------------------------------------------------------ scripted talk (used whenever the models are busy or the allowance is spent)
type Pool = Record<Tag, string[][]>;
const SCRIPT: Pool = {
  friendship: [
    ['{b}, you look like you have not slept. Come and sit.', 'I slept fine. I just forgot to stop thinking about {topic}.'],
    ['I saved you the good end of the bread, {b}.', '{a}, that is the best thing anyone has said all week.'],
    ['Do you ever feel the ground is humming a little?', 'Only when you ask me, {a}. Now I cannot stop noticing it.'],
    ['I told the fire about you.', 'What did the fire say?', ],
    ['It is a good evening for doing nothing, {b}.', 'Then let us do it very well.'],
  ],
  rivalry: [
    ['That is MY spot by the water, {b}.', 'Your name is not on it, {a}.'],
    ['I counted your nets, {b}. Two are crooked.', 'They are crooked on purpose, {a}. It is a style.'],
    ['Whoever moved my stones will hear about it.', 'The stones moved themselves, {a}. They have opinions.'],
    ['I could have mended that in half the time.', 'You could have. You did not. That is the difference.'],
    ['You always take the biggest fish, {b}.', 'You always ask after it, {a}. Draw your own conclusions.'],
  ],
  crush: [
    ['{b}... did you do something different with your hair? Or your nets? Or the weather?', 'The weather, I think, {a}. Probably the weather.'],
    ['I brought you something. It is just a shell. It is not special. It is very special.', 'It is a very nice shell, {a}. Thank you, I think?'],
    ['I walked by your camp twice today. By accident. Both times.', 'Both times, {a}? That is some accident.'],
  ],
  debt: [
    ['I still have your lantern. I will bring it back. Soon. Eventually.', 'It has been quite a few days, {b}.'],
    ['I owe you a lantern and an apology.', 'Bring the lantern first. We will see about the apology.'],
    ['I counted: I owe you three favours and one very small lie.', 'I will take the favours, {b}. We can forget the lie.'],
  ],
  project: [
    ['If we tie the long ribs here, the kite might not fall over.', 'Might. I love that word, {b}. Pass me the string.'],
    ['It leans a bit. Is it supposed to lean?', 'Everything good leans a bit, {a}.'],
    ['One more knot and it flies. I can feel it.', 'You said that three knots ago.'],
  ],
  gossip: [
    ['Have you heard? {c} has been talking to the pond again.', 'What does the pond say?', ],
    ['I will tell you something, but it stays between us and the whole shore.', 'Then I already know it, {a}. Say it anyway.'],
    ['{c} was seen carrying something heavy and looking guilty.', 'Everyone looks guilty carrying something heavy, {a}.'],
  ],
};
const TOPICS = ['the pond', 'a very round stone', 'what the stars are made of', 'whether fish dream', 'the long grass', 'how far the shore goes', 'why fire leans toward the wind'];
const WITH_KAMI: Record<Tag, string[]> = {
  friendship: ['{a}: Kami! I walked the long way round just to say hello.', '{a}: There you are. I had a feeling you would be near the fire.', '{a}: You always look like you are in the middle of an idea. Is it a good one?'],
  rivalry: ['{a}: Kami, tell {c} that the shore is big enough for both of us. I mean it. Mostly.'],
  crush: ['{a}: Kami, if you were to see {c} today... no. Nothing. Forget it. Hello!'],
  debt: ['{a}: Kami, I have not forgotten the lantern. It is just taking a while to be forgotten.'],
  project: ['{a}: Kami, come and look at the kite. It is mostly kite already.'],
  gossip: ['{a}: Kami, you did not hear this from me, but {c} has been very mysterious lately.'],
};
const KAMI_REPLY = ['Kami: I was just thinking about that, funnily enough.', 'Kami: Sit with me a little. The fire has room.', 'Kami: Tell me more. I like how you tell things.', 'Kami: That is the nicest thing I heard today, and I heard a bird.', 'Kami: Hm. I will think about that all afternoon.'];

const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_m, k) => v[k] ?? '');
const clamp = (n: number, lo = -100, hi = 100) => Math.max(lo, Math.min(hi, n));

/** what a return feels like, per neighbor, so two returns never end in the same words */
const BACK_TAIL: Record<string, string> = { odo: 'Something will be mended by evening, whether it was broken or not.', mira: 'There will be fish stories, and most of them will have grown.', pim: 'I am watching the sky for whatever Pim has been counting.' };

export class Neighbors {
  private busy = false;
  constructor(private r: Resident) { (r.engine.state.flags.neighbors ??= NONE()); for (const [k, v] of Object.entries(NONE())) (this.s as any)[k] ??= v; this.seed(); }
  get s(): NbState { return this.r.engine.state.flags.neighbors as NbState; }
  private get e() { return this.r.engine; }
  private nb(id: string) { return this.s.n.find((x) => x.id === id)!; }

  private seed() {
    const s = this.s; if (s.seeded) return; s.seeded = true;
    for (const c of CAST) {
      const rel: Record<string, Rel> = {};
      for (const o of CAST) if (o.id !== c.id) rel[o.id] = { score: 5, tag: 'friendship' };
      s.n.push({ id: c.id, here: false, x: 0, y: 0, mode: 'sleep', mood: 'easy', relKami: 10, rel, mem: [], arrived: -1, say: null, talks: 0, gifts: 0 });
    }
    // how they start: Odo and Mira rub each other the wrong way, Mira is soft on Odo, Pim owes Kami a lantern, Odo and Pim are building a kite
    this.nb('odo').rel.mira = { score: -18, tag: 'rivalry' }; this.nb('mira').rel.odo = { score: 25, tag: 'crush' };
    this.nb('pim').relKami = 20; this.nb('odo').rel.pim = { score: 30, tag: 'project' }; this.nb('pim').rel.odo = { score: 30, tag: 'project' };
  }

  private presentOn(c: Cast, day: number) { return ((day + c.offset) % (c.stay + c.away)) < c.stay; }
  private camp(c: Cast) {
    const home = this.e.me.places?.home ?? START, e = this.e;
    for (const dr of [9, 8, 10, 7, 11, 6]) {
      const x = Math.round(home.x + Math.cos(c.angle) * dr), y = Math.round(home.y + Math.sin(c.angle) * dr);
      if (x < 2 || y < 2 || x >= W - 2 || y >= H - 2) continue;
      const spot = e.world.walkable(x, y) ? { x, y } : e.world.freeSpotNear(x, y, 3);
      if (spot) return spot;
    }
    return { x: START.x + 6, y: START.y + 6 };
  }
  private edgeFor(c: Cast) {
    const e = this.e, x = Math.round(Math.max(3, Math.min(W - 4, START.x + Math.cos(c.angle) * 26))), y = Math.round(Math.max(3, Math.min(H - 4, START.y + Math.sin(c.angle) * 26)));
    return e.world.walkable(x, y) ? { x, y } : e.world.freeSpotNear(x, y, 8) ?? { x, y };
  }
  private hearth() { const h = this.e.me.places?.home ?? START; return { x: h.x + 2, y: h.y + 1 }; }

  private moment(title: string, text: string, intensity: number, at?: { x: number; y: number }, force = false) {
    const s = this.s, t = this.e.time;
    if (s.day !== t.day) { s.day = t.day; s.momentsToday = 0; }
    if (!force && s.momentsToday >= MAX_MOMENTS_PER_DAY) return;
    s.momentsToday++;
    try { this.r.moments.add({ kind: 'neighbor', title, text, intensity, x: at ? Math.round(at.x) : undefined, y: at ? Math.round(at.y) : undefined }); } catch { /* a missing highlight never stops a life */ }
  }
  private remember(n: NState, text: string) { n.mem.push(`Day ${this.e.time.day + 1}: ${text}`.slice(0, 160)); if (n.mem.length > 8) n.mem.shift(); }

  // ------------------------------------------------------------------ coming and going
  private rollover() {
    const day = this.e.time.day;
    for (const c of CAST) {
      const n = this.nb(c.id), want = this.presentOn(c, day) || this.s.invite === day;
      if (want && !n.here) {
        const edge = this.edgeFor(c); n.here = true; n.x = edge.x; n.y = edge.y; n.mode = 'arriving'; n.arrived = day; n.say = null;
        const first = n.talks === 0 && n.mem.length === 0;
        this.moment(`Saw ${c.name} arrive from ${c.from}`, first ? `A stranger came walking in from ${c.from}: ${c.name}, ${c.trait}. ${c.name} ${c.job}.` : `${c.name} came back from ${c.from}, a little dustier, a little louder.`, first ? 6 : 5, edge, first);
        this.remember(n, first ? `Arrived here for the first time, from ${c.from}.` : `Came back from ${c.from}.`);
      } else if (!want && n.here && n.mode !== 'leaving') { n.mode = 'leaving'; this.moment(`Said goodbye to ${c.name}`, `${c.name} packed up and set off toward ${c.from}. The camp felt very quiet.`, 4); }
    }
  }

  private goal(n: NState, c: Cast, hour: number): { x: number; y: number; speed: number } {
    const camp = this.camp(c), rng = new Rng(hashString(`nb:${this.e.state.seed}:${this.e.tick}:${c.id}`)), e = this.e;
    if (n.mode === 'arriving') { if (Math.hypot(n.x - camp.x, n.y - camp.y) < 2) n.mode = 'wander'; return { ...camp, speed: 1.3 }; }
    if (n.mode === 'leaving') { const edge = this.edgeFor(c); if (Math.hypot(n.x - edge.x, n.y - edge.y) < 3) { n.here = false; n.say = null; } return { ...edge, speed: 1.3 }; }
    const night = hour >= 22 || hour < 6;
    if (night) { n.mode = 'sleep'; return { ...camp, speed: 0.8 }; }
    if ((hour >= 12 && hour < 14) || (hour >= 19 && hour < 22)) { n.mode = 'gather'; const h = this.hearth(); const a = (CAST.indexOf(c) / 3) * 6.28; return { x: h.x + Math.cos(a) * 2.2, y: h.y + Math.sin(a) * 2.2, speed: 0.9 }; }
    if (hour >= 15 && hour < 19 && n.relKami > 25 && rng.chance(0.5)) { n.mode = 'visit'; return { x: e.me.x + 2, y: e.me.y + 1, speed: 0.8 }; }
    n.mode = hour < 12 ? 'work' : 'wander';
    return { x: camp.x + (rng.next() - 0.5) * (n.mode === 'work' ? 5 : 14), y: camp.y + (rng.next() - 0.5) * (n.mode === 'work' ? 5 : 14), speed: n.mode === 'work' ? 0.4 : 0.7 };
  }
  private stepTo(n: NState, g: { x: number; y: number; speed: number }) {
    const dx = g.x - n.x, dy = g.y - n.y, L = Math.hypot(dx, dy); if (L < 0.3) return;
    const st = Math.min(L, g.speed), nx = n.x + (dx / L) * st, ny = n.y + (dy / L) * st, e = this.e;
    const ok = (x: number, y: number) => x > 0.5 && y > 0.5 && x < W - 1.5 && y < H - 1.5 && e.world.walkable(Math.floor(x), Math.floor(y));
    if (ok(nx, ny)) { n.x = nx; n.y = ny; return; }
    for (const a of [0.9, -0.9, 1.8, -1.8]) { const ang = Math.atan2(dy, dx) + a, px = n.x + Math.cos(ang) * st, py = n.y + Math.sin(ang) * st; if (ok(px, py)) { n.x = px; n.y = py; return; } }
  }

  tick() {
    const e = this.e, s = this.s, t = e.time;
    if (t.day < START_DAY()) return; // the first days are Kami alone
    if (s.day !== t.day) { s.day = t.day; s.momentsToday = 0; this.rollover(); }
    for (const c of CAST) {
      const n = this.nb(c.id); if (!n.here) continue;
      if (n.say && n.say.until < e.tick) n.say = null;
      this.stepTo(n, this.goal(n, c, t.hour));
    }
    if (!this.busy && e.tick - s.lastTalk > 12 && !this.r.killed) { const pair = this.pickPair(); if (pair) void this.converse(pair).catch(() => { this.busy = false; }); }
  }

  private pickPair(): { a: NState; b: NState | null } | null {
    const e = this.e, s = this.s, h = e.time.hour; if (h >= 22 || h < 6) return null;
    const here = s.n.filter((x) => x.here && x.mode !== 'arriving' && x.mode !== 'leaving' && x.mode !== 'sleep');
    const cands: Array<{ a: NState; b: NState | null; w: number }> = [];
    for (let i = 0; i < here.length; i++) {
      for (let j = i + 1; j < here.length; j++) {
        const A = here[i], B = here[j], d = Math.hypot(A.x - B.x, A.y - B.y); if (d > 4.5) continue;
        const key = [A.id, B.id].sort().join('+'); if (e.tick - (s.pairLast[key] ?? -999) < 80) continue;
        const drama = Math.abs(A.rel[B.id].score) / 50 + (A.rel[B.id].tag === 'crush' || B.rel[A.id].tag === 'crush' ? 1 : 0);
        cands.push({ a: A, b: B, w: 2.5 + drama * 2 });
      }
      const A = here[i], d = Math.hypot(A.x - e.me.x, A.y - e.me.y); const key = `${A.id}+kami`;
      if (d <= 4.5 && e.me.status !== 'sleeping' && e.tick - (s.pairLast[key] ?? -999) >= 70) cands.push({ a: A, b: null, w: 1 + Math.max(0, A.relKami) / 80 });
    }
    if (!cands.length) return null;
    const rng = new Rng(hashString(`pair:${e.state.seed}:${e.tick}`));
    return rng.weighted(cands, cands.map((c) => c.w));
  }

  private tagFor(a: NState, b: NState | null): Tag {
    const rng = new Rng(hashString(`tag:${this.e.state.seed}:${this.e.tick}:${a.id}`));
    if (!b) { const pool: Tag[] = ['friendship', 'gossip']; if (a.id === 'pim' && !this.s.lanternBack) pool.push('debt', 'debt'); if (a.id === 'mira') pool.push('gossip'); if (a.rel.odo?.tag === 'rivalry') pool.push('rivalry'); if (a.id === 'odo' || a.id === 'pim') pool.push('project'); return rng.pick(pool); }
    const ab = a.rel[b.id], ba = b.rel[a.id];
    const pool: Tag[] = [ab.tag, ba.tag, 'gossip']; if (ab.tag === 'friendship') pool.push('friendship'); if (ab.tag === 'crush' || ba.tag === 'crush') pool.push('crush', 'crush'); return rng.pick(pool);
  }

  // ------------------------------------------------------------------ talk
  private llmOk(): boolean {
    const s = this.s, key = new Date().toISOString().slice(0, 10);
    if (s.llm.key !== key) s.llm = { key, n: 0 };
    return s.llm.n < DAILY_CALLS() && this.r.llm.live && !this.r.llm.resting;
  }
  /** Kami's side, from its real state; remembers the last ten so none repeats */
  private kamiReply(other: string, said: string, tag: Tag, rng: Rng): string {
    const s = this.s; s.kamiSaid ??= [];
    let t: string; try { t = kamiSide(this.r, other, said, tag, rng, s.kamiSaid); } catch { t = rng.pick(KAMI_REPLY).replace(/^Kami: /, ''); }
    s.kamiSaid.push(t); if (s.kamiSaid.length > 10) s.kamiSaid.shift(); return t;
  }
  private scripted(a: NState, b: NState | null, tag: Tag, rng: Rng): Array<{ who: string; text: string }> {
    const A = BY.get(a.id)!, B = b ? BY.get(b.id)! : null;
    const third = CAST.filter((c) => c.id !== a.id && c.id !== b?.id)[0]?.name ?? 'someone';
    const v = { a: A.name, b: B?.name ?? 'Kami', c: third, topic: rng.pick(TOPICS) };
    if (!b) { const l = rng.pick(WITH_KAMI[tag] ?? WITH_KAMI.friendship); return [{ who: A.name, text: fill(l.replace(/^\{a\}: /, ''), v) }, { who: 'Kami', text: this.kamiReply(A.name, fill(l.replace(/^\{a\}: /, ''), v), tag, rng) }]; }
    const pair = rng.pick(SCRIPT[tag] ?? SCRIPT.friendship);
    return pair.map((t, i) => ({ who: i % 2 === 0 ? A.name : B!.name, text: fill(t, v) }));
  }
  private async converse(p: { a: NState; b: NState | null }) {
    this.busy = true;
    let { a, b } = p; const s = this.e.state.flags.neighbors as NbState, e = this.e;
    const tag = this.tagFor(a, b);
    if (b && tag === 'crush' && a.rel[b.id].tag !== 'crush' && b.rel[a.id].tag === 'crush') [a, b] = [b, a]; // the one with the crush is the one who speaks
    const A = BY.get(a.id)!, B = b ? BY.get(b.id)! : null;
    const rng = new Rng(hashString(`talk:${e.state.seed}:${e.tick}:${a.id}:${b?.id ?? 'k'}`));
    s.lastTalk = e.tick; s.pairLast[[a.id, b?.id ?? 'kami'].sort().join('+')] = e.tick;
    let lines = this.scripted(a, b, tag, rng), via: Convo['via'] = 'script', shift = tag === 'rivalry' ? -3 : tag === 'crush' ? 2 : 3, memory = '';
    try {
      if (this.llmOk()) {
        s.llm.n++;
        const res = await this.r.llm.call({
          role: 'routine', kind: 'neighbors', chain: 'routine', effort: 'off', maxTokens: 260,
          stable: 'You write one very short exchange between people who live in a small wild island world. Warm, odd, specific, funny; they never explain themselves and know nothing outside this island. Reply ONLY JSON: {"lines":[{"who":"Name","text":"..."}],"shift":-12..12,"memory":"one short sentence"}. 2 to 4 lines, each under 160 characters. Plain words. No stage directions.',
          dynamic: [`Time: ${e.time.label}, ${e.time.season}, ${e.state.weather.kind}. Place: ${e.placeLabel(Math.round(a.x), Math.round(a.y))}.`,
            `${A.name}: ${A.trait}; ${A.job}; ${A.quirk}. Feeling ${a.mood}.`,
            B ? `${B.name}: ${B.trait}; ${B.job}; ${B.quirk}.` : `Kami: a quiet wanderer who lives alone near the fire, building things. Kami is currently ${e.me.status}, mood ${e.me.mood.word}.`,
            `What is between them (${tag}): ${B ? `${A.name} feels ${a.rel[b!.id].score} about ${B.name} (${a.rel[b!.id].tag})` : `${A.name} feels ${a.relKami} about Kami`}.`,
            a.mem.length ? `${A.name} remembers: ${a.mem.slice(-2).join(' ')}` : '', tag === 'debt' ? 'Pim borrowed Kami\'s lantern long ago and has not returned it.' : '', tag === 'project' ? 'Odo and Pim are building a big kite together.' : '',
            `Write the exchange between ${A.name} and ${B?.name ?? 'Kami'}. Names in "who" must be exactly those.`].filter(Boolean).join('\n'),
          schema: LineSchema, mock: () => ({ lines: lines.map((l) => ({ who: l.who, text: l.text })).concat(lines.length < 2 ? [{ who: 'Kami', text: '...' }] : []).slice(0, 4), shift }),
        });
        if (!res.mocked) {
          const ok = res.value.lines.every((l) => !BANNED.test(l.text) && (l.who === A.name || l.who === (B?.name ?? 'Kami')));
          if (ok) { lines = res.value.lines.map((l) => ({ who: l.who, text: l.text.replace(/\s+/g, ' ').slice(0, 200) })); via = 'model'; shift = res.value.shift ?? shift; memory = res.value.memory && !BANNED.test(res.value.memory) ? res.value.memory : ''; }
        }
      }
    } catch { /* scripted talk stands */ }
    try { lines = this.r.act2.talkHook(a.id, A.name, lines); } catch { /* a ladder rung never stops a conversation */ }
    this.commit(a, b, tag, lines, via, shift, memory);
    this.busy = false;
  }

  private commit(a: NState, b: NState | null, tag: Tag, lines: Array<{ who: string; text: string }>, via: Convo['via'], shift: number, memory: string) {
    const s = this.s, e = this.e, A = BY.get(a.id)!, B = b ? BY.get(b.id)! : null;
    const convo: Convo = { id: s.nextId++, tick: e.tick, day: e.time.day, a: a.id, b: b?.id ?? 'kami', lines: lines.slice(0, 4), tag, via };
    s.log.push(convo); if (s.log.length > 30) s.log.shift();
    a.talks++; if (b) b.talks++;
    const last = lines.find((l) => l.who === A.name) ?? lines[0]; a.say = { text: last.text, until: e.tick + 3 };
    const other = lines.find((l) => l.who !== A.name); if (b && other) b.say = { text: other.text, until: e.tick + 3 };
    // feelings move; a crush, a rivalry and a friendship each have their own ways of changing
    let line = '', title = '';
    if (b) {
      const ab = a.rel[b.id], ba = b.rel[a.id]; ab.score = clamp(ab.score + shift); ba.score = clamp(ba.score + (tag === 'crush' ? (ba.score < 20 ? 0 : -1) : Math.round(shift * 0.8)));
      if (tag === 'rivalry') { if (ab.score < -30) ab.tag = 'rivalry'; } else if (tag === 'friendship' && ab.score > 40 && ab.tag !== 'crush' && ab.tag !== 'project') ab.tag = 'friendship';
      if (ab.tag === 'rivalry' && ab.score > 10) ab.tag = 'friendship';
      if (tag === 'project') { s.kite++; if (s.kite === 6) { this.moment('Watched a kite finally fly', `Odo and Pim's kite went up over the shore and stayed there, tugging at its string like a happy animal.`, 7, { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, true); this.remember(a, 'The kite flew.'); this.remember(b, 'The kite flew.'); ab.tag = ba.tag = 'friendship'; } }
      title = tag === 'rivalry' ? `Watched ${A.name} and ${B!.name} argue` : tag === 'crush' ? `Overheard ${A.name} being awkward at ${B!.name}` : tag === 'project' ? `Watched ${A.name} and ${B!.name} fuss over their kite` : `Overheard ${A.name} and ${B!.name} talking`;
      line = `${A.name} and ${B!.name}: “${lines[0].text}”${lines[1] ? ` — “${lines[1].text}”` : ''}`;
      this.remember(a, memory || `Talked with ${B!.name} (${tag}).`); this.remember(b, `Talked with ${A.name} (${tag}).`);
      if (tag === 'rivalry' || tag === 'crush' || Math.abs(shift) >= 6) this.moment(title, line, tag === 'rivalry' || tag === 'crush' ? 5 : 4, { x: a.x, y: a.y });
    } else {
      a.relKami = clamp(a.relKami + shift + 1); title = `Talked with ${A.name}`;
      line = `${A.name} to Kami: “${lines[0].text}”`;
      this.remember(a, memory || `Talked with Kami (${tag}).`);
      try { this.r.mem.addEpisode({ tick: e.tick, day: e.time.day, kind: 'neighbor', text: `${A.name} (${A.trait}) came to talk. ${lines.map((l) => `${l.who}: ${l.text}`).join(' ')}`.slice(0, 560), people: [A.name], topics: ['neighbors', A.name.toLowerCase()], valence: 0.3 + (tag === 'rivalry' ? -0.2 : 0.1), arousal: 0.4, importance: 4 }); } catch { /* memory is best effort */ }
      e.me.needs.social = Math.min(100, e.me.needs.social + 6);
      if (tag === 'debt' && !s.lanternBack && a.relKami > 25 && a.talks >= 3) { s.lanternBack = true; a.relKami = clamp(a.relKami + 10); this.moment('Got the lantern back', 'Pim turned up with the lantern at last, polished, slightly bent, and extremely proud. “I only borrowed it for the stars,” Pim said. “They were very good.”', 6, { x: a.x, y: a.y }, true); e.receiveGift('flint', 1); this.remember(a, 'Gave the lantern back to Kami.'); }
      else if (a.relKami > 40 && a.gifts < 6 && a.talks % 3 === 0 && e.receiveGift(['berries', 'nuts', 'fruit', 'herbs'][a.talks % 4], 1)) { a.gifts++; this.moment(`Was given a gift by ${A.name}`, `${A.name} left something by the fire and pretended it was an accident.`, 4, { x: a.x, y: a.y }); }
      else if (tag !== 'gossip' || shift >= 3) this.moment(title, line, 4, { x: a.x, y: a.y });
    }
    this.r.emit('neighbor_talk', { a: A.name, b: B?.name ?? 'Kami', text: lines[0].text });
  }

  /** who arrives or leaves on a given day (for the "tomorrow" hook of a daily episode) */
  changesOn(day: number) {
    const arriving: string[] = [], leaving: string[] = [];
    if (day >= START_DAY()) for (const c of CAST) { const was = this.presentOn(c, day - 1), now = this.presentOn(c, day); if (now && !was) arriving.push(c.name); if (!now && was) leaving.push(c.name); }
    return { arriving, leaving };
  }

  // ------------------------------------------------------------------ for the mind and the page
  here(): NState[] { return this.s.n.filter((n) => n.here); }
  promptLines(): string[] {
    const here = this.here(); if (!here.length) return [];
    const bits = here.map((n) => { const c = BY.get(n.id)!; const feel = n.relKami > 40 ? 'a friend' : n.relKami > 15 ? 'friendly' : n.relKami < -15 ? 'cool toward you' : 'still a little strange to you'; return `${c.name} (${c.trait}; ${c.job}; ${feel}) is ${n.mode === 'sleep' ? 'asleep at camp' : n.mode === 'gather' ? 'by the fire' : n.mode === 'visit' ? 'coming to see you' : 'about'}`; });
    const out = [`NEIGHBORS here these days: ${bits.join('; ')}.`];
    const recent = this.s.log.slice(-2).map((c) => `${BY.get(c.a)?.name ?? c.a} and ${c.b === 'kami' ? 'you' : BY.get(c.b)?.name} (${c.tag})`);
    if (recent.length) out.push(`Lately: ${recent.join('; ')}. They are real people to you; you may speak to them.`);
    if (this.nb('pim').here && !this.s.lanternBack) out.push('Pim still has your lantern.');
    return out;
  }
  thoughtLines(): string[] {
    const out: string[] = [], day = this.e.time.day;
    for (const n of this.here()) {
      const c = BY.get(n.id)!;
      if (n.arrived === day) out.push(`${c.name} is back from ${c.from}. ${BACK_TAIL[n.id] ?? 'The island feels fuller already.'}`);
      const m = n.mem[n.mem.length - 1]; if (m && /Talked with Kami/.test(m)) out.push(`${c.name} said something to me today that I keep turning over.`);
      if (n.rel.odo?.tag === 'rivalry' || n.rel.mira?.tag === 'rivalry') out.push(`${c.name} and the others do not quite get along. I try to be fair to everyone, and fail a little.`);
    }
    if (this.s.kite >= 2 && this.s.kite < 6) out.push('Odo and Pim are building a kite. I keep checking whether it leans.');
    return out;
  }
  publicView() {
    const s = this.s, day = this.e.time.day;
    return {
      here: s.n.filter((n) => n.here).map((n) => { const c = BY.get(n.id)!; return { id: n.id, name: c.name, trait: c.trait, job: c.job, mode: n.mode, mood: n.mood, color: c.color, accent: c.accent, shape: c.shape, x: Math.round(n.x * 100) / 100, y: Math.round(n.y * 100) / 100, say: n.say && n.say.until >= this.e.tick ? n.say.text : null, feel: n.relKami, memory: n.mem[n.mem.length - 1] ?? null, daysHere: Math.max(0, day - n.arrived) }; }),
      away: s.n.filter((n) => !n.here).map((n) => { const c = BY.get(n.id)!; let back = day; for (let i = 0; i < 40; i++, back++) if (this.presentOn(c, back)) break; return { id: n.id, name: c.name, from: c.from, back: back + 1 }; }),
      web: s.n.flatMap((n) => Object.entries(n.rel).filter(([, r]) => r.tag !== 'friendship' || Math.abs(r.score) > 30).map(([o, r]) => ({ from: BY.get(n.id)!.name, to: BY.get(o)!.name, tag: r.tag, score: r.score }))),
      talks: s.log.slice(-6).reverse().map((c) => ({ id: c.id, day: c.day, a: BY.get(c.a)?.name ?? c.a, b: c.b === 'kami' ? 'Kami' : BY.get(c.b)?.name, tag: c.tag, lines: c.lines })),
      kite: s.kite, llm: { today: s.llm.n, cap: DAILY_CALLS() },
    };
  }
}
