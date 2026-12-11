import type { Resident } from './resident.js';
import { Rng, hashString } from '../util/rng.js';
import { W, H, START } from './state.js';

/**
 * Button-only audience interaction: gentle nudges and polls. Everything a watcher can send is a choice from a fixed list the SERVER wrote,
 * so no free text ever reaches the model (safe on a free-tier key, and nobody can inject anything).
 */
export const NUDGES = { cheer: 'cheered it on', explore: 'suggested exploring somewhere new', rest: 'suggested taking a break', create: 'suggested making something', eat: 'reminded it to eat well', look_up: 'suggested looking something up' } as const;
export type NudgeKind = keyof typeof NUDGES;
export interface PollOption { id: string; label: string; votes: number }
export interface Poll { id: number; kind: 'explore_dir' | 'make_what' | 'evening' | 'try_next'; question: string; options: PollOption[]; openedAt: number; closesAt: number; voters: string[]; dayOpened: number }
export interface Decided { pollId: number; question: string; winner: string; optionId: string; kind: Poll['kind']; tick: number; day: number; votes: number }
interface IState { poll: Poll | null; decided: Decided | null; nextPollDay: number; nextId: number; recentNudges: Array<{ k: NudgeKind; at: number }>; kudos: number; pollsRun: number }
const fresh = (): IState => ({ poll: null, decided: null, nextPollDay: 1, nextId: 1, recentNudges: [], kudos: 0, pollsRun: 0 });
const POLL_MS = 20 * 60_000;

export class Interact {
  private lastNudge = new Map<string, number>();
  constructor(private r: Resident, private now: () => number = () => Date.now()) { r.engine.state.flags.interact ??= fresh(); for (const [k, v] of Object.entries(fresh())) (this.s as any)[k] ??= v; }
  get s(): IState { return this.r.engine.state.flags.interact as IState; }

  nudge(kind: string, key: string): { ok: boolean; msg: string } {
    if (!(kind in NUDGES)) return { ok: false, msg: 'unknown button' };
    const t = this.now();
    if (t - (this.lastNudge.get(key) ?? 0) < 60_000) return { ok: false, msg: 'Give it a minute before the next nudge.' };
    const s = this.s; s.recentNudges = s.recentNudges.filter((n) => t - n.at < 10 * 60_000);
    if (s.recentNudges.length >= 15) return { ok: false, msg: 'It has had plenty of encouragement just now. Thank you!' };
    this.lastNudge.set(key, t); if (this.lastNudge.size > 500) this.lastNudge.clear();
    s.recentNudges.push({ k: kind as NudgeKind, at: t }); s.kudos++;
    const e = this.r.engine, n = e.me.needs, k = kind as NudgeKind;
    if (k === 'cheer') { n.social = Math.min(100, n.social + 4); e.me.mood.valence = Math.min(1, e.me.mood.valence + 0.04); }
    if (k === 'explore') { this.r.inner.s.boredom = Math.min(100, this.r.inner.s.boredom + 8); n.curiosity = Math.max(0, n.curiosity - 6); }
    if (k === 'create') n.creativity = Math.max(0, n.creativity - 6);
    this.r.emit('nudge', { kind });
    return { ok: true, msg: 'Sent. It may or may not take the hint; it makes its own choices.' };
  }

  // ------------------------------------------------------------------ polls
  private open(kind: Poll['kind'], question: string, labels: Array<[string, string]>) {
    const s = this.s, t = this.now();
    s.poll = { id: s.nextId++, kind, question, options: labels.map(([id, label]) => ({ id, label, votes: 0 })), openedAt: t, closesAt: t + POLL_MS, voters: [], dayOpened: this.r.engine.time.day };
    s.pollsRun++; this.r.emit('poll', { id: s.poll.id, question });
  }
  tick() {
    const e = this.r.engine, s = this.s, t = this.now();
    if (s.poll && t >= s.poll.closesAt) this.close();
    if (!s.poll && e.time.day >= s.nextPollDay && e.me.name && e.tick % 12 === 0 && !this.r.llm.resting) {
      const rng = new Rng(hashString(`poll:${e.state.seed}:${s.pollsRun}`));
      const opts = this.r.audience?.tryOptions() ?? [];
      const kind = rng.pick(opts.length >= 2 ? (['explore_dir', 'make_what', 'evening', 'try_next', 'try_next'] as const) : (['explore_dir', 'make_what', 'evening'] as const));
      if (kind === 'explore_dir') this.open(kind, 'Which way should I explore next?', [['n', 'North'], ['e', 'East'], ['s', 'South'], ['w', 'West']]);
      else if (kind === 'make_what') this.open(kind, 'What should I make next?', [['poem', 'A poem'], ['drawing', 'A drawing'], ['song', 'A song'], ['carving', 'A carving']]);
      else if (kind === 'try_next') this.open(kind, 'What should I try next?', opts);
      else this.open(kind, 'How should I spend this evening?', [['stars', 'Watch the stars'], ['fire', 'Sit by the fire'], ['write', 'Write in my journal'], ['sleep', 'Go to bed early']]);
      s.nextPollDay = e.time.day + 2;
    }
  }
  vote(optionId: string, key: string): { ok: boolean; msg: string } {
    const p = this.s.poll; if (!p) return { ok: false, msg: 'No poll is open right now.' };
    if (this.now() >= p.closesAt) { this.close(); return { ok: false, msg: 'That poll just closed.' }; }
    const o = p.options.find((x) => x.id === optionId); if (!o) return { ok: false, msg: 'unknown option' };
    if (p.voters.includes(key)) return { ok: false, msg: 'You already voted in this one.' };
    p.voters.push(key); o.votes++;
    if (p.voters.length >= 6) this.close();
    return { ok: true, msg: 'Vote counted.' };
  }
  close() {
    const s = this.s, p = s.poll; if (!p) return; s.poll = null;
    const total = p.options.reduce((a, o) => a + o.votes, 0); if (!total) return;
    const win = [...p.options].sort((a, b) => b.votes - a.votes)[0];
    const e = this.r.engine;
    s.decided = { pollId: p.id, question: p.question, winner: win.label, optionId: win.id, kind: p.kind, tick: e.tick, day: e.time.day, votes: total };
    const ep = this.r.mem.addEpisode({ tick: e.tick, day: e.time.day, kind: 'poll', text: `The people watching voted on "${p.question}" and chose "${win.label}" (${win.votes} of ${total}).`, topics: ['watchers', 'poll'], valence: 0.35, arousal: 0.4, importance: 4 });
    void ep;
    if (win.id.startsWith('rung:')) this.r.ladder.s.focus = win.id.slice(5);
    this.r.moments.add({ kind: 'poll', title: 'The watchers voted', text: `${p.question} → ${win.label}`, intensity: 4 });
  }
  /** A destination for the scripted mind when the watchers voted for a direction (valid for one game day). */
  lead(): { x: number; y: number; why: string } | null {
    const d = this.s.decided; const e = this.r.engine;
    if (!d || d.kind !== 'explore_dir' || e.time.day > d.day + 1) return null;
    const off: Record<string, [number, number]> = { n: [0, -20], e: [20, 0], s: [0, 20], w: [-20, 0] }; const o = off[d.optionId]; if (!o) return null;
    const x = Math.max(3, Math.min(W - 4, Math.round(START.x + o[0]))), y = Math.max(3, Math.min(H - 4, Math.round(START.y + o[1])));
    const spot = e.world.walkable(x, y) ? { x, y } : e.world.freeSpotNear(x, y, 6); return spot ? { ...spot, why: `The people watching voted for me to explore ${d.winner.toLowerCase()}. I will give it a go.` } : null;
  }
  makeChoice(): string | null { const d = this.s.decided; return d && d.kind === 'make_what' && this.r.engine.time.day <= d.day + 1 ? d.optionId : null; }
  promptLines(): string[] {
    const s = this.s, t = this.now(), L: string[] = [];
    const recent = s.recentNudges.filter((n) => t - n.at < 10 * 60_000);
    if (recent.length) { const by = new Map<NudgeKind, number>(); for (const n of recent) by.set(n.k, (by.get(n.k) ?? 0) + 1); L.push(`PEOPLE WATCHING PRESSED BUTTONS (only gentle suggestions, you are free to ignore them): ${[...by.entries()].map(([k, n]) => `${NUDGES[k]} x${n}`).join('; ')}.`); }
    const d = s.decided; if (d && this.r.engine.time.day <= d.day + 1) L.push(`THE WATCHERS VOTED ("${d.question}"): ${d.winner} (${d.votes} votes). A suggestion, not an order.`);
    return L;
  }
  view() { const p = this.s.poll; return { poll: p ? { id: p.id, question: p.question, options: p.options.map((o) => ({ id: o.id, label: o.label, votes: o.votes })), closesInSec: Math.max(0, Math.round((p.closesAt - this.now()) / 1000)), total: p.voters.length } : null, decided: this.s.decided, kudos: this.s.kudos, nudges: Object.entries(NUDGES).map(([id, label]) => ({ id, label })) }; }
}
