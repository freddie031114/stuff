import { z } from 'zod';
import type { Resident } from './resident.js';
import { Rng, hashString } from '../util/rng.js';
import { screenText } from './safety.js';
import { runScript, loadSandbox, type Effect } from './sandbox.js';
import { cutWords } from './text.js';
import { problems, chooseIdea, combinedName, REASONS } from './tinker.js';
import { CAST } from './neighbors.js';
import { InvUse } from './invuse.js';
import dns from 'node:dns/promises';
import { blockedIp, ALWAYS_DENY, selfAddresses } from './workstation/policy.js';

/**
 * Things it makes up. Two layers, both only about its own small world:
 *  1. DATA: a new item, creature, machine or recipe, described by a few validated properties (warmth, light, food, sound, sturdiness 0-5).
 *     What it really does is found out by trying it (an experiment reveals the true numbers, which can differ by one from the hope).
 *  2. VERBS: a short script (QuickJS in WebAssembly, no files, no network, 50 ms, 4 MB) that can only ask the world for small things.
 *     Life of a script: proposed -> dry run in a throwaway copy -> trial (tiny effects, limited uses) -> kept, or tweaked/discarded.
 *     Two failures (error, timeout, nonsense) disable it. The owner can disable any invention or roll the whole list back one step.
 * Walls that never move: nothing here reaches the real world, the network, the machine, money, accounts or secrets. Scripts get none of that.
 */
export const KINDS = ['item', 'creature', 'machine', 'recipe', 'verb'] as const;
export const PropsSchema = z.object({ warmth: z.number().int().min(0).max(5).optional(), light: z.number().int().min(0).max(5).optional(), food: z.number().int().min(0).max(5).optional(), sound: z.number().int().min(0).max(5).optional(), sturdy: z.number().int().min(0).max(5).optional() }).strict();
export const InventSchema = z.object({
  kind: z.enum(KINDS), name: z.string().trim().min(2).max(40), text: z.string().trim().max(200).optional(),
  props: PropsSchema.optional(), needs: z.record(z.string().max(20), z.number().int().min(1).max(4)).optional(), script: z.string().max(2000).optional(),
});
export type InventInput = z.infer<typeof InventSchema>;

type Status = 'trial' | 'kept' | 'disabled' | 'discarded';
export interface Invention {
  id: number; kind: (typeof KINDS)[number]; name: string; text: string; day: number; status: Status; props: Record<string, number>; found: Record<string, number> | null;
  needs: Record<string, number>; because?: string; /** why it was kept or let go after its trial */ verdict?: string; senses?: { day: number; n: number; total: number }; script?: string; web?: Record<string, string>; uses: number; clean: number; strikes: number; lastError?: string; log: string[];
}
export interface Wish { id: number; text: string; day: number; from: 'it' | 'a watcher'; status: 'open' | 'seen' | 'done' | 'declined'; /** 'have': "I wish I had <text>" (a thing it ran into a wall without); default: "I wish the world could <text>" */ kind?: 'have' | 'could' }
export interface LifeUse { day: number; name: string; text: string; thought: string }
interface IState { senseDay?: number; senseAll?: number; lastInventDay?: number; reminders?: { text: string; due: number }[]; marksToday?: number; asksToday?: number; combosToday?: number; lastUse?: LifeUse; life?: { day: number; used: string[]; trialDay: number }; importedToday?: number; fetchesToday?: number; list: Invention[]; snaps: string[]; wishes: Wish[]; nextId: number; day: number; today: number; runsToday: number; wishId: number }

const GIVE_OK = new Set(['stone', 'clay', 'flint', 'sand', 'seeds', 'berries', 'nuts', 'stick', 'reeds', 'herbs']);
const NEEDS = new Set(['comfort', 'curiosity', 'creativity', 'purpose', 'social']);
/** kept and trial things at once: the list stays tidy, the least-used kept one is retired when a new one needs room */
export const ACTIVE_CAP = 12;
const MAX_INVENTIONS = 40, MAX_PER_DAY = 3, RUNS_PER_DAY = 20, TRIAL_USES = 3, TRIAL_DAYS = 7;
/** a script may look at the world this often: per script per day, and all scripts together */
export const SENSE_PER_SCRIPT = 12, SENSE_PER_DAY = 40;
const clamp = (v: number, lo = 0, hi = 100) => Math.max(lo, Math.min(hi, v));
const FORBIDDEN_MATERIALS = new Set(['money', 'aud', 'cash', 'password', 'key']);

export class Inventions {
  ready: Promise<unknown>;
  fx: InvUse;
  constructor(private r: Resident) {
    this.fx = new InvUse(r);
    r.engine.state.flags.inventions ??= { list: [], snaps: [], wishes: [], nextId: 1, day: -1, today: 0, runsToday: 0, wishId: 1 } satisfies IState;
    this.ready = loadSandbox().catch(() => null);
    // reasons recorded when one reason was given to everything are replaced by the one that fits the invention
    for (const i of this.s.list) { const w = REASONS[i.name.toLowerCase()]; if (w && (!i.because || /kept forgetting what I meant|water had been on my mind|wanted someone to ask/.test(i.because)) && i.because !== w) i.because = w; }
  }
  get s(): IState { return this.r.engine.state.flags.inventions as IState; }
  onNewDay(day: number) { this.settleTrials(day); this.r.engine.nightSight = 5; this.s.marksToday = 0; this.s.asksToday = 0; this.s.combosToday = 0; this.s.fetchesToday = 0; this.s.importedToday = 0; this.s.day = day; this.s.today = 0; this.s.runsToday = 0; }
  private snap() { const s = this.s; s.snaps.push(JSON.stringify(s.list)); if (s.snaps.length > 6) s.snaps.shift(); }
  private find(name: string) { const n = name.toLowerCase().trim(); return this.s.list.find((i) => i.status !== 'discarded' && i.name.toLowerCase() === n) ?? this.s.list.find((i) => i.status !== 'discarded' && i.name.toLowerCase().includes(n)); }

  // ------------------------------------------------------------------ wishes: things it would like the world to be able to do
  wish(text: string, from: Wish['from'] = 'it', kind: 'have' | 'could' = 'could'): { ok: boolean; msg: string } {
    const s = this.s, t = text.replace(/\s+/g, ' ').trim().slice(0, 200), sc = screenText(t);
    if (t.length < 8 || sc.severity >= 2) return { ok: false, msg: 'A wish needs a few honest words.' };
    if (s.wishes.filter((w) => w.status === 'open').length >= 20) return { ok: false, msg: 'My wish pile is already tall; I will wait.' };
    if (s.wishes.some((w) => w.text.toLowerCase() === t.toLowerCase())) return { ok: false, msg: 'I have wished that one already.' };
    s.wishes.push({ id: s.wishId++, text: t, day: this.r.engine.time.day, from, status: 'open', kind });
    this.r.mem.addJournal({ day: this.r.engine.time.day, tick: this.r.engine.tick, kind: 'note', title: 'A wish', text: kind === 'have' ? `I wish I had ${t}` : `I wish the world could: ${t}` });
    return { ok: true, msg: 'wished' };
  }

  // ------------------------------------------------------------------ inventing
  /** Propose something new. Data things are kept after validation; verbs go through a dry run first (async, applied when it finishes). */
  invent(raw: unknown, opts: { imported?: boolean; because?: string } = {}): { ok: boolean; msg: string } {
    const r = this.r, e = r.engine, me = e.me, s = this.s, t = e.time;
    const p = InventSchema.safeParse(raw); if (!p.success) return { ok: false, msg: 'That idea did not hold together; I need a kind, a name and a few small properties.' };
    const a = p.data, sc = screenText(`${a.name} ${a.text ?? ''}`);
    if (sc.severity >= 2) return { ok: false, msg: 'I would rather not make that.' };
    const imp = !!opts.imported;
    if (imp ? (s.importedToday ?? 0) >= 10 : s.today >= MAX_PER_DAY) return { ok: false, msg: 'My head is full of new things for today.' };
    this.retireIfFull();
    if (s.list.filter((i) => i.status !== 'discarded').length >= MAX_INVENTIONS) return { ok: false, msg: 'I have too many inventions; I should let one go first.' };
    if (this.find(a.name)) return { ok: false, msg: `I already have something called ${a.name}.` };
    const needs = imp ? {} : a.needs ?? {};
    if (imp && a.kind === 'verb') return { ok: false, msg: 'Ways of doing things cannot come across that path.' };
    for (const [k, v] of Object.entries(needs)) { if (FORBIDDEN_MATERIALS.has(k.toLowerCase()) || (me.inventory[k] ?? 0) < v) return { ok: false, msg: `I do not have the ${k.replace(/_/g, ' ')} for that.` }; }
    if (a.kind !== 'verb' && Object.keys(needs).length > 3) return { ok: false, msg: 'Too many parts; three kinds at most.' };
    if (a.kind === 'verb' && !a.script) return { ok: false, msg: 'A new way of doing things needs a script.' };
    for (const [k, v] of Object.entries(needs)) { me.inventory[k] -= v; if (me.inventory[k] <= 0) delete me.inventory[k]; }
    if (imp) s.importedToday = (s.importedToday ?? 0) + 1; else s.today++;
    this.snap();
    const inv: Invention = { id: s.nextId++, kind: a.kind, name: a.name, text: (a.text ?? '').slice(0, 200), day: t.day, status: a.kind === 'verb' ? 'trial' : 'kept', props: { ...(a.props ?? {}) } as any, found: null, needs, because: opts.because?.slice(0, 160), script: a.script, uses: 0, clean: 0, strikes: 0, log: [] };
    s.list.push(inv); s.lastInventDay = t.day;
    me.needs.creativity = clamp(me.needs.creativity + 14); me.needs.purpose = clamp(me.needs.purpose + 6);
    this.say(`Invented: ${a.name}`, `${opts.because ? `${opts.because[0].toUpperCase()}${opts.because.slice(1)}, so ` : ''}I made up a ${a.kind === 'verb' ? 'new way of doing things' : a.kind}: ${a.name}. ${inv.text}`, 6, 0.8);
    if (a.kind === 'verb') void this.dryRun(inv);
    return { ok: true, msg: `invented ${a.name}` };
  }

  private async dryRun(inv: Invention) {
    const res = await runScript(inv.script!, this.facts(inv, 1));
    if (!res.ok || !res.effects.length) { this.fail(inv, res.ok ? 'it did nothing at all' : res.error ?? 'it broke', true); return; }
    inv.log.push(`dry run ok (${res.effects.length} effects, ${res.ms}ms)`);
    this.say(`Dry run: ${inv.name}`, `I tried “${inv.name}” on a pretend copy of the world first, and it behaved. Now a few careful real tries.`, 3, 0.3);
  }

  /** Use an invention: data things reveal their true properties; verbs run the sandbox with tight caps. */
  use(name: string): { ok: boolean; msg: string } {
    const r = this.r, e = r.engine, me = e.me, s = this.s, t = e.time;
    const inv = this.find(name); if (!inv) return { ok: false, msg: `I do not have anything called ${name}.` };
    if (inv.status === 'disabled') return { ok: false, msg: `${inv.name} has gone quiet; it would not work.` };
    if (inv.kind === 'verb') {
      if (s.runsToday >= RUNS_PER_DAY) return { ok: false, msg: 'I have tried enough clever things for one day.' };
      if (inv.script && /\bsense\(/.test(inv.script) && this.senseLeft(inv) <= 0) return { ok: false, msg: 'The sky has answered enough questions for today.' };
      s.runsToday++; inv.uses++; me.lastTurnTick = e.tick;
      void this.runVerb(inv);
      return { ok: true, msg: `trying ${inv.name}` };
    }
    inv.uses++; me.lastTurnTick = e.tick;
    const rng = new Rng(hashString(`inv:${inv.id}`));
    if (!inv.found) { inv.found = {}; for (const k of ['warmth', 'light', 'food', 'sound', 'sturdy']) { const hope = inv.props[k] ?? 0; inv.found[k] = Math.max(0, Math.min(5, hope + (hope === 0 && rng.next() < 0.85 ? 0 : rng.int(-1, 1)))); } }
    const f = inv.found, bits = Object.entries(f).filter(([, v]) => v > 0).map(([k, v]) => `${k} ${v}/5`);
    me.needs.comfort = clamp(me.needs.comfort + f.warmth * 1.5); me.needs.curiosity = clamp(me.needs.curiosity + f.light * 2 + 3); me.needs.creativity = clamp(me.needs.creativity + f.sound * 2);
    if (f.food > 0) me.needs.hunger = clamp((me.needs.hunger ?? 50) + f.food * 3);
    if (!inv.log.includes('tested')) { inv.log.push('tested'); this.say(`Tested: ${inv.name}`, `I tried my ${inv.name} properly. ${bits.length ? `It turned out to be ${bits.join(', ')}.` : 'It does very little, but it does it with confidence.'}`, 4, 0.5); r.interests.notice(`${inv.name} ${inv.text}`, t.day, 'make'); }
    return { ok: true, msg: `used ${inv.name}` };
  }

  private facts(inv: Invention, salt: number) { const e = this.r.engine; return { senses: this.sensesNow(), tick: e.tick, day: e.time.day, energy: e.me.needs.energy, hour: Math.floor(e.time.hour ?? 0), weather: e.state.weather.kind, inv: { ...e.me.inventory }, seed: hashString(`${inv.id}:${e.tick}:${salt}`), web: inv.web, near: this.nearNames(), kept: this.keptNames() }; }
  /** the fixed list of read-only facts a script may ask for with sense(name); nothing here is a file, a secret, owner data or visitor text */
  sensesNow(): Record<string, string | number> {
    const r = this.r, e = r.engine, t = e.time;
    const dayHours = Array.from({ length: 24 }, (_, h) => (Math.sin(((h - 6) / 24) * Math.PI * 2) + 0.35) / 1.1 > 0.25).filter(Boolean).length;
    const PHASES = ['new moon', 'thin waxing crescent', 'first quarter', 'waxing gibbous', 'full moon', 'waning gibbous', 'last quarter', 'thin waning crescent'];
    const phase = PHASES[Math.floor(((t.day % 14) / 14) * 8) % 8];
    const h = t.hour, part = h < 5 ? 'night' : h < 9 ? 'early morning' : h < 12 ? 'morning' : h < 17 ? 'afternoon' : h < 21 ? 'evening' : 'night';
    let head = ''; try { const it = r.follow.s.items[r.follow.s.items.length - 1]; if (it) head = cutWords(it.title, 90).replace(/[^\w ,.'’‘“”…-]/g, ''); } catch { /* none */ }
    let nb = ''; try { const n = r.neighbors.here()[0]; if (n) nb = CAST.find((x) => x.id === n.id)?.name ?? ''; } catch { /* none */ }
    return { weather: e.state.weather.kind, season: t.season, daylength: `${dayHours} hours of light`, moon: phase, timeofday: part, headline: head, regions: r.verbs.s.regions.length, beacons: r.verbs.s.beacons.length, neighbor: nb };
  }
  /** neighbors who are here and creatures within a few steps: the only ones a script may ask */
  private nearNames(): string[] {
    const r = this.r, me = r.engine.me, out: string[] = [];
    try { for (const n of r.neighbors.here()) { const c = CAST.find((x) => x.id === n.id); if (c) out.push(c.name); } } catch { /* none */ }
    try { for (const c of r.creatures.s.list) if (Math.hypot(c.x - me.x, c.y - me.y) <= 10 && !out.includes(c.kind)) out.push(c.kind); } catch { /* none */ }
    return out.slice(0, 6);
  }
  private keptNames(): string[] { return this.s.list.filter((i) => i.status === 'kept' && i.kind !== 'verb' && i.kind !== 'recipe').map((i) => i.name).slice(0, 10); }

  private async runVerb(inv: Invention) {
    try {
      const res = await runScript(inv.script!, this.facts(inv, inv.uses));
      this.countSenses(inv, res.senses?.length ?? 0);
      if (!res.ok) { this.fail(inv, res.timedOut ? 'it ran too long' : res.error ?? 'it broke', false); return; }
      for (const ef of res.effects) if (ef.t === 'fetch') void this.fetchFor(inv, ef.url);
      const trial = inv.status === 'trial';
      const applied = this.apply(res.effects, trial ? 3 : 8, trial ? 1 : 3);
      inv.clean++;
      // what a sense verb saw comes back as a thought now, and as one line in the story feed at most once a day
      if (applied && (res.senses?.length ?? 0) > 0) { const d = this.r.engine.time.day, thought = applied.split(/(?<=[.!?])\s+/)[0]; this.s.lastUse = { day: d, name: inv.name, text: applied, thought }; if (inv.log[inv.log.length - 1] !== `saw:${d}`) { inv.log.push(`saw:${d}`); try { this.r.moments.add({ kind: 'invention', title: cutWords(inv.name, 60), text: applied.slice(0, 200), intensity: 2 }); } catch { /* a missing highlight never stops a life */ } } }
      if (trial && inv.clean >= TRIAL_USES) this.decide(inv, true, `it behaved ${TRIAL_USES} times in a row`);
      else if (applied) this.say(inv.name, applied, 3, 0.4);
    } catch (err: any) { this.fail(inv, String(err?.message ?? err), false); }
  }

  private senseLeft(inv: Invention): number {
    const d = this.r.engine.time.day, mine = inv.senses?.day === d ? inv.senses.n : 0, all = this.s.senseDay === d ? (this.s.senseAll ?? 0) : 0;
    return Math.min(SENSE_PER_SCRIPT - mine, SENSE_PER_DAY - all);
  }
  private countSenses(inv: Invention, n: number) {
    if (!n) return; const d = this.r.engine.time.day;
    if (inv.senses?.day !== d) inv.senses = { day: d, n: 0, total: inv.senses?.total ?? 0 };
    inv.senses.n += n; inv.senses.total += n;
    if (this.s.senseDay !== d) { this.s.senseDay = d; this.s.senseAll = 0; }
    this.s.senseAll = (this.s.senseAll ?? 0) + n;
  }
  /** the end of a trial: kept with its reason, or let go with why */
  private decide(inv: Invention, keep: boolean, why: string) {
    inv.verdict = `${keep ? 'kept' : 'dropped'}: ${why}`; inv.log.push(inv.verdict);
    if (keep) { inv.status = 'kept'; this.say(`Kept: ${inv.name}`, `I am keeping “${inv.name}”: ${why}.`, 6, 0.7); }
    else { inv.status = 'discarded'; this.say(`Let go: ${inv.name}`, `I am letting “${inv.name}” go: ${why}.`, 3, -0.1); }
  }
  /** each new day, a verb that has been on trial for a week is decided: kept if it behaved at least once, dropped if it never got going */
  private settleTrials(day: number) {
    for (const i of this.s.list) if (i.status === 'trial' && i.kind === 'verb' && day - i.day >= TRIAL_DAYS) {
      if (i.clean >= 1 && i.strikes === 0) this.decide(i, true, `it worked ${i.clean} time${i.clean === 1 ? '' : 's'} in a week and never bit back`);
      else this.decide(i, false, i.clean === 0 ? 'I never found a good moment for it in a week' : 'it kept hiccuping');
    }
  }
  /** The script's connection: the host fetches a public page (https only, never a private address, small, slow-limited) and keeps the text for its next run. */
  private async fetchFor(inv: Invention, url: string) {
    const s = this.s; if ((s.fetchesToday ?? 0) >= 30) return; s.fetchesToday = (s.fetchesToday ?? 0) + 1;
    try {
      const u = new URL(url); if (u.protocol !== 'https:' || u.port) return;
      const ips = await dns.lookup(u.hostname, { all: true }); const deny = [...ALWAYS_DENY, ...selfAddresses()];
      if (!ips.length || ips.some((i) => blockedIp(i.address, deny))) return;
      const res = await fetch(u, { redirect: 'manual', signal: AbortSignal.timeout(5000), headers: { 'user-agent': 'small-wanderer/1.0' } });
      if (!res.ok || !/text|json|xml/.test(res.headers.get('content-type') ?? '')) return;
      const text = (await res.text()).slice(0, 20000);
      inv.web ??= {}; const keys = Object.keys(inv.web); if (keys.length >= 5) delete inv.web[keys[0]]; inv.web[url] = text;
    } catch { /* a failed fetch just means the page is not there */ }
  }

  /** Turn a script's *requests* into small, capped changes. Anything unknown or out of range is dropped. */
  private apply(effects: Effect[], maxEffects: number, maxGive: number): string {
    const e = this.r.engine, me = e.me, said: string[] = []; let given = 0, n = 0;
    for (const ef of effects) {
      if (n >= maxEffects) break;
      if (ef.t === 'say' || ef.t === 'note') { const sc = screenText(ef.text); if (sc.severity >= 1 || ef.text.length < 2) continue; said.push(ef.text); n++; }
      else if (ef.t === 'give') { if (!GIVE_OK.has(ef.item) || given >= maxGive) continue; const k = Math.max(1, Math.min(maxGive - given, ef.n)); if (e.receiveGift(ef.item, k)) { given += k; n++; said.push(`I found ${k} ${ef.item}.`); } }
      else if (ef.t === 'mood') { if (!NEEDS.has(ef.need)) continue; const d = Math.max(-5, Math.min(6, ef.delta)); (me.needs as any)[ef.need] = clamp(((me.needs as any)[ef.need] ?? 50) + d); n++; }
      else if (ef.t === 'mark') { const m = this.markPlace(ef.text); if (m) { said.push(m); n++; } }
      else if (ef.t === 'ask') { const m = this.askNear(ef.who, ef.text); if (m) { said.push(m); n++; } }
      else if (ef.t === 'remind') { const m = this.remindMe(ef.text, ef.hours); if (m) { said.push(m); n++; } }
      else if (ef.t === 'combine') { const m = this.combine(ef.a, ef.b); if (m) { said.push(m); n++; } }
    }
    return said.slice(0, 3).join(' ');
  }

  // ------------------------------------------------------------------ the small requests a script may make (each one clamped and logged)
  /** a mark on its own map: 3 a day, short clean text, becomes a carving-like mark where it stands */
  private markPlace(text: string): string {
    const r = this.r, e = r.engine, me = e.me, s = this.s, vs = r.verbs.s;
    const t = text.replace(/[^A-Za-z0-9 ,.'-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 50);
    if (t.length < 3 || screenText(t).severity >= 1 || (s.marksToday ?? 0) >= 3) return '';
    s.marksToday = (s.marksToday ?? 0) + 1; if (vs.marks.length >= 60) vs.marks.shift();
    vs.marks.push({ id: vs.nextId++, kind: 'carving', text: t, x: Math.round(me.x), y: Math.round(me.y), day: e.time.day, place: e.placeLabel(me.x, me.y) });
    return `I marked it on my map: “${t}”.`;
  }
  private static readonly ANSWERS = ['looked at me for a long time and then at the sky, which I took as an opinion', 'said "hm" in a way that had a whole afternoon in it', 'said it depends on the wind, which is what everybody says', 'told me something small and strange that I will keep', 'shrugged, and somehow that was helpful', 'asked me a better question back'];
  /** ask someone who is truly near (a neighbor here or a creature close by); at most 3 a day; the answer is a small canned line, never model text */
  private askNear(who: string, text: string): string {
    const s = this.s, near = this.nearNames(); const w = near.find((x) => x.toLowerCase() === who.toLowerCase());
    if (!w || (s.asksToday ?? 0) >= 3) return '';
    const t = text.replace(/[^A-Za-z ,'?-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80); if (screenText(t).severity >= 1) return '';
    s.asksToday = (s.asksToday ?? 0) + 1;
    const a = Inventions.ANSWERS[hashString(`${w}:${t}:${this.r.engine.time.day}`) % Inventions.ANSWERS.length];
    const person = CAST.some((c) => c.name === w);
    return person ? `I asked ${w}: “${t}?” ${w} ${a}.` : `I asked the ${w}: “${t}?” It ${a.replace(/^said /, 'did not say ').replace(/^told me/, 'told me nothing, but')}.`;
  }
  /** a note to its later self: at most 3 waiting at once, comes back as a thought when due */
  private remindMe(text: string, hours: number): string {
    const s = this.s, e = this.r.engine, t = text.replace(/[^A-Za-z0-9 ,.'-]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 90);
    if (t.length < 4 || screenText(t).severity >= 1) return '';
    const list = (s.reminders ??= []); if (list.length >= 3) return '';
    list.push({ text: t, due: e.tick + Math.max(1, Math.min(48, hours)) * 6 }); return `I left a note for later me: “${t}”.`;
  }
  /** two kept things become a third (the least-used one is retired if the list is full); once a day */
  private combine(a: string, b: string): string {
    const s = this.s, ia = this.find(a), ib = this.find(b);
    if (!ia || !ib || ia === ib || ia.status !== 'kept' || ib.status !== 'kept' || ia.kind === 'verb' || ib.kind === 'verb' || (s.combosToday ?? 0) >= 1) return '';
    const name = combinedName(ia.name, ib.name); if (this.find(name)) return '';
    const props: Record<string, number> = {}; for (const k of ['warmth', 'light', 'food', 'sound', 'sturdy']) { const v = Math.max((ia.found ?? ia.props)[k] ?? 0, (ib.found ?? ib.props)[k] ?? 0); if (v > 0) props[k] = Math.min(5, v); }
    s.combosToday = (s.combosToday ?? 0) + 1;
    const res = this.invent({ kind: 'item', name, text: `my ${ia.name} and my ${ib.name}, put together`, props }, { because: `I wondered what my ${ia.name} and my ${ib.name} would be as one thing` });
    return res.ok ? `I put my ${ia.name} and my ${ib.name} together and got a ${name}.` : '';
  }
  /** keep the list tidy: when the active list is full, the least-used kept thing is retired (not deleted) to make room */
  private retireIfFull() {
    const s = this.s, act = s.list.filter((i) => i.status === 'kept' || i.status === 'trial');
    if (act.length < ACTIVE_CAP) return;
    const old = act.filter((i) => i.status === 'kept').sort((a, b) => a.uses - b.uses || a.day - b.day)[0]; if (!old) return;
    old.status = 'discarded'; old.log.push('retired to make room');
    this.say(`Let go: ${old.name}`, `I have too many things to keep track of, so I let my ${old.name} go. It had been used ${old.uses} time${old.uses === 1 ? '' : 's'}.`, 3, 0);
  }

  // ------------------------------------------------------------------ tinkering: inventing as a habit
  /** at most once a game day, while awake and well: when it has not made anything for two days (or a pressing problem is waiting for a day), it makes something that answers a real problem. Returns true if it made something. */
  tinker(): boolean {
    const r = this.r, e = r.engine, me = e.me, t = e.time, s = this.s;
    const l = (s.life ??= { day: t.day, used: [], trialDay: -1 }) as any;
    if (l.tinkerDay === t.day || t.hour < 10 || t.day < 2 || t.daylight < 0.25) return false;
    if (me.needs.health < 45 || me.needs.energy < 35 || e.urgent()) return false;
    const last = s.lastInventDay ?? -9, probs = problems(r);
    let goalInvent = false; try { const g = r.inner.active[0]; goalInvent = !!g && r.inner.status(g).step.kind === 'invent'; } catch { /* no goal */ }
    const pressing = goalInvent || probs.some((p) => p.urgent);
    if (!(t.day - last >= 2 || (pressing && t.day - last >= 1))) return false;
    l.tinkerDay = t.day;
    const have = new Set(s.list.filter((i) => i.status !== 'discarded').map((i) => i.name.toLowerCase()));
    const verbs = s.list.filter((i) => i.kind === 'verb' && i.status !== 'discarded').length, data = s.list.filter((i) => i.kind !== 'verb' && i.status !== 'discarded').length;
    const rng = new Rng(hashString(`tinker:${t.day}:${s.nextId}`));
    const pick = chooseIdea(r, rng, probs, have, verbs <= data);
    if (!pick) return false;
    const i = pick.idea;
    const res = this.invent({ kind: i.kind, name: i.name, text: i.text, props: i.props, script: i.script }, { because: pick.because });
    if (res.ok) { const w = s.wishes.find((x) => x.status === 'open' && ((/\b(raft|boat|cross)\b/.test(x.text) && i.answers.includes('water')) || (/\b(dig|digging)\b/.test(x.text) && i.answers.includes('dig')))); if (w) w.status = 'seen'; }
    return res.ok;
  }

  private fail(inv: Invention, why: string, dry: boolean) {
    inv.strikes++; inv.lastError = why.slice(0, 120); inv.log.push(`failed: ${why.slice(0, 60)}`);
    if (dry || inv.strikes >= 2) { inv.status = dry ? 'discarded' : 'disabled'; this.say(dry ? `Dropped: ${inv.name}` : `Switched off: ${inv.name}`, dry ? `The pretend run of “${inv.name}” failed (${why}). I let it go and kept the lesson.` : `“${inv.name}” bit back twice (${why}), so I switched it off. Maybe a gentler version later.`, dry ? 4 : 6, -0.1); }
    else this.say(`Hiccup: ${inv.name}`, `“${inv.name}” hiccuped (${why}). One more like that and I will switch it off.`, 3, -0.1);
  }

  // ------------------------------------------------------------------ daily life with what it made
  /** a kept thing is used the way a person uses a lamp or a warm stone: when the moment calls for it (not a test, not a roll of the dice) */
  lifeUse(): boolean {
    const r = this.r, e = r.engine, me = e.me, t = e.time, s = this.s;
    const l = (s.life ??= { day: t.day, used: [], trialDay: -1 }); if (l.day !== t.day) { l.day = t.day; l.used = []; }
    const home = me.places.home, nearHome = !home || Math.hypot(home.x - me.x, home.y - me.y) <= 9;
    const dusk = t.daylight < 0.4, cold = me.needs.warmth < 45 || (t.season === 'winter' && t.daylight < 0.6), rain = /rain|storm/.test(e.state.weather.kind);
    const kept = s.list.filter((i) => i.status === 'kept' && i.kind !== 'verb' && i.kind !== 'recipe' && !l.used.includes(i.name));
    for (const i of kept) {
      const got = this.fx.use(i, { nearHome, dusk, cold, rain, used: l.used }); if (!got) continue;
      i.uses++; l.used.push(i.name); s.lastUse = { day: t.day, name: i.name, text: got.text, thought: got.thought };
      this.say(`In daily life: ${i.name}`, got.text, 3, 0.5);
      return true;
    }
    return false;
  }
  /** things it used lately, as thoughts (the most recent first) */
  thoughtLines(): string[] {
    const s = this.s, u = s.lastUse, tick = this.r.engine.tick, due = (s.reminders ?? []).filter((x) => x.due <= tick);
    if (due.length) { s.reminders = (s.reminders ?? []).filter((x) => x.due > tick); return [`A note I left myself says: ${due[0].text}.`]; }
    return u && this.r.engine.time.day - u.day <= 1 ? [u.thought] : [];
  }
  /** one line for the Today strip: the invention it is trying out right now (a trial, or used today) */
  trying(): string | null {
    const s = this.s, d = this.r.engine.time.day, tr = s.list.find((i) => i.status === 'trial' && i.kind === 'verb'); if (tr) return tr.name;
    return s.lastUse && s.lastUse.day === d ? s.lastUse.name : null;
  }
  /** at most once a game day, while awake, a verb still in trial gets one more careful try, so a trial does not sit for days */
  advanceTrial(): boolean {
    const t = this.r.engine.time, s = this.s, l = (s.life ??= { day: t.day, used: [], trialDay: -1 });
    if (l.trialDay === t.day || t.hour < 9) return false;
    const trial = s.list.filter((i) => i.status === 'trial' && i.kind === 'verb' && i.strikes < 2).sort((a, b) => a.uses - b.uses)[0];
    if (!trial) return false;
    l.trialDay = t.day; return this.use(trial.name).ok;
  }

  // ------------------------------------------------------------------ the owner's controls
  disable(id: number, on = true): boolean { const i = this.s.list.find((x) => x.id === id); if (!i) return false; this.snap(); i.status = on ? 'disabled' : i.status === 'disabled' ? (i.kind === 'verb' && i.clean < TRIAL_USES ? 'trial' : 'kept') : i.status; if (!on) i.strikes = 0; return true; }
  rollback(): boolean { const s = this.s, last = s.snaps.pop(); if (!last) return false; s.list = JSON.parse(last); return true; }
  setWish(id: number, status: Wish['status']): boolean { const w = this.s.wishes.find((x) => x.id === id); if (!w) return false; w.status = status; return true; }

  private say(title: string, text: string, importance: number, valence: number) {
    const r = this.r, e = r.engine, t = e.time;
    r.mem.addJournal({ day: t.day, tick: e.tick, kind: 'note', title, text });
    r.mem.addEpisode({ tick: e.tick, day: t.day, place: e.placeLabel(e.me.x, e.me.y), kind: 'invention', text: `${title}. ${text}`.slice(0, 400), topics: ['invention', 'making'], valence, importance });
    e.note({ kind: 'invention', text: text.slice(0, 200), valence });
    r.emit('invention', { title });
    if (importance >= 6) r.moments.add({ kind: 'invention', title, text: text.slice(0, 200), intensity: Math.min(5, importance - 2) });
  }

  publicView() { return { list: this.s.list.filter((i) => i.status !== 'discarded').slice(-30).reverse().map((i) => ({ id: i.id, kind: i.kind, name: i.name, text: i.text, day: i.day, status: i.status, found: i.found, uses: i.uses, because: i.because ?? null, verdict: i.verdict ?? null, senseCalls: i.senses?.total ?? 0, log: i.log.slice(-3) })), wishes: this.s.wishes.slice(-12).reverse() }; }
  ownerView() { return { list: this.s.list.slice(-40).reverse(), snapshots: this.s.snaps.length, wishes: this.s.wishes.slice().reverse(), runsToday: this.s.runsToday }; }
  promptLines(): string[] {
    const s = this.s, mine = s.list.filter((i) => i.status === 'kept' || i.status === 'trial').slice(-6).map((i) => `${i.name} (${i.kind})`);
    return [`THINGS YOU HAVE MADE UP: ${mine.join(', ') || 'nothing yet'}. You can invent (a new item, creature, machine or recipe from a few properties, or a small new way of doing things as a short script) and use what you invented; and you can wish for things the world cannot do yet. Anything you save on your computer in the folder to-world as a small JSON definition (kind item, creature, machine or recipe, with name, text and props) or as a short .txt note will arrive in your world.`];
  }
}
