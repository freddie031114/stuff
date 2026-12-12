import { Interests } from './interests.js';
import { Adventures } from './adventures.js';
import { SiteLife } from './sitelife.js';
import { Voyage } from './voyage.js';
import { Islands } from './islands.js';
import { Projects } from './projects.js';
import { Act2 } from './act2.js';
import { Creatures } from './creatures.js';
import { Neighbors } from './neighbors.js';
import { Ladder } from './ladder.js';
import { Episodes } from './episodes.js';
import { Audience } from './audience.js';
import { colourThought } from './colour.js';
import fs from 'node:fs';
import { noteTold } from './freshness.js';
import { freshen, inventQuestion, nearestRemembered } from './musings.js';
import type { Learner } from './outside/learn.js';
import { concreteQuery, dailyRead } from './outside/learn.js';
import { Follower, TopicMemory } from './follow.js';
import { Workshop } from './workshop.js';
import type { Outside } from './outside/index.js';
import { createHash } from 'node:crypto';
import type { ResidentConfig } from './config.js';
import { MindLLM } from './llm.js';
import { ModelRouter } from './router.js';
import type { Alerts } from './alerts.js';
import type { PushService } from './push.js';
import { storyFeed } from './story.js';
import { Memory, type Episode } from './memory.js';
import { ResidentEngine, type Outcome, type EngineEvent } from './engine.js';
import { TurnSchema, type Appraisal, type Action, type Turn } from './actions.js';
import { decide, mockAppraise } from './policy.js';
import { TICKS_PER_DAY, TICKS_PER_DAY as TPD, timeAt } from './state.js';
import { SelfStore, emptyDoc, renderDoc, SECTIONS, MAX_CHANGES_PER_REVISION, type SelfVersion, type Section } from './self.js';
import { InnerLife } from './inner.js';
import { Wonders } from './wonders.js';
import { Works } from './works.js';
import { WorldVerbs } from './worldverbs.js';
import { Urges } from './urges.js';
import { Inventions } from './inventions.js';
import { Bridge } from './bridge.js';
import { Moments } from './moments.js';
import { Interact } from './interact.js';
import { stablePrefix, VISITOR_KINDS, dynamicTurn, ReflectionSchema, WeeklySchema, RevisionSchema, NamingSchema, mockReflection, mockWeekly, mockRevision, mockNaming, type Reflection } from './mind.js';
import { wholeLine } from './text.js';

const MOMENT_SKIP = new Set(['found', 'wonder', 'mystery', 'mystery_solved', 'goal', 'journal', 'holiday', 'identity', 'asked', 'cannot']);
const MOMENT_TITLE: Record<string, string> = { discovery: 'A discovery', build: 'Built something', collapse: 'A hard moment', sick: 'Fell ill', harvest: 'A harvest', visit: 'A visitor', gift: 'A gift', chat: 'Someone to talk to', sale: 'A sale', learned: 'Learned something online', design: 'A new design', make: 'Made something', sleep: 'A night', gather: 'A good haul' };
export function describeAction(a: Action): string {
  switch (a.type) {
    case 'move_to': return a.place ? `go to ${a.place}` : 'walk somewhere';
    case 'invent': return `invent ${a.kind} ${a.name}`;
    case 'use_invention': return `try ${a.name}`;
    case 'wish': return 'make a wish';
    case 'venture': return `${a.verb}${a.text ? `: ${a.text.slice(0, 40)}` : ''}`;
    case 'gather': return `gather ${a.what}`;
    case 'eat': return `eat ${a.item}`;
    case 'craft': case 'cook': return `${a.type} ${a.recipe}`;
    case 'build': return `build ${a.piece ?? a.blueprint ?? 'something'}`;
    case 'make': return `make a ${a.what}: ${a.title}`;
    case 'write_journal': return 'write in my journal';
    case 'browse': return 'look something up';
    case 'computer': return `use my computer (${a.do})`;
    case 'draft': return `write a draft ${a.kind} for the owner`;
    case 'say': return 'say something';
    case 'combine': return `try combining ${a.items.join(' + ')}`;
    case 'pursue_goal': return `pursue: ${a.goal}`;
    case 'ask_a_question': return 'wonder about something';
    case 'name_place': return `name a place “${a.name}”`;
    case 'practice': return `practice ${a.skill}`;
    default: return a.type.replace(/_/g, ' ');
  }
}
/** map the Resident's loose action onto the worker's strict one */
export function workstationAction(a: Extract<Action, { type: 'computer' }>): import('./workstation/types.js').WsAction {
  switch (a.do) {
    case 'open': return { do: 'open', url: a.url ?? '' };
    case 'search': return { do: 'search', query: a.query ?? a.text ?? '' };
    case 'feed': return { do: 'feed', url: a.url ?? '' };
    case 'wiki': return { do: 'wiki', title: a.query ?? a.text ?? '' };
    case 'api': return { do: 'api', name: a.field ?? '', arg: a.query ?? a.text ?? '' };
    case 'click': return a.link ? { do: 'click', link: a.link } : { do: 'click', text: a.text ?? '' };
    case 'type': return { do: 'type', field: a.field ?? '', text: a.text ?? '' };
    case 'submit': return { do: 'submit' };
    case 'scroll': return { do: 'scroll', dy: a.dy ?? 1 };
    case 'back': return { do: 'back' };
    case 'save': return { do: 'save', name: a.field ?? 'page.txt' } as any;
    case 'download': return { do: 'download', link: a.link ?? 1 };
    case 'sh': return { do: 'sh', cmd: a.cmd ?? '', ...(a.secs ? { secs: a.secs } : {}) };
    case 'bg': return { do: 'sh', cmd: a.cmd ?? '', bg: true };
    case 'put': return { do: 'put', path: a.path ?? '', text: a.text ?? '' };
    case 'cat': return { do: 'cat', path: a.path ?? '' };
    case 'ls': return { do: 'ls', ...(a.path ? { path: a.path } : {}) };
    case 'edit': return { do: 'edit', path: a.path ?? '', old: a.old ?? '', new: a.text ?? '' };
    case 'install': return { do: 'install', via: a.via ?? 'apt', pkgs: a.pkgs ?? '' };
    case 'jobs': return { do: 'jobs' };
    case 'log': return { do: 'job_log', id: a.id ?? '' };
    case 'stop': return { do: 'job_stop', id: a.id ?? '' };
    case 'cron': return { do: 'cron', ...(a.cmd ? { cmd: a.cmd } : {}), ...(a.every ? { every_min: a.every } : {}), ...(a.id ? { id: a.id } : {}), ...(a.cmd ? {} : a.id ? { remove: true } : {}) };
    case 'snapshot': return { do: 'snapshot', name: a.field ?? 'manual' };
    case 'restore': return { do: 'restore', name: a.field ?? '' };
    default: return { do: 'read' } as any;
  }
}
export const FIRST_WAKING_TICKS = Math.round(2.5 * TICKS_PER_DAY);
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/** every this many ticks one turn is a deliberate, planning-grade one (tier 2 when the router is on) */
export const DELIBERATE_EVERY = 40;

export interface Orch { lastReflectTick: number; lastReflectDay: number; lastWeeklyDay: number; lastRevisionDay: number; plan: string[]; planDay: number; restNote: string; temp0: Record<string, number> | null; named: boolean; dream?: string; dreamDay?: number; thoughts: string[]; thoughtLog?: Array<{ tick: number; day: number; label: string; thought: string; action: string; feeling?: string; model?: string }>; thoughtSeq?: number; outbox: Array<{ tick: number; text: string; to?: string }>; residentId: string }

export interface ResidentOpts { mem?: Memory; llm?: MindLLM; now?: () => number }
export interface Visible { tick: number; day: number }

/** Ties the world engine, the memory stores and the model together. One Resident; everything it does is recorded. */
export class Resident {
  readonly mem: Memory;
  readonly llm: MindLLM;
  readonly engine: ResidentEngine;
  readonly selfStore: SelfStore;
  inner!: InnerLife;
  interests!: Interests;
  adventures!: Adventures;
  sitelife!: SiteLife;
  creatures!: Creatures;
  neighbors!: Neighbors;
  ladder!: Ladder;
  episodes!: Episodes;
  audience!: Audience;
  verbs!: WorldVerbs;
  inventions!: Inventions;
  bridge!: Bridge;
  urges!: Urges;
  voyage!: Voyage;
  islands!: Islands;
  projects!: Projects;
  act2!: Act2;
  wonders!: Wonders;
  works!: Works;
  topics!: TopicMemory;
  follow!: Follower;
  workshop!: Workshop;
  moments!: Moments;
  interact!: Interact;
  pending: Outcome[] = [];
  inbox: string[] = [];
  visitorQueue: Array<{ id: string; name: string; text: string; flags: string[]; tries?: number }> = [];
  webNotes: string[] = [];
  /** the read-only window on the wider world; null = off */
  learner: Learner | null = null;
  /** the outside world (accounts, selling, Discord...); null until started */
  outside: Outside | null = null;
  /** the Resident's own sandboxed computer; null until configured */
  workstation: import('./workstation/client.js').Workstation | null = null;
  /** the owner pressed the kill switch: nothing leaves the world until it is lifted */
  killed = false;
  /** optional phone alerts (ntfy); set by main */
  alerts: Alerts | null = null;
  /** Web Push for the installed web app; set by main */
  push: PushService | null = null;
  hbTicks: number;
  secondsPerTick: number;
  private stableCache: { key: string; text: string } | null = null;
  lastPrompt: { stable: string; dynamic: string } | null = null;
  listeners: Array<(e: { type: string; data?: any }) => void> = [];
  busy = false;

  constructor(public cfg: ResidentConfig, opts: ResidentOpts = {}) {
    this.mem = opts.mem ?? new Memory(cfg.dbPath);
    this.llm = opts.llm ?? new MindLLM(cfg);
    this.llm.recorder = (r) => this.mem.recordCall(r);
    if (cfg.router && this.llm.live && !this.llm.router) this.llm.router = new ModelRouter(this.mem.db, cfg.router);
    const dayStart = new Date(); dayStart.setUTCHours(0, 0, 0, 0);
    const spent = this.mem.spendSince(dayStart.getTime());
    this.llm.restoreToday(spent.cost, spent.calls);
    const saved = this.mem.loadState<any>('world');
    this.engine = new ResidentEngine({ seed: cfg.worldSeed, difficulty: cfg.difficulty, state: saved ?? undefined });
    if (saved) this.engine.difficulty = cfg.difficulty;
    this.selfStore = new SelfStore(this.mem, cfg.selfDir === ':memory:' ? null : cfg.selfDir);
    this.secondsPerTick = 86400 / (cfg.lifeSpeed * TICKS_PER_DAY);
    this.hbTicks = Math.max(1, Math.round(cfg.heartbeatSeconds / this.secondsPerTick));
    const f = this.engine.state.flags;
    f.orch ??= { lastReflectTick: 0, lastReflectDay: -1, lastWeeklyDay: -1, lastRevisionDay: 0, plan: [], planDay: -1, restNote: '', temp0: null, named: false, thoughts: [], outbox: [], residentId: 'resident-' + createHash('sha1').update(String(cfg.worldSeed)).digest('hex').slice(0, 8) } satisfies Orch;
    this.orch.temp0 ??= { ...this.engine.me.temperament } as any;
    this.moments = new Moments(this);
    this.wonders = new Wonders(this);
    this.works = new Works(this);
    this.topics = new TopicMemory(this);
    this.follow = new Follower(this);
    this.workshop = new Workshop(this);
    this.inner = new InnerLife(this);
    this.interests = new Interests(this);
    this.adventures = new Adventures(this);
    this.sitelife = new SiteLife(this);
    this.creatures = new Creatures(this);
    this.neighbors = new Neighbors(this);
    this.ladder = new Ladder(this);
    this.episodes = new Episodes(this);
    this.audience = new Audience(this);
    this.verbs = new WorldVerbs(this);
    this.inventions = new Inventions(this);
    this.bridge = new Bridge(this);
    this.urges = new Urges(this);
    this.voyage = new Voyage(this);
    this.islands = new Islands(this);
    this.projects = new Projects(this);
    this.act2 = new Act2(this);
    this.interact = new Interact(this);
    this.mem.journalHook = (j) => { if (j.kind !== 'private') this.emit('journal', j); };
    const pend = this.mem.loadState<Outcome[]>('pending');
    if (pend) this.pending = pend;
  }
  get orch(): Orch { return this.engine.state.flags.orch as Orch; }
  get residentId() { return this.orch.residentId; }
  get me() { return this.engine.me; }
  emit(type: string, data?: any) { for (const l of this.listeners) { try { l({ type, data }); } catch { /* listener errors never stop a life */ } } }

  // ------------------------------------------------------------------ prompts
  stableText(): string {
    const self = this.selfStore.latest();
    const sums = this.mem.summaries(3);
    const key = `${self?.version ?? 0}|${sums.map((s) => s.id).join(',')}`;
    if (this.stableCache?.key === key) return this.stableCache.text;
    const text = stablePrefix(self, self ? renderDoc(self) : '', sums);
    this.stableCache = { key, text };
    return text;
  }
  /** tick at which each question was last taken to the web, so one unanswered question is not announced over and over */
  private lookedUp = new Map<string, number>();
  /** the most interesting open question that has not been looked up lately (about 70 minutes at the default pace) */
  freshQuestion(cooldownTicks = 420): string | undefined {
    const now = this.engine.tick;
    return this.mem.questions('open').find((q) => now - (this.lookedUp.get(q.question) ?? -1e9) >= cooldownTicks)?.question;
  }
  private markLookedUp(q: string) {
    this.lookedUp.set(q, this.engine.tick);
    if (this.lookedUp.size > 60) this.lookedUp.delete(this.lookedUp.keys().next().value as string);
  }
  private policyCtx(surviveOnly: boolean) {
    const skills: Record<string, number> = {};
    for (const s of this.mem.skills()) skills[s.name] = s.level;
    this.engine.skillHint = skills;
    const avoid = this.mem.beliefs().filter((b) => /ill|sick|poison/i.test(b.statement) && b.confidence >= 0.5).flatMap((b) => ['berries', 'fruit', 'nuts', 'mushrooms', 'herbs', 'grain', 'fish'].filter((f) => b.statement.toLowerCase().includes(f)));
    const web = !!this.learner && !this.killed;
    const dream = this.orch.dream && (this.orch.dreamDay ?? -9) >= this.engine.time.day - 1 ? this.orch.dream : undefined;
    const lead = this.interact.lead() ?? this.wonders.lead();
    const hints = this.inner.policyHints();
    return { ...(lead && !surviveOnly ? { lead } : {}), bored: hints.bored, pollMake: this.interact.makeChoice() ?? undefined, goalKind: hints.goalKind, errand: this.voyage?.errand() ?? undefined, tastes: this.mem.presentTastes(), skills, surviveOnly, avoid, ...(dream ? { dream } : {}), ...(web ? { web, question: this.freshQuestion() } : {}), ...(this.outside && !surviveOnly ? { outside: this.outside.hints() } : {}) };
  }

  // ------------------------------------------------------------------ one decision
  async decide(): Promise<void> {
    const e = this.engine, me = this.me;
    const pending = this.pending;
    const resting = this.llm.resting;
    this.noteResting(resting);
    const query = [...pending.map((p) => p.text), e.state.flags.goal?.text ?? '', e.placeLabel(me.x, me.y)].join(' ');
    const retrieved = this.mem.retrieve(query, e.tick, 4);
    const qs = this.mem.questions('open').slice(0, 2).map((q) => q.question);
    const stable = this.stableText();
    const heard = this.inbox.splice(0, 4);
    const heardVisitor = heard.length > 0 && !this.withholdVisitors;
    const dynamic = dynamicTurn(e, this.mem, pending.map((p) => p.text), retrieved, { visitors: heard.map((v) => this.tierSafe(v)), web: this.webNotes.splice(0, 3), withhold: this.withholdVisitors, lines: [...this.interests.promptLines(), ...this.adventures.promptLines(), ...this.sitelife.promptLines(), ...this.creatures.promptLines(), ...this.neighbors.promptLines(), ...this.ladder.promptLines(), ...this.audience.promptLines(), ...this.verbs.promptLines(), ...this.voyage.promptLines(), ...this.islands.promptLines(), ...this.inventions.promptLines(), ...this.inner.promptLines(this.withholdVisitors), ...this.interact.promptLines(), ...(this.works.inProgress() ? [this.works.inProgress()!] : []), ...this.topics.promptLines(), ...this.follow.promptLines(), ...this.workshop.promptLines(), ...(this.workstation && !this.killed ? this.workstation.promptLines() : [])], questions: qs, plan: this.orch.planDay === e.time.day || this.orch.planDay === e.time.day - 1 ? this.orch.plan : [] });
    this.lastPrompt = { stable, dynamic };
    const vq = this.visitorQueue[0];
    if (vq) { vq.tries = (vq.tries ?? 0) + 1; if (vq.tries > 4) this.visitorQueue.shift(); }
    const ctx = { ...this.policyCtx(resting), visitor: this.visitorQueue[0], recent: this.orch.thoughts.slice(-30) };
    const res = await this.llm.call<Turn>({
      role: 'routine', kind: 'turn', stable, dynamic, schema: TurnSchema, effort: 'off', maxTokens: 700,
      // someone is talking to it (and the owner allowed that text to reach the model): use the better brain for the conversation
      ...(heardVisitor ? { chain: 'visitor' as const } : e.tick > 0 && e.tick % DELIBERATE_EVERY === 0 ? { chain: 'plan' as const } : {}),
      mock: () => { const d = decide(e, ctx); return { thought: freshen(colourThought(this, d, this.orch.thoughts, e.tick), this.orch.thoughts, { place: e.placeLabel(e.me.x, e.me.y), weather: e.state.weather.kind, season: e.time.season, hour: e.time.hour, mood: e.me.mood.word, carrying: Object.entries(e.me.inventory).filter(([, n]) => n > 0).map(([k]) => k.replace(/_/g, ' ')), seed: e.tick, returning: this.topics.returning(3)[0]?.[0], following: this.follow.s.topic || undefined, near: nearestRemembered(e as any) }), action: d.action, appraisal: mockAppraise(pending, e) }; },
      safe: () => ({ thought: 'I will look around for a while.', action: { type: 'wander' } }),
    });
    const turn = res.value;
    this.recordOutcomes(pending, turn.appraisal);
    this.pending = [];
    turn.thought = wholeLine(turn.thought); this.orch.thoughts.push(turn.thought); noteTold(e.state.flags, e.time.day, turn.thought);
    if (this.orch.thoughts.length > 30) this.orch.thoughts.shift();
    const log = (this.orch.thoughtLog ??= []); log.push({ tick: e.tick, day: e.time.day, label: e.time.label, thought: turn.thought, action: describeAction(turn.action), feeling: turn.appraisal?.feeling, model: res.model ?? 'instinct' }); if (log.length > 40) log.shift();
    this.orch.thoughtSeq = (this.orch.thoughtSeq ?? 0) + 1;
    if (turn.action.type === 'say' && this.visitorQueue.length) this.visitorQueue.shift();
    this.inner.observeAction(turn.action.type);
    this.perform(turn.action);
    this.emit('turn', { thought: turn.thought, action: turn.action.type, detail: describeAction(turn.action) });
  }

  /**
   * Visitor and Discord text may only go to a provider the owner has confirmed is on a PAID tier (free tiers can train on prompts;
   * Discord forbids training on message content). Until then the model only learns that someone spoke.
   */
  get withholdVisitors() { return this.llm.live && !this.cfg.paidTierConfirmed; }
  /** visitor CHAT (not Discord, not other visitor text) may reach the model if the owner accepted free-tier processing or the key is paid */
  get withholdChat() { return this.llm.live && !this.cfg.paidTierConfirmed && !this.cfg.visitorChatLlm; }
  tierSafe(text: string): string {
    if (!this.withholdVisitors) return text;
    const who = text.match(/from="([^"]{0,24})"/)?.[1] ?? 'someone';
    return `<visitor_message from="${who}">[content withheld: set RESIDENT_PAID_TIER_CONFIRMED=true once your provider key is on a paid tier]</visitor_message>`;
  }

  /** at each new day, tell the owner (and subscribers) how yesterday went, in the narrator's words */
  private dailySummary(day: number) {
    if (!this.alerts?.enabled || day < 1) return;
    try {
      const d = storyFeed(this, { days: 3 }).find((x) => x.day === day - 1);
      if (d?.text) void this.alerts.daily(d.text, day - 1);
    } catch { /* a summary never stops a life */ }
  }

  private noteResting(resting: boolean) {
    const key = this.llm.stats.day;
    if (resting && this.orch.restNote !== key) {
      this.orch.restNote = key;
      void this.alerts?.trouble('resting', `Resting for today: ${this.llm.stats.restReason ?? 'to save energy'}. It will carry on at the next daily reset.`);
      this.mem.addJournal({ day: this.engine.time.day, tick: this.engine.tick, kind: 'note', title: 'Resting', text: `I am resting my mind today (${this.llm.stats.restReason ?? 'to save energy'}). I will only do what keeps me well until it passes.` });
    }
  }

  /** Perform the chosen action, handling the parts that live outside the physical world (journal, questions, browsing). */
  perform(a: Action) {
    const e = this.engine, t = e.time;
    switch (a.type) {
      case 'write_journal': {
        this.outside?.tools.log('journal', a.text.slice(0, 80), 'done');
        const id = this.mem.addJournal({ day: t.day, tick: e.tick, kind: 'entry', title: `Day ${t.day + 1}`, text: a.text });
        const ep = this.mem.addEpisode({ tick: e.tick, day: t.day, place: e.placeLabel(e.me.x, e.me.y), kind: 'journal', text: `Wrote in my journal: "${a.text.slice(0, 90)}${a.text.length > 90 ? '…' : ''}"`, topics: ['writing', 'journal'], valence: 0.25, arousal: 0.3, importance: 3, links: [id] });
        this.mem.practice('writing', 0.6, t.day, e.tick, ep.id);
        e.me.needs.creativity = clamp(e.me.needs.creativity + 14, 0, 100);
        return;
      }
      case 'think': e.me.lastTurnTick = e.tick; return;
      case 'invent': case 'use_invention': case 'wish': { const res = a.type === 'invent' ? this.inventions.invent(a) : a.type === 'wish' ? this.inventions.wish(a.text) : this.inventions.use(a.name); e.me.lastTurnTick = e.tick; if (!res.ok) e.note({ kind: 'cannot', text: res.msg, valence: -0.05, importance: 1, topics: ['inventing'] }); return; }
      case 'venture': { this.verbs.start(a.verb, a.text); return; }
      case 'request_account': case 'list_for_sale': case 'request_spend': {
        e.me.lastTurnTick = e.tick;
        const res = this.outside ? this.outside.act(a) : { ok: false, why: 'I have no connection to the world outside.' };
        const what = a.type === 'request_account' ? `an account on ${a.site}` : a.type === 'list_for_sale' ? `to sell “${a.title}”` : `to spend money on ${a.item}`;
        e.note({ kind: res.ok ? 'asked' : 'cannot', text: res.ok ? `I asked for ${what}. A person has to say yes first.` : `I tried to ask for ${what}, but ${res.why ?? 'it did not work'}`, valence: res.ok ? 0.1 : -0.1, importance: res.ok ? 3 : 2, topics: ['outside', 'asking'] });
        return;
      }
      case 'publish': {
        e.me.lastTurnTick = e.tick;
        const mode = this.outside?.tools.mode('publish') ?? 'auto';
        const today = this.mem.journal({ kind: 'post', day: t.day, limit: 10 }).length;
        const clean = a.text.replace(/https?:\/\/\S+/gi, '').replace(/\s+/g, ' ').trim();
        if (this.killed || mode !== 'auto') { e.note({ kind: 'cannot', text: 'I wanted to post on my blog, but that is switched off right now.', valence: -0.1, importance: 2, topics: ['publishing'] }); return; }
        if (today >= 3 || clean.length < 20) { e.note({ kind: 'cannot', text: today >= 3 ? 'I have already posted three times today; the rest can wait for tomorrow.' : 'That was too short to be worth posting.', valence: -0.05, importance: 1, topics: ['publishing'] }); return; }
        const id = this.mem.addJournal({ day: t.day, tick: e.tick, kind: 'post', title: a.title.slice(0, 80), text: clean.slice(0, 1500) });
        this.outside?.tools.log('publish', a.title, 'done');
        const ep = this.mem.addEpisode({ tick: e.tick, day: t.day, place: e.placeLabel(e.me.x, e.me.y), kind: 'journal', text: `Posted on my blog: "${a.title.slice(0, 60)}"`, topics: ['writing', 'blog', 'sharing'], valence: 0.35, arousal: 0.3, importance: 4, links: [id] });
        this.mem.practice('writing', 0.8, t.day, e.tick, ep.id); e.me.needs.creativity = clamp(e.me.needs.creativity + 10, 0, 100); e.me.needs.purpose = clamp(e.me.needs.purpose + 4, 0, 100);
        this.moments.add({ kind: 'post', title: `Posted: ${a.title.slice(0, 50)}`, text: clean.slice(0, 200), intensity: 4 });
        return;
      }
      case 'browse': {
        e.me.lastTurnTick = e.tick; this.outside?.tools.log('web_search', a.query, this.learner && !this.killed && this.outside.tools.mode('web_search') === 'auto' ? 'done' : 'blocked');
        if (this.learner && !this.killed && (this.outside?.tools.mode('web_search') ?? 'auto') === 'auto') { this.markLookedUp(a.query); this.learner.enqueue(a.query); this.emit('browse', { query: a.query, live: true }); return; }
        e.note({ kind: 'cannot', text: 'I tried to look something up, but there is no connection to the wider world.', valence: -0.1, importance: 1, topics: ['browsing'] }); this.emit('browse', { query: a.query });
        return;
      }
      case 'draft': {
        e.me.lastTurnTick = e.tick;
        const res = this.workstation && !this.killed ? this.workstation.draft(a) : { ok: false, why: 'I have no way to hand things to the owner yet.' };
        e.note({ kind: res.ok ? 'asked' : 'cannot', text: res.ok ? `I wrote a draft ${a.kind} (“${a.title.slice(0, 50)}”) and left it for the owner to look at.` : `I wanted to leave a draft for the owner, but ${res.why}`, valence: res.ok ? 0.2 : -0.1, importance: res.ok ? 3 : 1, topics: ['writing', 'owner'] });
        return;
      }
      case 'computer': {
        e.me.lastTurnTick = e.tick;
        const ws = this.workstation;
        if (a.do === 'note') { if (ws && !this.killed) ws.note(a.text ?? ''); return; }
        if (ws && !this.killed && ws.enqueue(workstationAction(a))) { this.emit('browse', { query: a.url ?? a.do, live: true }); return; }
        e.note({ kind: 'cannot', text: ws ? 'My computer is busy or switched off right now.' : 'I do not have a computer to use yet.', valence: -0.1, importance: 1, topics: ['computer'] });
        return;
      }
      default: e.act(a);
    }
  }

  // ------------------------------------------------------------------ memory: outcomes become episodes, and episodes shape the Resident
  recordOutcomes(outs: Outcome[], appraisal?: Appraisal): Episode[] {
    const useful = outs.filter((o) => o.importance >= 2 || Math.abs(o.valence) >= 0.3 || ['discovery', 'build', 'collapse', 'sick', 'mercy', 'design'].includes(o.kind));
    const sorted = [...useful].sort((a, b) => b.importance - a.importance).slice(0, 6);
    const made: Episode[] = [];
    sorted.forEach((o, i) => {
      const top = i === 0 && appraisal;
      const valence = top ? clamp(0.5 * o.valence + 0.5 * appraisal!.valence, -1, 1) : o.valence;
      const importance = top ? clamp(Math.max(o.importance, Math.round((o.importance + appraisal!.importance) / 2)), 1, 10) : o.importance;
      const topics = [...new Set([...o.topics, ...(top ? appraisal!.topics : [])].map((x) => x.toLowerCase().replace(/ /g, '_')))].slice(0, 8);
      const ep = this.mem.addEpisode({ tick: o.tick, day: o.day, place: o.place, kind: o.kind, text: o.text, topics, valence, arousal: o.arousal, importance });
      made.push(ep);
      if (ep.importance >= 6 && !MOMENT_SKIP.has(ep.kind)) this.moments.add({ kind: ep.kind, title: MOMENT_TITLE[ep.kind] ?? 'A moment', text: ep.text, intensity: ep.importance });
      if (o.skill) { const g = this.mem.practice(o.skill, o.practice ?? 0.3, o.day, o.tick, ep.id); void g; }
    });
    for (const o of outs) if (o.skill && !sorted.includes(o)) this.mem.practice(o.skill, (o.practice ?? 0.3) * 0.5, o.day, o.tick);
    const top = made[0];
    if (top) {
      // beliefs from lessons, and contradictions from bad outcomes
      if (appraisal?.lesson) this.mem.upsertBelief({ statement: appraisal.lesson, evidence: [top.id], delta: 0.35, day: top.day, tick: top.tick, source: 'experience', reliability: 0.85, initial: clamp(appraisal.lesson_confidence ?? 0.55, 0.2, 0.85), because: 'I took this lesson from what happened.' });
      for (const o of sorted) {
        if (o.kind === 'sick' && o.data?.food) {
          const food = String(o.data.food).replace(/_/g, ' ');
          const ep = made[sorted.indexOf(o)];
          const old = this.mem.beliefs().find((b) => b.statement.toLowerCase().includes(food) && /safe|good|fine|can eat|nourish/i.test(b.statement));
          if (old && ep) this.mem.upsertBelief({ statement: old.statement, evidence: [ep.id], delta: -0.9, replacement: `${food} can make me ill; cook it or avoid it`, because: `I got sick after eating ${food}.`, day: ep.day, tick: ep.tick });
        }
      }
    }
    return made;
  }

  // ------------------------------------------------------------------ one tick of life
  private lastTrip = -1_000_000; private lastHeadlineDay = -1;
  /**
   * A habit of curiosity, so the wider world actually reaches the Resident even when its thinking is congested: every so often, when it is
   * fed and curious, it looks up what it has been wondering about (through its computer), and once a day it reads a science headline.
   * No model call is needed for the headline; the question lookup uses the normal learning loop and its budget.
   */
  private curiousTrip() {
    const e = this.engine, n = e.me.needs;
    if (!this.learner || !this.workstation || this.killed || this.learner.queue.length || (this.outside?.tools.mode('computer') ?? 'auto') !== 'auto') return;
    if (n.hunger < 35 || n.thirst < 35 || n.energy < 30 || n.health < 50) return;
    if (this.lastHeadlineDay !== e.time.day && n.curiosity > 40) {
      this.lastHeadlineDay = e.time.day;
      const rd = dailyRead(e.time.day, e.state.seed % 8); this.workstation.enqueue({ do: 'api', name: rd.name, arg: rd.arg });
      return;
    }
    if (e.tick - this.lastTrip < 180 || n.curiosity < 55) return;
    let q = this.freshQuestion();
    if (!q && n.curiosity >= 55) { // the old questions are used up: wonder about something it is actually holding or seeing
      const held = [...Object.keys(e.me.inventory).filter((k) => (e.me.inventory[k] ?? 0) > 0), ...e.state.ground.map((g) => g.item)];
      const inv = inventQuestion(held, e.state.weather.kind, e.time.season, e.tick, this.mem.questions().map((x) => x.question));
      if (inv) { this.mem.addQuestion(inv, e.time.day, 0.6); q = inv; }
    }
    const taste = this.mem.presentTastes().filter((t: any) => t.affect > 0.3 && t.count >= 3 && String(t.topic).length >= 5)[0]?.topic;
    const goal = this.inner.active[0]?.text ?? (e.state.flags.goal as { text?: string } | undefined)?.text;
    const things = [...Object.keys(e.me.inventory).filter((k) => (e.me.inventory[k] ?? 0) > 0), ...e.state.ground.map((g) => g.item)];
    const query = q ?? (goal ? goal.slice(0, 100) : concreteQuery(taste ? String(taste) : undefined, things) ?? '');
    if (!query) return;
    this.lastTrip = e.tick; this.markLookedUp(query); this.learner.enqueue(query);
  }
  async step(): Promise<void> {
    const e = this.engine;
    if (!this.me.name && e.tick >= FIRST_WAKING_TICKS && !e.me.plan && e.me.status === 'idle') await this.firstWaking();
    const asleep = e.me.status === 'sleeping';
    if (!asleep && (!e.me.plan || e.needsDecision(this.hbTicks))) {
      if (e.me.plan && e.needsDecision(this.hbTicks)) e.cancelPlan('urgent');
      await this.decide();
      this.curiousTrip();
      if (e.tick % 6 === 0) this.inner.rhythm();
      this.learner?.releaseLater(Date.now());
      if (this.learner?.queue.length && !this.killed) await this.learner.runOne();
      if (this.workstation?.queue.length && !this.killed) await this.workstation.runOne();
      else if (!this.killed && (this.outside?.tools.mode('computer') ?? 'auto') === 'auto') { await this.follow.tick(); await this.workshop.tick(); }
    }
    e.step();
    try { this.sitelife.tick(); } catch { /* the windows never stop a life */ }
    try { this.creatures.tick(); } catch { /* small things never stop a life */ }
    try { this.neighbors.tick(); } catch { /* neighbors never stop a life */ }
    try { this.ladder.tick(); } catch { /* the ladder never stops a life */ }
    try { this.episodes.tick(); } catch { /* an episode never stops a life */ }
    try { if (e.tick % 3 === 0) this.audience.tick(); } catch { /* names never stop a life */ }
    this.moments.sample(); try { this.verbs.tickStage(); } catch { /* a stage that stumbles is just a missed pose */ } this.wonders.tick(); this.inner.tick(); this.interact.tick(); if (e.tick % 6 === 3) this.adventures.tick(); if (e.tick % 90 === 17) void this.bridge.pass(); if (e.tick % 6 === 5) this.urges.tick();
    this.pending.push(...e.drainOutcomes());
    if (this.pending.length > 40) this.pending = this.pending.slice(-40);
    for (const ev of e.drainEvents()) await this.onEvent(ev);
    // fallback: if no sleep happened by morning, reflect anyway
    const t = e.time;
    if (t.hour === 5 && t.minute === 0 && e.tick - this.orch.lastReflectTick > 100 && this.orch.lastReflectDay < t.day - 1 && e.tick > TICKS_PER_DAY) await this.nightly();
    if (e.tick % 6 === 0) this.save();
  }

  private async onEvent(ev: EngineEvent) {
    const e = this.engine;
    switch (ev.type) {
      case 'slept': if (e.tick - this.orch.lastReflectTick > 60) await this.nightly(); break;
      case 'day': this.interests.onNewDay(ev.day); this.verbs.onNewDay(ev.day); this.inventions.onNewDay(ev.day); this.inner.onNewDay(ev.day); this.dailyMaintenance(ev.day); this.dailySummary(ev.day); break;
      case 'say': this.orch.outbox.push({ tick: ev.tick, text: String(ev.data?.text ?? ''), to: ev.data?.to }); if (this.orch.outbox.length > 50) this.orch.outbox.shift(); this.emit('say', ev.data); break;
      case 'question': { const q = this.mem.addQuestion(String(ev.data.question), ev.day); if (q.isNew) this.emit('question', ev.data); break; }
      case 'made': { try { this.works.onMade(Number(ev.data?.id)); } catch { /* a writing hiccup never stops a life */ } const c = this.engine.state.creations.find((x) => x.id === ev.data?.id); if (c) ev.data = { ...ev.data, title: c.title }; this.noteMoment(ev); this.emit('made', ev.data); break; }
      case 'built': case 'blueprint': case 'named_place': this.noteMoment(ev); this.emit(ev.type, ev.data); break;
      case 'discovery': this.inner.noteNovelty(30); this.emit(ev.type, ev.data); break;
      case 'collapse': this.emit(ev.type, ev.data); break;
      default: break;
    }
  }

  /** Turn a notable engine event into a highlight (story-worthy moment with a place and an intensity). */
  private noteMoment(ev: EngineEvent) {
    const d = ev.data ?? {};
    const text = String(d.text ?? d.title ?? d.name ?? d.what ?? '').slice(0, 300);
    const map: Record<string, [string, number, string]> = { built: ['build', 6, 'A first'], blueprint: ['design', 5, 'A new design'], named_place: ['place', 5, 'Named a place'], made: ['creation', 5, 'Made something'] };
    const m = map[ev.type]; if (!m) return;
    if (ev.type === 'built') { if (!d.first) return; this.moments.add({ kind: 'build', title: `First ${d.first}`, text: d.first === 'fire' ? 'I made fire, and the night got a little less big.' : 'I built a real shelter, with a roof and walls.', intensity: 7 }); return; }
    this.moments.add({ kind: m[0], title: ev.type === 'named_place' && d.name ? `Named a place: ${String(d.name).slice(0, 40)}` : ev.type === 'made' && d.title ? `Made: ${String(d.title).slice(0, 60)}` : m[2], text: text || m[2], intensity: m[1] });
  }

  dailyMaintenance(day: number) {
    const e = this.engine;
    this.mem.dailyTasteDrift(day, e.tick);
    this.mem.dailySkillDecay(day);
    this.mem.saveSnapshot(day, this.settlementSnapshot());
    this.mem.saveGrowth(day - 1, this.growthRow(day - 1));
    this.holiday(day);
    if (day % 7 === 0) this.mem.consolidate(day, e.tick, (eps, a, b) => `Days ${a + 1}-${b + 1}: ${eps.length} quiet moments (${[...new Set(eps.flatMap((x) => x.topics))].slice(0, 6).join(', ')}).`);
  }

  /** Four holidays a game year (every 7th day, at each season's turn and midpoint): small, warm, and remembered. */
  holiday(day: number) {
    const e = this.engine; const doy = day % 28;
    const H: Record<number, { name: string; line: string }> = {
      0: { name: 'First Thaw', line: 'The first day of the year: the ground softens and everything starts again.' },
      7: { name: 'Long Light', line: 'The longest light of the year. It stays bright almost until I sleep.' },
      14: { name: 'Harvest Home', line: 'Everything that grew is gathered. A day for being grateful for what the garden gave.' },
      21: { name: 'Longest Night', line: 'The longest night. Nothing to do but keep the fire alive and wait for the light to turn.' },
    };
    const h = H[doy]; if (!h || day === 0) return;
    const cosy = e.state.flags.firstShelter && e.hasFn('fire');
    const text = `${h.name}. ${h.line}${cosy ? ' I spent it warm by my own fire, in a home I built.' : ''}`;
    const ep = this.mem.addEpisode({ tick: e.tick, day, kind: 'holiday', text, topics: ['holiday', h.name.toLowerCase().replace(/ /g, '_'), 'season'], valence: cosy ? 0.55 : 0.25, arousal: 0.4, importance: 5 });
    void ep;
    this.mem.addJournal({ day, tick: e.tick, kind: 'note', title: h.name, text });
    e.me.needs.comfort = clamp(e.me.needs.comfort + 8, 0, 100); e.me.needs.purpose = clamp(e.me.needs.purpose + 5, 0, 100);
    this.emit('announce', { text: `It is ${h.name} in the world today. ${h.line}` });
  }

  settlementSnapshot() {
    const e = this.engine;
    return { day: e.time.day, pieces: e.state.structures.map((p) => ({ k: p.kind, x: p.x, y: p.y })), crops: e.state.crops.length, me: { x: Math.round(e.me.x), y: Math.round(e.me.y) } };
  }

  growthRow(day: number) {
    const m = this.mem, e = this.engine;
    const skills = Object.fromEntries(m.skills().map((s) => [s.name, Math.round(s.level * 10) / 10]));
    const present = m.presentTastes();
    const beliefs = m.beliefs();
    const j = m.journal({ limit: 400 }).filter((x) => ['reflection', 'entry', 'first_waking', 'weekly', 'revision', 'dream'].includes(x.kind));
    const text = j.map((x) => x.text).join(' ');
    const words = text.toLowerCase().match(/[a-z']+/g) ?? [];
    const sentences = text.split(/[.!?]+/).filter((s) => s.trim().length > 2);
    const eps = m.episodesByDay(day);
    const moods = eps.length ? eps.reduce((a, x) => a + x.valence, 0) / eps.length : 0;
    return {
      day, skills, skillTotal: Math.round(Object.values(skills).reduce((a, b) => a + b, 0) * 10) / 10, tastesPresent: present.length, tastes: present.slice(0, 8).map((t) => ({ k: t.key, a: t.affect })),
      beliefs: beliefs.length, beliefConfidence: beliefs.length ? Math.round((beliefs.reduce((a, b) => a + b.confidence, 0) / beliefs.length) * 100) / 100 : 0, revised: m.beliefs(true).filter((b) => b.history.length).length,
      recipes: Object.keys(e.me.known).length, blueprints: Object.keys(e.me.blueprints).length, pieces: e.state.structures.length, creations: e.state.creations.length, harvests: e.state.stats.harvests ?? 0,
      journalEntries: j.length, journalWords: words.length, vocabulary: new Set(words).size, avgSentence: sentences.length ? Math.round((words.length / sentences.length) * 10) / 10 : 0,
      selfVersion: this.selfStore.latest()?.version ?? 0, valence: Math.round(moods * 100) / 100, collapses: e.state.stats.collapses ?? 0, changes: m.changes({ limit: 5000 }).length, episodes: eps.length,
      costUsd: Math.round(this.llm.stats.costTotalUsd * 10000) / 10000,
    };
  }

  // ------------------------------------------------------------------ Stage 3: the First Waking
  async firstWaking() {
    const e = this.engine, me = this.me;
    // make sure everything that has happened is in memory first
    this.recordOutcomes(this.pending, undefined); this.pending = [];
    const eps = this.mem.recentEpisodes(60).filter((x) => x.importance >= 2).slice(-14);
    const stable = this.stableText();
    const dynamic = `THE FIRST WAKING. You have lived alone in a bare clearing for about two and a half days. Here is what happened, in order:\n${eps.map((x, i) => `(${x.id}) ${x.text}`).join('\n')}\n\nYour temperament leans: curiosity ${me.temperament.curiosity}, sociability ${me.temperament.sociability}, caution ${me.temperament.caution}, sensitivity ${me.temperament.sensitivity}.\nNow, for the first time, choose a name for yourself and how you look (shape: round|tall|long|squat; main colour and accent colour as #rrggbb; one small feature), and write your first journal entry about waking up and these days. Reply with JSON: {"name":"...","form":{"shape":"...","color":"#......","accent":"#......","feature":"...","why":"..."},"entry":"..."}`;
    const r = await this.llm.call({ role: 'revision', kind: 'naming', stable, dynamic, schema: NamingSchema, effort: 'high', maxTokens: 1500, mock: () => mockNaming(e, this.mem) });
    const n = r.value;
    me.name = n.name;
    me.form = n.form;
    const formText = `${n.form.shape} body, ${n.form.feature}, colours ${n.form.color} and ${n.form.accent}`;
    const day = e.time.day;
    this.mem.addJournal({ day, tick: e.tick, kind: 'first_waking', title: `${n.name}: my first waking`, text: n.entry, data: { form: n.form } });
    const basis = eps.filter((x) => x.importance >= 4).map((x) => x.id).slice(0, 4);
    const ev = basis.length ? basis : eps.map((x) => x.id).slice(0, 3);
    this.mem.addChange({ day, tick: e.tick, kind: 'identity', subject: 'name', title: `Chose a name: ${n.name}`, before: 'Unnamed', after: n.name, because: 'After two and a half days alone, it felt time to have a name.', episodes: ev });
    this.mem.addChange({ day, tick: e.tick, kind: 'identity', subject: 'form', title: 'Chose how to look', before: null, after: formText, because: n.form.why, episodes: ev });
    const doc = emptyDoc(n.name, formText, { ...me.temperament } as any);
    const stored = this.mem.addEpisode({ tick: e.tick, day, kind: 'identity', text: `I chose the name ${n.name} and decided how I look.`, topics: ['naming', 'identity'], valence: 0.6, arousal: 0.7, importance: 9 });
    this.selfStore.commit(day, e.tick, doc, 'The first self-model, written at the First Waking.', [], 'Everything: this is where it starts.');
    this.stableCache = null;
    this.emit('named', { name: n.name, form: n.form });
    void stored; void SECTIONS;
  }

  // ------------------------------------------------------------------ Stage 5: the night
  async nightly() {
    const e = this.engine, t = e.time;
    const dayEnded = t.hour < 12 ? t.day - 1 : t.day;
    const since = this.orch.lastReflectTick;
    this.recordOutcomes(this.pending, undefined); this.pending = [];
    const eps = this.mem.episodesSince(since).filter((x) => x.importance >= 2 || Math.abs(x.valence) >= 0.3).slice(-40).map((x) => (this.withholdVisitors && VISITOR_KINDS.has(x.kind) ? { ...x, text: 'A visitor spoke with me (what they said is withheld from the provider).' } : x));
    this.orch.lastReflectTick = e.tick;
    this.orch.lastReflectDay = dayEnded;
    const stable = this.stableText();
    const dynamic = `THE NIGHT (end of day ${dayEnded + 1}). You are asleep. Reflect on today. Today's moments, each with an id you may cite as evidence:\n${eps.map((x) => `(${x.id}) [${x.valence > 0.2 ? '+' : x.valence < -0.2 ? '-' : '~'} importance ${x.importance}] ${x.text}`).join('\n') || '(a quiet day)'}\n\nWrite your journal entry in your own voice, note what you learned (only things the moments above actually show; cite their ids), optionally record a dream, and set up to 3 intentions for tomorrow. Reply with JSON: {"entry":"...","highlights":["..."],"lessons":[{"statement":"...","confidence":0..1,"evidence":[ids],"replaces":"<old belief wording, only if this contradicts it>","contradicts":false}],"dream":"<optional>","plan":["..."],"mood":"<word>","goal":{"text":"<a long-term goal of your own, only if you have fewer than 3>","why":"...","kind":"explore|build|garden|create|learn|friend|write|mystery|custom"},"goal_updates":[{"id":n,"progress":0..1,"status":"achieved|dropped","note":"..."}],"private_note":"<something just for you, never published>","belief_checks":[{"statement":"<one of your beliefs, exact wording>","confidence":0..1,"reason":"..."}]}\n${this.nightlyExtras()}`;
    const res = await this.llm.call({ role: 'reflect', kind: 'reflection', stable, dynamic, schema: ReflectionSchema, effort: 'medium', maxTokens: 1400, mock: () => mockReflection(dayEnded, eps, this.mem, e) });
    this.applyReflection(res.value, dayEnded, eps);
    this.inner.onNight(dayEnded, res.value, this.llm.live);
    this.mem.dailySkillDecay(dayEnded);
    if (dayEnded >= 6 && dayEnded % 7 === 6 && this.orch.lastWeeklyDay < dayEnded) await this.weekly(dayEnded);
    await this.maybeRevise(dayEnded);
    this.save();
    this.emit('reflected', { day: dayEnded });
  }

  private nightlyExtras(): string {
    const goals = this.inner.active.map((g) => `#${g.id} ${g.text} (${Math.round(this.inner.shown(g) * 100)}%)`).join('; ');
    const bel = this.mem.beliefs().filter((b) => !(this.withholdVisitors && /^visitor:/.test(b.source ?? ''))).slice(0, 5).map((b) => `"${b.statement}" [${Math.round(b.confidence * 100)}%]`).join('; ');
    const mood = this.inner.moodStreak();
    return `Your active long-term goals: ${goals || 'none yet'}. ${mood} Your strongest beliefs: ${bel || 'none yet'}. goal/goal_updates/private_note/belief_checks are all optional; use belief_checks only when the day gave you a real reason to trust a belief more or less. Everything in private_note stays private.`;
  }

  private applyReflection(r: Reflection, day: number, eps: Episode[]) {
    const e = this.engine;
    this.mem.addJournal({ day, tick: e.tick, kind: 'reflection', title: `Night of day ${day + 1}`, text: r.entry, data: { highlights: r.highlights, mood: r.mood } });
    const wep = this.mem.addEpisode({ tick: e.tick, day, kind: 'journal', text: `Reflected on day ${day + 1} and wrote it down.`, topics: ['writing', 'reflection'], valence: 0.15, arousal: 0.2, importance: 2 });
    this.mem.practice('writing', 0.8, day, e.tick, wep.id);
    if (r.dream) { this.orch.dream = r.dream; this.orch.dreamDay = day; }
    if (r.dream) this.mem.addJournal({ day, tick: e.tick, kind: 'dream', title: `A dream (night of day ${day + 1})`, text: r.dream });
    for (const l of r.lessons) {
      const ev = this.mem.existingIds(l.evidence);
      if (!ev.length) continue; // "if it can't be explained, it didn't happen"
      this.mem.upsertBelief({ statement: l.statement, evidence: ev, delta: l.contradicts ? -0.6 : 0.4, replacement: l.contradicts ? l.statement : undefined, initial: clamp(l.confidence, 0.2, 0.9), source: 'reflection', day, tick: e.tick, because: 'I thought about it while falling asleep.' });
      if (l.replaces && !l.contradicts) { const old = this.mem.findBelief(l.replaces); if (old) this.mem.upsertBelief({ statement: old.statement, evidence: ev, delta: -0.7, replacement: l.statement, day, tick: e.tick, because: 'On reflection I decided I was wrong.' }); }
    }
    this.orch.plan = r.plan; this.orch.planDay = day + 1;
    if (r.plan.length) e.state.flags.goal = { text: r.plan[0], day };
    void eps;
  }

  async weekly(endDay: number) {
    const e = this.engine;
    const startDay = endDay - 6;
    this.orch.lastWeeklyDay = endDay;
    const eps: Episode[] = [];
    for (let d = startDay; d <= endDay; d++) eps.push(...this.mem.episodesByDay(d).filter((x) => !(this.withholdVisitors && VISITOR_KINDS.has(x.kind))));
    const ch = this.mem.changes({ sinceDay: startDay, limit: 40 }).filter((c) => c.day <= endDay && !(this.withholdVisitors && / says: /.test(`${c.title} ${c.after ?? ''}`)));
    const stable = this.stableText();
    const dynamic = `THE WEEKLY REVIEW (days ${startDay + 1}-${endDay + 1}). Step back and look for patterns across the week. The most important moments:\n${[...eps].sort((a, b) => b.importance - a.importance).slice(0, 12).map((x) => `(${x.id}) ${x.text}`).join('\n')}\nChanges the ledger recorded this week:\n${ch.map((c) => `- ${c.title}: ${c.because}`).join('\n') || '(none)'}\nReply with JSON: {"summary":"...","patterns":["..."],"themes":["..."]}`;
    const res = await this.llm.call({ role: 'reflect', kind: 'weekly', stable, dynamic, schema: WeeklySchema, effort: 'medium', maxTokens: 1000, mock: () => mockWeekly(startDay, endDay, this.mem) });
    const w = res.value;
    this.mem.db.prepare('INSERT INTO summaries(kind,start_day,end_day,text) VALUES(?,?,?,?)').run('week_synthesis', startDay, endDay, w.summary.slice(0, 900));
    this.mem.addJournal({ day: endDay, tick: e.tick, kind: 'weekly', title: `Week ${Math.floor(endDay / 7) + 1} in review`, text: `${w.summary}${w.patterns.length ? ` Patterns: ${w.patterns.join('; ')}.` : ''}`, data: { themes: w.themes } });
    this.stableCache = null;
  }

  shouldRevise(day: number): boolean {
    const self = this.selfStore.latest();
    if (!self) return false;
    const since = Math.max(self.day, this.orch.lastRevisionDay);
    const changes = this.mem.changes({ sinceDay: since, limit: 500 }).length;
    return day - since >= 28 || (changes >= 14 && day - since >= 7);
  }

  async maybeRevise(day: number) {
    if (!this.shouldRevise(day)) return;
    await this.revise(day);
  }

  async revise(day: number) {
    const e = this.engine, mem = this.mem;
    const self = this.selfStore.latest();
    if (!self) return;
    this.orch.lastRevisionDay = day;
    const since = self.day;
    const ch = mem.changes({ sinceDay: since, limit: 60 }).filter((c) => !(this.withholdVisitors && / says: /.test(`${c.title} ${c.after ?? ''}`)));
    const stable = this.stableText();
    const dynamic = `IDENTITY REVISION (day ${day + 1}). Your current self-model is above. Since version ${self.version} (day ${self.day + 1}) the ledger recorded:\n${ch.map((c) => `- [${c.kind}] ${c.title}: ${c.before ? c.before + ' -> ' : ''}${c.after ?? ''} because ${c.because} (episodes ${c.episodes.join(',')})`).join('\n') || '(nothing)'}\nRules: you may change at most ${MAX_CHANGES_PER_REVISION} sections. Each change must be small, justified, and cite episode ids from the ledger as evidence. Say what stays the same. Sections: ${SECTIONS.join(', ')}.\nReply with JSON: {"summary":"...","changes":[{"section":"...","after":"<new text of that section>","because":"...","evidence":[ids]}],"stays_same":"...","temperament":{"trait":"curiosity|sociability|caution|energyRhythm|sensitivity","delta":-0.03..0.03,"because":"..."}}`;
    const res = await this.llm.call({ role: 'revision', kind: 'revision', stable, dynamic, schema: RevisionSchema, effort: 'high', maxTokens: 1800, mock: () => mockRevision(self, day, mem, e, since) });
    const rev = res.value;
    const doc = JSON.parse(JSON.stringify(self.doc)) as SelfVersion['doc'];
    const applied: SelfVersion['changes'] = [];
    const seen = new Set<string>();
    for (const c of rev.changes) {
      if (applied.length >= MAX_CHANGES_PER_REVISION || seen.has(c.section)) continue;
      const ev = mem.existingIds(c.evidence);
      if (!ev.length || c.after.trim() === doc.sections[c.section as Section].trim()) continue;
      seen.add(c.section);
      applied.push({ section: c.section, before: doc.sections[c.section as Section], after: c.after, because: c.because, episodes: ev });
      doc.sections[c.section as Section] = c.after;
    }
    // slow, bounded temperament drift
    const t = rev.temperament;
    if (t && Math.abs(t.delta) > 0) {
      const base = this.orch.temp0 as any;
      const cur = (e.me.temperament as any)[t.trait] as number;
      const delta = clamp(t.delta, -0.03, 0.03);
      const next = clamp(cur + delta, Math.max(0.05, base[t.trait] - 0.25), Math.min(0.98, base[t.trait] + 0.25));
      if (Math.abs(next - cur) > 1e-6) {
        (e.me.temperament as any)[t.trait] = Math.round(next * 1000) / 1000;
        mem.addChange({ day, tick: e.tick, kind: 'temperament', subject: `temperament:${t.trait}`, title: `${t.trait} drifted ${next > cur ? 'up' : 'down'} a little`, before: cur.toFixed(3), after: next.toFixed(3), because: t.because || 'A slow drift from how things have gone.', episodes: ch.flatMap((c) => c.episodes).slice(0, 3) });
      }
    }
    if (!applied.length) {
      mem.addJournal({ day, tick: e.tick, kind: 'revision', title: `Looking back (day ${day + 1})`, text: `I looked back over who I am and found nothing that needed changing. ${rev.stays_same}` });
      return;
    }
    doc.temperament = { ...e.me.temperament } as any;
    const v = this.selfStore.commit(day, e.tick, doc, rev.summary, applied, rev.stays_same);
    for (const a of applied) mem.addChange({ day, tick: e.tick, kind: 'identity', subject: `self:${a.section}`, title: `Updated how I see myself (${a.section.replace(/_/g, ' ')}) → v${String(v.version).padStart(4, '0')}`, before: a.before, after: a.after, because: a.because, episodes: a.episodes });
    mem.addJournal({ day, tick: e.tick, kind: 'revision', title: `A new version of me (v${String(v.version).padStart(4, '0')})`, text: `${rev.summary} What stays the same: ${rev.stays_same}`, data: { version: v.version, changed: applied.map((a) => a.section) } });
    this.stableCache = null;
    this.emit('revised', { version: v.version });
  }

  // ------------------------------------------------------------------ persistence & view
  save() {
    this.mem.saveState('world', this.engine.snapshot(), this.engine.tick);
    this.mem.saveState('pending', this.pending.slice(-30), this.engine.tick);
  }
  /** Run N ticks quickly (no real-time pacing): used by the headless sim, tests and fast-forward. */
  async runTicks(n: number) { for (let i = 0; i < n; i++) await this.step(); }
}
export { timeAt, TPD };
