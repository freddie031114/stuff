import fs from 'node:fs';
import path from 'node:path';
import type { CharacterLive, CharacterProfile, EventKind, GameTime, LocationDef, TownEvent, Vec2 } from '@town/shared';
import { ROOT, type Config } from '../config.js';
import type { TownDb } from '../db/db.js';
import { MemoryStore, heuristicImportance, type Memory, type MemoryType } from '../agent/memory.js';
import type { LLMService } from '../llm/provider.js';
import { Rng } from '../util/rng.js';
import { Clock } from '../world/clock.js';
import { buildTownMap, dist, isOpen, locationAt, type TownMap } from '../world/map.js';
import { newCharacterState, STATE_VERSION, type CharacterState, type WorldState } from './state.js';
import type { RelTable } from '../agent/relationships.js';
import type { Conversation, Fact, KnowledgeEntry, WorldItem } from './types2.js';

export interface TickBuffer {
  events: TownEvent[];
  arrivals: string[];
}

export interface TimelineEntry {
  id: number;
  tick: number;
  day: number;
  time: string;
  kind: string;
  title: string;
  text: string;
  actors: string[];
}

export interface ExtraState {
  timeline: TimelineEntry[];
  rels: RelTable;
  convos: Record<number, Conversation>;
  facts: Record<number, Fact>;
  knowledge: Record<string, Record<number, KnowledgeEntry>>;
  nextFactId: number;
  items: WorldItem[];
  nextItemId: number;
  prices: Record<string, number>;
  flags: Record<string, any>;
}

export type FullState = WorldState & ExtraState;

export class World {
  readonly map: TownMap = buildTownMap();
  clock: Clock;
  rng: Rng;
  state: FullState;
  memories = new MemoryStore();
  recentEvents: TownEvent[] = [];
  /** all non-move events of the current in-memory session (used for digests when there is no database) */
  dayLog: TownEvent[] = [];
  buf: TickBuffer = { events: [], arrivals: [] };
  private pendingEvents: TownEvent[] = [];
  time: GameTime;
  paused = false;
  /** extra hooks set by the engine (e.g. broadcasting) */
  onEvent?: (e: TownEvent) => void;
  onObjectUsed?: (c: CharacterState, obj: import('@town/shared').ObjectDef) => void;
  onOffering?: (c: CharacterState, itemId: number) => void;
  /** runtime-only: normalised recent spoken lines per character (keeps the mock from repeating itself) */
  recentSaid = new Map<string, string[]>();
  pendingConvos: Array<{ a: string; b: string; opener?: string }> = [];

  /** Reserve two characters for a conversation that will be generated at the end of the decision phase. */
  queueConversation(aId: string, bId: string, opener?: string) {
    const a = this.state.chars[aId];
    const b = this.state.chars[bId];
    const rel = this.state.rels[`${aId}>${bId}`];
    if (rel && rel.lastTick > 0 && this.state.tick - rel.lastTick < 6) return; // they only just finished talking
    if (!a || !b || a.convoId !== null || b.convoId !== null || b.status === 'sleeping' || a.status === 'sleeping') return;
    a.convoId = -1;
    b.convoId = -1;
    a.status = 'talking';
    b.status = 'talking';
    a.path = [];
    b.path = [];
    a.dest = null;
    b.dest = null;
    a.busyUntil = Number.MAX_SAFE_INTEGER;
    b.busyUntil = Number.MAX_SAFE_INTEGER;
    this.pendingConvos.push({ a: aId, b: bId, opener });
  }

  addTimeline(kind: string, title: string, text: string, actors: string[] = []) {
    const t = this.state.timeline;
    t.push({ id: this.state.nextEventId + t.length, tick: this.state.tick, day: this.time.day, time: this.time.label, kind, title, text, actors });
    if (t.length > 500) t.shift();
  }

  constructor(
    public cfg: Config,
    public db: TownDb | null,
    public llm: LLMService,
    state: FullState,
  ) {
    this.state = state;
    this.clock = new Clock(cfg.tickGameMinutes, state.tick);
    this.rng = new Rng(state.rng);
    this.time = this.clock.at(state.tick);
  }

  // ------------------------------------------------------------------ factory
  static loadProfiles(): CharacterProfile[] {
    const file = path.join(ROOT, 'server/data/characters.json');
    return JSON.parse(fs.readFileSync(file, 'utf8')) as CharacterProfile[];
  }

  static freshState(cfg: Config, map: TownMap, profiles: CharacterProfile[]): FullState {
    const chars: Record<string, CharacterState> = {};
    for (const p of profiles) {
      const home = map.locById.get(p.home)!;
      const pos = home.anchors.home ?? home.entrance;
      chars[p.id] = newCharacterState(p, pos);
      chars[p.id].locationId = p.home;
    }
    return {
      version: STATE_VERSION,
      tick: 0,
      rng: cfg.seed >>> 0,
      chars,
      charOrder: profiles.map((p) => p.id),
      nextEventId: 1,
      nextMemoryId: 1,
      nextConvoId: 1,
      weather: { kind: 'clear', since: 0, until: 0 },
      stats: { decisions: 0, llmDecisionCalls: 0, busySkips: 0, validationErrors: 0, fallbacks: 0, ticksRun: 0 },
      timeline: [],
      rels: {},
      convos: {},
      facts: {},
      knowledge: {},
      nextFactId: 1,
      items: [],
      nextItemId: 1,
      prices: {},
      flags: {},
    };
  }

  static create(cfg: Config, db: TownDb | null, llm: LLMService): World {
    const map = buildTownMap();
    const saved = db?.loadState<FullState>('world') ?? null;
    let state: FullState;
    if (saved && saved.version === STATE_VERSION) {
      const fresh = World.freshState(cfg, map, World.loadProfiles());
      state = { ...fresh, ...saved };
      state.stats = { ...fresh.stats, ...saved.stats };
      for (const id of Object.keys(state.chars)) {
        const dflt = newCharacterState(state.chars[id].profile, { x: 0, y: 0 });
        state.chars[id] = { ...dflt, ...state.chars[id] };
      }
    } else {
      state = World.freshState(cfg, map, World.loadProfiles());
    }
    const w = new World(cfg, db, llm, state);
    if (db) {
      w.memories.loadAll(db);
      w.memories.nextId = Math.max(w.memories.nextId, state.nextMemoryId || 1);
      const ev = db.db.prepare('SELECT * FROM events ORDER BY id DESC LIMIT 400').all() as any[];
      w.recentEvents = ev.reverse().map((r) => ({ id: r.id, tick: r.tick, day: r.day, time: r.time, kind: r.kind, actors: JSON.parse(r.actors), place: r.place ?? undefined, text: r.text, importance: r.importance }));
    }
    return w;
  }

  // ------------------------------------------------------------------ accessors
  get chars(): CharacterState[] {
    return this.state.charOrder.map((id) => this.state.chars[id]);
  }
  char(id: string): CharacterState | undefined {
    return this.state.chars[id];
  }
  name(id: string): string {
    return this.state.chars[id]?.profile.name ?? id;
  }
  loc(id: string | null | undefined): LocationDef | undefined {
    return id ? this.map.locById.get(id) : undefined;
  }
  locName(id: string | null | undefined): string {
    const l = this.loc(id);
    if (!l) return 'outside';
    if (l.kind === 'house') {
      const owner = this.chars.find((c) => c.profile.home === l.id);
      return owner ? `${owner.profile.name}'s house` : l.name;
    }
    return l.name;
  }
  /** "at the Cafe", "at Fenn's house", "outside" */
  at(id: string | null | undefined): string {
    const l = this.loc(id);
    if (!l) return 'outside';
    return l.kind === 'house' ? `at ${this.locName(id)}` : `at the ${this.locName(id)}`;
  }
  /** Is the tile inside a house that isn't this character's? */
  isPrivateTileFor(c: CharacterState, x: number, y: number): boolean {
    const l = this.locationOf(x, y);
    return !!l && l.kind === 'house' && l.id !== c.profile.home;
  }
  locationOf(x: number, y: number): LocationDef | null {
    return locationAt(this.map, x, y);
  }
  /** Is the location open to this character right now? */
  canEnter(c: CharacterState, loc: LocationDef): boolean {
    if (loc.kind === 'house') return c.profile.home === loc.id;
    if (c.profile.job?.location === loc.id) return true;
    return this.isOpenNow(loc);
  }
  isOpenNow(loc: LocationDef): boolean {
    const forced = (this.state.flags.forceOpen as Record<string, number> | undefined)?.[loc.id];
    if (forced && forced > this.state.tick) return true;
    return isOpen(loc, this.time.hour, this.time.weekday);
  }
  distance(a: CharacterState, b: CharacterState): number {
    return dist(a, b);
  }
  /** Can two characters perceive each other? Walls block sight: both outdoors, or inside the same building. */
  canSee(a: { x: number; y: number }, b: { x: number; y: number }): boolean {
    const la = this.locationOf(a.x, a.y);
    const lb = this.locationOf(b.x, b.y);
    const ia = la?.building ? la.id : null;
    const ib = lb?.building ? lb.id : null;
    if (ia || ib) return ia === ib;
    return true;
  }
  nearbyChars(c: CharacterState, radius: number): CharacterState[] {
    return this.chars.filter((o) => o.id !== c.id && dist(o, c) <= radius && this.canSee(o, c));
  }

  // ------------------------------------------------------------------ logging
  log(kind: EventKind, text: string, opts: { actors?: string[]; place?: string; importance?: number } = {}): TownEvent {
    const e: TownEvent = {
      id: this.state.nextEventId++,
      tick: this.state.tick,
      day: this.time.day,
      time: this.time.label,
      kind,
      actors: opts.actors ?? [],
      place: opts.place,
      text,
      importance: opts.importance ?? 3,
    };
    this.recentEvents.push(e);
    if (e.kind !== 'move') {
      this.dayLog.push(e);
      if (this.dayLog.length > 6000) this.dayLog.splice(0, 1500);
    }
    if (this.recentEvents.length > 400) this.recentEvents.shift();
    this.pendingEvents.push(e);
    this.buf.events.push(e);
    this.onEvent?.(e);
    return e;
  }

  remember(
    charId: string,
    text: string,
    opts: { type?: MemoryType; importance?: number; people?: string[]; place?: string; sources?: number[] } = {},
  ): Memory {
    const c = this.state.chars[charId];
    const type = opts.type ?? 'observation';
    const base = type === 'conversation' ? 3.5 : type === 'whisper' ? 6 : type === 'reflection' ? 6 : 2;
    const imp = opts.importance ?? heuristicImportance(text, base, opts.people?.length ?? 0);
    const m = this.memories.add({ charId, tick: this.state.tick, type, text, importance: imp, people: opts.people ?? [], place: opts.place, sources: opts.sources });
    if (c && type !== 'reflection' && type !== 'summary' && type !== 'plan') c.importanceAccum += imp;
    return m;
  }

  // ------------------------------------------------------------------ persistence
  persist() {
    this.state.rng = this.rng.state;
    this.state.nextMemoryId = this.memories.nextId;
    if (!this.db) {
      this.pendingEvents = [];
      this.memories.flush(null);
      return;
    }
    const db = this.db;
    db.transaction(() => {
      if (this.pendingEvents.length) {
        const ins = db.db.prepare('INSERT OR REPLACE INTO events(id,tick,day,time,kind,actors,place,text,importance) VALUES(?,?,?,?,?,?,?,?,?)');
        for (const e of this.pendingEvents) ins.run(e.id, e.tick, e.day, e.time, e.kind, JSON.stringify(e.actors), e.place ?? null, e.text, e.importance);
        this.pendingEvents = [];
      }
      this.memories.flush(db);
      db.saveState('world', this.state, this.state.tick);
    });
  }

  // ------------------------------------------------------------------ view helpers
  live(c: CharacterState, route: Vec2[]): CharacterLive {
    return {
      id: c.id,
      name: c.profile.name,
      x: c.x,
      y: c.y,
      route,
      status: c.status,
      action: c.action,
      mood: c.mood,
      locationId: c.locationId,
      speech: c.speech && c.speech.tick === this.state.tick ? { text: c.speech.text, to: c.speech.to, thought: c.speech.thought } : null,
    };
  }
}
