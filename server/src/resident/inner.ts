import type { Resident } from './resident.js';
import { createHash } from 'node:crypto';
import { Rng, hashString } from '../util/rng.js';
import { W, H } from './state.js';

/**
 * The Resident's inner life: long-term goals it chooses itself, a mood that carries over from day to day,
 * a private journal that shapes later behaviour, boredom and curiosity drives, and how it feels about the people it has met.
 * All state lives in engine.state.flags.life (so it persists with the world). Nothing here is ever sent to a model
 * unless it is the Resident's own words or a number.
 */
export type GoalKind = 'explore' | 'build' | 'garden' | 'create' | 'learn' | 'friend' | 'write' | 'mystery' | 'custom';
export interface Goal { id: number; text: string; why: string; kind: GoalKind; born: number; status: 'active' | 'achieved' | 'dropped'; progress: number; lastDay: number; endedDay?: number; notes: string[] }
export interface MoodDay { day: number; word: string; valence: number }
export interface PrivateNote { day: number; text: string }
export interface LifeState {
  goals: Goal[]; nextGoal: number;
  moodDays: MoodDay[]; moodBase: number;
  boredom: number; curiosity: number; novelty: number;
  recent: string[]; privateNotes: PrivateNote[];
  /** the day's rhythm: what it meant to do this morning, and whether it has checked in at midday and reflected tonight */
  rhythm?: { day: number; morning?: string; midday?: boolean; evening?: boolean };
}
const fresh = (): LifeState => ({ goals: [], nextGoal: 1, moodDays: [], moodBase: 0.1, boredom: 10, curiosity: 60, novelty: 0, recent: [], privateNotes: [] });
const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));

export const MAX_ACTIVE_GOALS = 3;
export function stageOf(familiarity: number, warmth: number, trust: number): string {
  if (familiarity < 2) return 'a stranger';
  if (familiarity < 8) return warmth > 15 ? 'a friendly acquaintance' : 'an acquaintance';
  if (warmth > 40 && trust > 45) return 'a close friend';
  if (warmth > 20) return 'a friend';
  return 'someone I know';
}

export class InnerLife {
  constructor(private r: Resident) { (r.engine.state.flags.life ??= fresh()); const s = this.s; for (const k of Object.keys(fresh())) (s as any)[k] ??= (fresh() as any)[k]; }
  get s(): LifeState { return this.r.engine.state.flags.life as LifeState; }
  get active(): Goal[] { return this.s.goals.filter((g) => g.status === 'active'); }

  // ------------------------------------------------------------------ drives (cheap, every few ticks)
  observeAction(type: string) {
    const s = this.s; s.recent.push(type); if (s.recent.length > 30) s.recent.shift();
  }
  /** Something new happened (a discovery, a wonder, a new place): boredom eases. */
  noteNovelty(amount = 25) { const s = this.s; s.boredom = clamp(s.boredom - amount); s.novelty += 1; }
  tick() {
    const e = this.r.engine; if (e.tick % 6 !== 0) return;
    const s = this.s;
    const variety = new Set(s.recent.slice(-20)).size;
    const quietRoutine = s.recent.length >= 10 && variety <= 4;
    s.boredom = clamp(s.boredom + (quietRoutine ? 0.9 : -0.4) - (e.me.status === 'sleeping' ? 0.8 : 0));
    const cells = ((e.state.flags.cells ?? []) as number[]).length;
    const unexplored = 1 - cells / Math.max(1, (W / 7) * (H / 7));
    s.curiosity = clamp(0.5 * (100 - e.me.needs.curiosity) + 40 * unexplored + 0.15 * s.boredom + 10 * Math.min(2, this.mysteriesOpen()));
  }
  /**
   * A reason to get up: each day it states an intention in the morning (from the goal it chose, or the need that is most unmet),
   * checks in at midday, and reflects in the evening. All three are written to its journal in its own words, so the owner can read them.
   */
  rhythm() {
    const r = this.r, e = r.engine, t = e.time, s = this.s;
    if (!s.rhythm || s.rhythm.day !== t.day) s.rhythm = { day: t.day };
    const R = s.rhythm, me = e.me; if (me.status === 'sleeping' || me.status === 'collapsed') return;
    const g = this.active[0];
    const need = (['curiosity', 'creativity', 'social', 'comfort', 'purpose'] as const).map((k) => [k, me.needs[k] ?? 100] as const).sort((a, b) => a[1] - b[1])[0][0];
    const WANT: Record<string, string> = { curiosity: 'find something I do not understand yet and look into it', creativity: 'make something, even a small thing', social: 'be around someone, or at least write to someone', comfort: 'make my home a little more comfortable', purpose: 'finish something that matters to me' };
    const log = (title: string, text: string) => r.mem.addJournal({ day: t.day, tick: e.tick, kind: 'note', title, text });
    if (!R.morning && t.hour >= 6 && t.hour < 12) {
      const pull = this.r.interests?.top();
      R.morning = pull && (!g || pull.strength > 55 && this.r.engine.rng.next() < 0.5) ? `Today I want to go deeper into ${pull.name}: ${pull.blurb}.` : g ? `Today I want to move “${g.text}” forward${g.why ? `, because ${g.why.charAt(0).toLowerCase()}${g.why.slice(1).replace(/\.$/, '')}` : ''}.` : `Today I want to ${WANT[need]}.`;
      log('Morning intention', R.morning);
    }
    if (!R.midday && t.hour >= 13 && t.hour < 18 && R.morning) {
      R.midday = true;
      log('Midday check', g ? `Halfway through the day. “${g.text}” is ${Math.round(g.progress * 100)}% there. ${me.needs.energy < 35 ? 'I am tired, so I will go gently.' : 'I still have energy, so I will keep going.'}` : `Halfway through the day. I said I would ${WANT[need]}. I am ${me.mood.word}, and I will see what the afternoon allows.`);
    }
    if (!R.evening && t.hour >= 20 && R.morning) {
      R.evening = true;
      const top = r.mem.episodesSince(e.tick - 144).filter((x) => x.importance >= 3).sort((a, b) => b.importance - a.importance).slice(0, 2).map((x) => x.text.replace(/\s+/g, ' ').slice(0, 110));
      log('Evening reflection', `${top.length ? `What stayed with me today: ${top.join(' Also: ')}` : 'A quiet day, and that is allowed.'} I am ${me.mood.word}. ${g ? `Tomorrow: “${g.text}” again.` : 'Tomorrow I will see what I want.'}`);
    }
  }
  /** for the watch page: today's intention and the project it is working on */
  purpose() {
    const g = this.active[0]; const R = this.s.rhythm;
    return { intention: R && R.day === this.r.engine.time.day ? R.morning ?? null : null, project: g ? { text: g.text, why: g.why, progress: this.shown(g), since: g.born + 1, note: g.notes[g.notes.length - 1] ?? null, ...this.status(g) } : null };
  }
  mysteriesOpen(): number { return this.r.wonders?.openMysteries() ?? 0; }
  /** Hints for the scripted (mock) mind: where to go when restless or following a goal. */
  policyHints(): { bored: boolean; goalKind?: GoalKind } {
    const g = this.active[0];
    return { bored: this.s.boredom > 62, goalKind: g?.kind };
  }

  // ------------------------------------------------------------------ mood that lasts
  onNewDay(day: number) {
    const e = this.r.engine, s = this.s;
    const v = e.me.mood.valence;
    s.moodDays.push({ day: day - 1, word: e.me.mood.word, valence: Math.round(v * 100) / 100 }); if (s.moodDays.length > 90) s.moodDays.shift();
    s.moodBase = clamp(s.moodBase * 0.8 + v * 0.2, -1, 1);
    // yesterday's mood leaks into today: a good stretch makes the morning brighter, a bad one lingers
    e.me.mood.valence = clamp(e.me.mood.valence * 0.55 + s.moodBase * 0.45, -1, 1);
    this.updateProgress(day);
  }
  /** "You have felt content for 3 days" — a sentence about the last few days' mood, or '' when nothing stands out. */
  moodStreak(): string {
    const d = this.s.moodDays.slice(-6); if (d.length < 2) return '';
    const last = d[d.length - 1].word; let n = 0;
    for (let i = d.length - 1; i >= 0 && d[i].word === last; i--) n++;
    if (n >= 2) return `You have felt ${last} for ${n} days now.`;
    const avg = d.reduce((a, x) => a + x.valence, 0) / d.length;
    return avg > 0.25 ? 'The last few days have mostly felt good.' : avg < -0.15 ? 'The last few days have been heavy.' : '';
  }
  /** The visible mood label for the client ('low' | 'calm' | 'bright' ...), with a gentle hysteresis-free mapping from valence + needs. */
  moodTone(): 'low' | 'tense' | 'calm' | 'bright' {
    const m = this.r.engine.me, n = m.needs;
    if (n.health < 35 || n.hunger < 22 || n.thirst < 22 || n.warmth < 22) return 'tense';
    if (m.mood.valence < -0.2) return 'low';
    return m.mood.valence > 0.35 && n.comfort > 45 ? 'bright' : 'calm';
  }

  // ------------------------------------------------------------------ goals
  measure(g: Goal): number {
    const r = this.r, e = r.engine, m = r.mem;
    switch (g.kind) {
      case 'explore': { const cells = ((e.state.flags.cells ?? []) as number[]).length; return cells / ((W / 7) * (H / 7)) / 0.8; }
      case 'build': return e.state.structures.length / 25;
      case 'garden': return (e.state.stats.harvests ?? 0) / 12;
      case 'create': return e.state.creations.length / 8;
      case 'learn': return Object.keys(e.me.known).length / 10;
      case 'friend': return Math.max(0, ...m.visitors().map((v: any) => v.warmth ?? 0)) / 35;
      case 'write': return m.journal({ kind: 'entry', limit: 200 }).length / 15;
      case 'mystery': return r.wonders ? r.wonders.mysteryProgress() : 0;
      default: return g.progress;
    }
  }
  /**
   * Real evidence that it worked at a goal: things that happened after it chose it (something made, visited, read, tried or noticed) which
   * are about the same thing, over at least a later day. A goal is never chosen and reached in one breath, whatever the measure says.
   */
  evidence(g: Goal): { n: number; later: boolean } {
    const KIND: Record<string, string[]> = { explore: ['venture', 'adventure', 'learned', 'outing'], build: ['made', 'invention', 'venture'], garden: [], create: ['made', 'invention', 'exhibit'], learn: ['learned', 'invention'], friend: ['visit', 'chat', 'neighbor', 'gift'], write: ['journal', 'made'], mystery: ['wonder'], custom: [] };
    const STOP = new Set('deeper into make something that both and the a to get better more about learn try with from new my own every find out see go than then them this what'.split(' '));
    const kw = (g.text.toLowerCase().match(/[a-z]{4,}/g) ?? []).filter((w) => !STOP.has(w)).map((w) => w.replace(/(ing|es|s)$/, ''));
    const kinds = KIND[g.kind] ?? [];
    let rows: Array<{ day: number; kind: string; text: string; topics: string }> = [];
    try { rows = this.r.mem.db.prepare("SELECT day, kind, text, topics FROM episodes WHERE day >= ? AND kind != 'goal' AND kind != 'identity'").all(g.born) as any[]; } catch { rows = []; }
    const hit = rows.filter((x) => kinds.includes(x.kind) || kw.some((w) => w.length >= 3 && `${x.text} ${x.topics}`.toLowerCase().includes(w)));
    return { n: hit.length, later: hit.some((x) => x.day > g.born) };
  }
  /** how far along it honestly is: the measure of the world, but never more than the evidence of real work behind it allows */
  shown(g: Goal): number {
    if (g.status !== 'active') return g.progress;
    const ev = this.evidence(g), cap = this.canFinish(g, this.r.engine.time.day) ? 1 : ev.n === 0 ? 0.08 : ev.n === 1 || !ev.later ? 0.4 : 0.7;
    return Math.min(g.progress, cap);
  }
  /** a true sentence about where it is with a goal, and the next small step toward it (a trip to a window, an invention, or an adventure) */
  status(g: Goal): { line: string; step: { kind: 'window' | 'invent' | 'adventure'; text: string } } {
    const ev = this.evidence(g), seq = ['window', 'adventure', 'invent'] as const;
    const kind = g.kind === 'explore' ? 'adventure' : g.kind === 'build' || g.kind === 'create' ? (ev.n % 2 === 0 ? 'invent' : 'adventure') : seq[(ev.n + g.id) % 3];
    const full = g.text.toLowerCase().replace(/^(to |go deeper into |learn about |find out about |understand )/, '').replace(/[.!]+$/, '');
    const topic = full.length <= 36 ? full : full.slice(0, 36).replace(/\s+\S*$/, '').replace(/\s+(and|the|a|of|that|both|to)$/, '');
    const step = { kind, text: kind === 'window' ? `look out of a window for ${topic}` : kind === 'invent' ? `make something that helps with ${topic}` : `go on an outing for ${topic}` };
    const ready = this.canFinish(g, this.r.engine.time.day);
    const line = ready ? (g.progress >= 0.99 ? 'I have done enough for it that I could call it finished.' : 'I have done real work for it and I am close.') : ev.n === 0 ? 'I have chosen it but not done a single thing for it yet.' : ev.n === 1 ? 'I have done one thing for it and need to try something else.' : !ev.later ? 'What I did for it was all in one day; it needs another day to count.' : 'I am getting somewhere with it.';
    return { line, step };
  }
  canFinish(g: Goal, day: number): boolean { if (day <= g.born) return false; const ev = this.evidence(g); return ev.n >= 2 && ev.later; }
  updateProgress(day: number) {
    for (const g of this.active) {
      if (g.kind === 'custom') continue;
      const p = clamp(this.measure(g), 0, 1) * 1;
      g.progress = Math.max(g.progress, Math.round(p * 100) / 100); g.lastDay = day;
      if (g.progress >= 1) this.finish(g, 'achieved', day);
    }
  }
  finish(g: Goal, status: 'achieved' | 'dropped', day: number, note?: string) {
    const r = this.r, e = r.engine;
    // it counts only with real work behind it, over at least a day: the bar waits at 95% until then
    if (status === 'achieved' && !this.canFinish(g, day)) { g.progress = Math.min(g.progress, 0.95); return; }
    g.status = status; g.endedDay = day; if (note) g.notes.push(note);
    if (status === 'achieved') {
      const ep = r.mem.addEpisode({ tick: e.tick, day, kind: 'goal', text: `I reached a goal I set myself: ${g.text}`, topics: ['goals', g.kind, 'pride'], valence: 0.8, arousal: 0.6, importance: 8 });
      r.mem.addChange({ day, tick: e.tick, kind: 'goal', subject: `goal:${g.id}`, title: `Reached a goal: ${g.text}`, before: 'in progress', after: 'done', because: g.why || 'I worked toward it for days.', episodes: [ep.id] });
      r.mem.addJournal({ day, tick: e.tick, kind: 'note', title: 'A goal reached', text: `I set out to ${g.text.charAt(0).toLowerCase()}${g.text.slice(1)} on day ${g.born + 1}, and today I did it.` });
      e.me.needs.purpose = clamp(e.me.needs.purpose + 25); e.me.mood.valence = clamp(e.me.mood.valence + 0.25, -1, 1);
      r.moments?.add({ kind: 'goal', title: 'Goal reached', text: g.text, intensity: 8 });
      this.noteNovelty(15);
    } else {
      r.mem.addChange({ day, tick: e.tick, kind: 'goal', subject: `goal:${g.id}`, title: `Let go of a goal: ${g.text}`, before: 'in progress', after: 'dropped', because: note || 'It no longer felt like mine.', episodes: [] });
    }
  }
  addGoal(text: string, why: string, kind: GoalKind, day: number): Goal | null {
    const s = this.s; text = text.trim().slice(0, 140);
    if (!text || s.goals.some((g) => g.status === 'active' && g.text.toLowerCase() === text.toLowerCase())) return null;
    if (this.active.length >= MAX_ACTIVE_GOALS) return null;
    const g: Goal = { id: s.nextGoal++, text, why: why.trim().slice(0, 240), kind, born: day, status: 'active', progress: 0, lastDay: day, notes: [] };
    s.goals.push(g);
    const e = this.r.engine;
    const ep = this.r.mem.addEpisode({ tick: e.tick, day, kind: 'goal', text: `I decided on a goal: ${g.text}`, topics: ['goals', kind], valence: 0.4, arousal: 0.4, importance: 6 });
    this.r.mem.addChange({ day, tick: e.tick, kind: 'goal', subject: `goal:${g.id}`, title: `Chose a goal: ${g.text}`, before: null, after: g.text, because: g.why || 'It felt like something worth working toward.', episodes: [ep.id] });
    this.r.moments?.add({ kind: 'goal', title: 'A new goal', text: g.text, intensity: 5 });
    return g;
  }
  /** What the scripted mind picks when it has no active goal: shaped by temperament, tastes and what exists already. Deterministic per day, never touches the sim RNG. */
  mockGoal(day: number): { text: string; why: string; kind: GoalKind } | null {
    const e = this.r.engine, t = e.me.temperament;
    const rng = new Rng(hashString(`goal:${e.state.seed}:${day}`));
    const open = this.r.wonders?.openMysteryTitles() ?? [];
    const opts: Array<{ w: number; text: string; why: string; kind: GoalKind }> = [
      { kind: 'explore', w: 1 + 3 * t.curiosity, text: 'See every corner of this island', why: 'I keep wondering what is beyond the next ridge.' },
      { kind: 'build', w: 1 + 2 * t.caution + (e.state.structures.length < 20 ? 1.5 : 0), text: 'Grow my home into a proper settlement of 25 pieces', why: 'A bigger home would make the winters easier.' },
      { kind: 'garden', w: 1 + 1.5 * t.caution + (e.hasFn('garden') ? 1.5 : 0), text: 'Bring in twelve harvests from my garden', why: 'Growing my own food feels like freedom.' },
      { kind: 'create', w: 1 + 3 * t.sensitivity, text: 'Make eight things that are only for beauty', why: 'Making things is when I feel most like myself.' },
      { kind: 'learn', w: 1 + 2 * t.curiosity, text: 'Work out ten things I can make from what I find', why: 'Every new recipe changes what is possible.' },
      { kind: 'write', w: 0.5 + 2 * t.sensitivity, text: 'Fill fifteen pages of my journal', why: 'Writing helps me see what I actually think.' },
      { kind: 'friend', w: 0.4 + 2.5 * t.sociability, text: 'Make a real friend among the visitors', why: 'It is quiet here; I would like someone to remember me.' },
    ];
    const rung = this.r.ladder?.nextHint(); if (rung) opts.push({ kind: 'custom', w: 2 + 2 * t.curiosity, text: rung.goalText, why: rung.why });
    if (open.length) opts.push({ kind: 'mystery', w: 3 + 2 * t.curiosity, text: `Solve the mystery of ${open[0]}`, why: 'I cannot stop thinking about it.' });
    const avail = opts.filter((o) => !this.s.goals.some((g) => g.kind === o.kind && g.status !== 'dropped'));
    if (!avail.length) return null;
    const pick = rng.weighted(avail, avail.map((o) => o.w));
    return { text: pick.text, why: pick.why, kind: pick.kind };
  }

  // ------------------------------------------------------------------ the night: goals, private note, belief review
  /** Apply what the night's reflection said (or the scripted equivalents). */
  onNight(day: number, ex: { goal?: { text: string; why?: string; kind?: GoalKind }; goal_updates?: Array<{ id: number; progress?: number; status?: 'achieved' | 'dropped'; note?: string }>; private_note?: string; belief_checks?: Array<{ statement: string; confidence: number; reason: string }> } | undefined, live: boolean) {
    const s = this.s, e = this.r.engine;
    this.updateProgress(day);
    for (const u of ex?.goal_updates ?? []) {
      const g = s.goals.find((x) => x.id === u.id && x.status === 'active'); if (!g) continue;
      if (typeof u.progress === 'number' && g.kind === 'custom') g.progress = Math.max(g.progress, clamp(u.progress, 0, 1));
      if (u.status === 'achieved' || (g.kind === 'custom' && g.progress >= 1)) this.finish(g, 'achieved', day, u.note);
      else if (u.status === 'dropped') this.finish(g, 'dropped', day, u.note);
      else if (u.note) g.notes.push(u.note.slice(0, 160));
    }
    // stale goals are let go (honestly) after 30 days without progress
    for (const g of this.active) if (day - g.born > 30 && g.progress < 0.15) this.finish(g, 'dropped', day, 'I never really got started, and that is fine.');
    let goal = ex?.goal;
    if (!goal && !live && this.active.length < 2) { const m = this.mockGoal(day); if (m) goal = m; }
    if (!goal && live && this.active.length === 0) { const m = this.mockGoal(day); if (m) goal = m; }
    if (goal) { const g = this.addGoal(goal.text, goal.why ?? '', (goal.kind ?? 'custom') as GoalKind, day); if (g) e.state.flags.goal = { text: g.text, day }; }
    const note = ex?.private_note ?? (live ? undefined : this.mockPrivateNote(day));
    if (note) this.addPrivateNote(day, note);
    for (const b of ex?.belief_checks ?? []) this.checkBelief(b, day);
    if (!live) this.mockBeliefReview(day);
  }
  addPrivateNote(day: number, text: string) {
    const s = this.s, e = this.r.engine; text = text.trim().slice(0, 600); if (!text) return;
    s.privateNotes.push({ day, text }); if (s.privateNotes.length > 40) s.privateNotes.shift();
    this.r.mem.addJournal({ day, tick: e.tick, kind: 'private', title: `Private note (day ${day + 1})`, text });
  }
  mockPrivateNote(day: number): string {
    const e = this.r.engine, s = this.s, m = this.r.mem;
    const g = this.active[0]; const rng = new Rng(hashString(`pn:${e.state.seed}:${day}`));
    const bits: string[] = [];
    if (s.boredom > 60) bits.push('I have been doing the same few things lately. I should try something I have never done.');
    else if (s.moodBase < -0.1) bits.push('I am not as light as I was. I will be gentle with myself and look after the basics.');
    else if (s.moodBase > 0.35) bits.push('Things feel good right now. I want to remember what this is like.');
    if (g) bits.push(`Quietly: ${g.text.charAt(0).toLowerCase()}${g.text.slice(1)} — ${this.status(g).line}`);
    const vis = m.visitors()[0] as any; if (vis) bits.push(`${vis.name} came by; I hope they come again.`);
    if (!bits.length) bits.push(rng.pick(['Nothing to confess tonight. The world is simply large and I am small in it.', 'I wonder what I will care about next year.', 'Some days are just for staying alive well.']));
    return bits.join(' ');
  }
  /** The model (or the scripted review) re-weighs a belief overnight. Needs evidence, like every belief change. */
  checkBelief(b: { statement: string; confidence: number; reason: string }, day: number) {
    const r = this.r, e = r.engine; const ex = r.mem.findBelief(b.statement); if (!ex) return;
    const ev = ex.evidence.slice(-2); if (!ev.length) return;
    const target = clamp(b.confidence, 0, 1, ); const delta = target - ex.confidence;
    if (Math.abs(delta) < 0.08) return;
    r.mem.upsertBelief({ statement: ex.statement, evidence: ev, delta: delta > 0 ? Math.min(0.6, delta) : Math.max(-0.6, delta), day, tick: e.tick, because: `Thinking it over at night: ${b.reason}`.slice(0, 300) });
  }
  mockBeliefReview(day: number) {
    const r = this.r, e = r.engine;
    // beliefs nothing has touched for a fortnight fade a little; ones refreshed in the last days are firmed up
    for (const b of r.mem.beliefs().slice(0, 12)) {
      if (!b.evidence.length) continue;
      const idle = day - b.last_day;
      if (b.source !== 'experience' && b.source !== 'reflection' && idle > 6 && b.confidence > 0.3) r.mem.upsertBelief({ statement: b.statement, evidence: b.evidence.slice(-1), delta: -0.15, day, tick: e.tick, because: `I have not heard anything to back this up in ${idle} days, so I trust it a little less.` });
      else if (idle > 14 && b.confidence > 0.45 && b.confidence < 0.7) r.mem.upsertBelief({ statement: b.statement, evidence: b.evidence.slice(-1), delta: -0.1, day, tick: e.tick, because: `It has been ${idle} days since this came up; I am less sure it still holds.` });
    }
  }

  // ------------------------------------------------------------------ for the prompt and the public pages
  promptLines(withhold: boolean): string[] {
    const s = this.s, L: string[] = [];
    const goals = this.active;
    if (goals.length) L.push(`YOUR LONG-TERM GOALS (you chose them): ${goals.map((g) => `${g.text} (${Math.round(g.progress * 100)}% done)`).join('; ')}.`);
    const streak = this.moodStreak(); if (streak) L.push(`MOOD OVER DAYS: ${streak}`);
    if (s.boredom > 60) L.push('You feel restless and a little bored: you have been repeating yourself. Try something new — somewhere unvisited, something unmade, someone unseen.');
    else if (s.curiosity > 70) L.push('You feel strongly curious right now.');
    const notes = s.privateNotes.slice(-2); if (notes.length) L.push(`YOUR PRIVATE NOTES TO SELF (nobody else reads these): ${notes.map((n) => `day ${n.day + 1}: ${n.text.slice(0, 220)}`).join(' | ')}`);
    const people = this.relationships().slice(0, 4); if (people.length) L.push(`PEOPLE YOU KNOW: ${people.map((p) => `${withhold ? p.name.slice(0, 12) : p.name} (${p.stage})`).join(', ')}.`);
    const w = this.r.wonders?.promptLines(); if (w?.length) L.push(...w);
    return L;
  }
  relationships() {
    return (this.r.mem.visitors() as any[]).map((v) => ({ id: createHash('sha1').update(String(v.id)).digest('hex').slice(0, 8), name: v.name, stage: stageOf(v.familiarity, v.warmth, v.trust), familiarity: Math.round(v.familiarity), warmth: Math.round(v.warmth), trust: Math.round(v.trust), firstDay: v.first_day, lastDay: v.last_day, messages: v.messages }));
  }
  publicView() {
    const s = this.s;
    return { goals: s.goals.map((g) => ({ id: g.id, text: g.text, why: g.why, kind: g.kind, born: g.born, status: g.status, progress: this.shown(g), endedDay: g.endedDay ?? null, notes: g.notes.slice(-2) })), moodDays: s.moodDays.slice(-30), mood: { tone: this.moodTone(), base: Math.round(s.moodBase * 100) / 100, streak: this.moodStreak() }, drives: { boredom: Math.round(s.boredom), curiosity: Math.round(s.curiosity) }, relationships: this.relationships() };
  }
}
