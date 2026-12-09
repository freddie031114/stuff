import type { CharacterLive, CharacterProfile, GameTime, MoodInfo, Needs, Status, TownEvent } from './types';

export interface ItemView {
  id: number;
  kind: 'offering' | 'creation';
  name: string;
  desc: string;
  locId: string;
  x: number;
  y: number;
  creator: string | null;
  claimedBy: string | null;
  sub?: string;
}

export interface LocationView {
  id: string;
  name: string;
  kind: string;
  open: boolean;
  occupants: string[];
}

export interface CalendarEntry {
  id: string;
  title: string;
  placeId: string;
  startHour: number;
  endHour: number;
  weekday: number | null;
  active: boolean;
}

export interface Snapshot {
  tick: number;
  time: GameTime;
  weather: string;
  tickMs: number;
  minutesPerTick: number;
  paused: boolean;
  speed: number;
  chars: CharacterLive[];
  homes: Record<string, string>;
  locations: LocationView[];
  items: ItemView[];
  visitors: number;
  calendar: CalendarEntry[];
  events: TownEvent[];
  provider: string;
}

export interface TickMessage {
  type: 'tick';
  tick: number;
  time: GameTime;
  weather: string;
  tickMs: number;
  paused: boolean;
  speed: number;
  chars: CharacterLive[];
  events: TownEvent[];
  items?: ItemView[];
  locations?: LocationView[];
}

export type ServerMessage =
  | { type: 'hello'; snapshot: Snapshot }
  | TickMessage
  | { type: 'visitors'; n: number }
  | { type: 'reset' }
  | { type: 'pong' };

export type ClientMessage = { type: 'ping' } | { type: 'subscribe'; since?: number };

export interface RelationshipView {
  id: string;
  name: string;
  affinity: number;
  trust: number;
  familiarity: number;
  note: string;
  label: string;
}

export interface MemoryView {
  id: number;
  tick: number;
  time: string;
  type: string;
  text: string;
  importance: number;
}

export interface CharacterDetail {
  profile: Omit<CharacterProfile, 'secret'> & { secret: string | null };
  state: {
    x: number;
    y: number;
    status: Status;
    action: string;
    mood: MoodInfo;
    needs: Needs;
    coins: number;
    inventory: Record<string, number>;
    locationId: string | null;
    locationName: string;
  };
  plan: Array<{ hour: number; activity: string; place: string; placeName: string }>;
  relationships: RelationshipView[];
  memories: MemoryView[];
  reflections: MemoryView[];
  prefs: { places: Array<[string, number]>; objects: Array<[string, number]>; topics: Array<[string, number]> };
  knows: Array<{ id: number; text: string; from: string | null; about: string | null; tick: number }>;
  diary: Array<{ day: number; text: string }>;
  goals: { short: string[]; long: string[] };
  goalStates: GoalView[];
  projects: ProjectView[];
  creations: Array<{ id: number; name: string; desc: string; locId: string; sub?: string }>;
}

export interface GoalView {
  text: string;
  term: 'short' | 'long';
  progress: number;
  status: 'active' | 'achieved';
  achievedDay: number | null;
}

export interface ProjectView {
  id: string;
  title: string;
  members: string[];
  place: string;
  progress: number;
  status: 'active' | 'done';
  startedDay: number;
  doneDay: number | null;
}

export interface EconomyView {
  prices: Record<'cafe' | 'market', Array<{ id: string; name: string; price: number }>>;
  basePrices: Record<'cafe' | 'market', Record<string, number>>;
  multipliers: { cafe: number; market: number };
  wealth: Array<{ id: string; name: string; coins: number }>;
  total: number;
  days: Array<{ day: number; in: number; out: number; volume: number; sales: Record<string, number> }>;
  cheats: number;
  caught: number;
  marketDay: boolean;
}

export interface NewspaperStory {
  title: string;
  body: string;
  tag: string;
}

export interface Newspaper {
  day: number;
  dateLabel: string;
  headline: string;
  tagline: string;
  stories: NewspaperStory[];
  weatherNote: string;
}

export interface TimelineView {
  id: number;
  tick: number;
  day: number;
  time: string;
  kind: string;
  title: string;
  text: string;
  actors: string[];
}

export interface GraphView {
  nodes: Array<{ id: string; name: string; color: string; mood: string }>;
  edges: Array<{ from: string; to: string; affinity: number; trust: number; familiarity: number }>;
}

export interface StatsView {
  tick: number;
  time: GameTime;
  provider: string;
  llm: {
    callsTotal: number;
    callsToday: number;
    mockCalls: number;
    realCalls: number;
    byKind: Record<string, number>;
    costUsd: number;
    tokensIn: number;
    tokensOut: number;
    validationErrors: number;
    apiErrors: number;
    fallbacks: number;
    capHit: boolean;
    dailyCap: number;
    lastError: string | null;
  };
  sim: {
    ticksRun: number;
    decisions: number;
    llmDecisionCalls: number;
    busySkips: number;
    llmCallRate: number;
    tickMs: number;
    realTickMs: number;
    avgTickDurationMs: number;
    errors: number;
    lastError: string | null;
    memories: number;
    characters: number;
    uptimeSec: number;
    visitors: number;
    paused: boolean;
    speed: number;
  };
}
