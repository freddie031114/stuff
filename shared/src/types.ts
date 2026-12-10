// Shared types between server and client.

export interface Vec2 {
  x: number;
  y: number;
}
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const TILE = {
  GRASS: 0,
  ROAD: 1,
  PLAZA: 2,
  FLOOR: 3,
  WATER: 4,
  WALL: 5,
  DOOR: 6,
  GARDEN: 7,
  SHORE: 8,
} as const;
export type TileCode = (typeof TILE)[keyof typeof TILE];

export type LocationKind = 'cafe' | 'park' | 'library' | 'market' | 'workshop' | 'square' | 'house' | 'pond' | 'well' | 'orchard';

export type ObjectKind =
  | 'bench'
  | 'counter'
  | 'bookshelf'
  | 'anvil'
  | 'table'
  | 'bed'
  | 'well'
  | 'fountain'
  | 'stall'
  | 'stage'
  | 'desk'
  | 'workbench'
  | 'chair'
  | 'flowerbed'
  | 'noticeboard'
  | 'pond'
  | 'dock'
  | 'swing'
  | 'picnic'
  | 'stove'
  | 'forge'
  | 'rack'
  | 'shelf'
  | 'catalog'
  | 'armchair'
  | 'chest'
  | 'appletree';

export interface ObjectDef {
  id: string;
  kind: ObjectKind;
  name: string;
  locationId: string;
  x: number;
  y: number;
  w: number;
  h: number;
  solid: boolean;
}

export interface Hours {
  open: number; // game hour 0-24
  close: number;
  closedDays?: number[]; // 0 = Monday ... 6 = Sunday
}

export interface LocationDef {
  id: string;
  name: string;
  kind: LocationKind;
  bounds: Rect;
  building: boolean;
  door?: Vec2;
  /** Walkable tile just outside (or at the heart of) the location. */
  entrance: Vec2;
  /** Named standing spots (work, visit, …). */
  anchors: Record<string, Vec2>;
  hours?: Hours;
  color: string;
  sign?: string;
}

export type DecorationKind = 'tree' | 'pine' | 'bush' | 'flower' | 'lamp' | 'rock' | 'fence' | 'crate' | 'barrel' | 'reeds' | 'mushroom';
export interface Decoration {
  kind: DecorationKind;
  x: number;
  y: number;
  variant: number;
  rot: number;
}

export interface MapData {
  width: number;
  height: number;
  tiles: number[];
  locations: LocationDef[];
  objects: ObjectDef[];
  decorations: Decoration[];
}

// ---------------------------------------------------------------------------
// Clock

export interface GameTime {
  tick: number;
  day: number; // 0-based
  weekday: number; // 0 = Monday
  weekdayName: string;
  hour: number;
  minute: number;
  minuteOfDay: number;
  label: string; // "Mon 07:30"
  daylight: number; // 0 (night) … 1 (day)
  season: Season;
  /** 0-based day within the 28-day year (seven days per season) */
  dayOfYear: number;
}

export type Season = 'spring' | 'summer' | 'autumn' | 'winter';
export const SEASONS: Season[] = ['spring', 'summer', 'autumn', 'winter'];
export const DAYS_PER_SEASON = 7;
export function seasonOfDay(day: number): Season {
  return SEASONS[Math.floor((((day % 28) + 28) % 28) / DAYS_PER_SEASON)];
}

// ---------------------------------------------------------------------------
// Characters

export interface Appearance {
  skin: string;
  hair: string;
  hairStyle: 'short' | 'long' | 'bun' | 'spiky' | 'cap' | 'curly' | 'bald' | 'braid' | 'wisp';
  outfit: string;
  outfit2: string;
  accessory?: 'glasses' | 'apron' | 'scarf' | 'goggles' | 'hat' | 'shawl' | 'bag' | 'beard' | 'bow' | 'cane';
  height: number; // 0.8 – 1.15 scale
  build: number; // 0.9 – 1.2 width scale
}

export interface JobDef {
  title: string;
  location: string;
  start: number;
  end: number;
  wage: number; // coins per game-hour
}

export interface CharacterProfile {
  id: string;
  name: string;
  age: number;
  /** e.g. "Autumn 4" (filled in for the character detail view) */
  birthday?: string;
  pronouns: string;
  appearance: Appearance;
  personality: string;
  traits: string[];
  backstory: string;
  job: JobDef | null;
  goals: { short: string[]; long: string[] };
  quirks: string[];
  speechStyle: string;
  home: string;
  secret: { text: string; shame: number; confession: string };
  catchphrases: string[];
}

export type Status = 'idle' | 'walking' | 'working' | 'sleeping' | 'eating' | 'talking' | 'using' | 'thinking';

export interface Needs {
  energy: number;
  hunger: number; // 100 = full, 0 = starving
  social: number;
  fun: number;
  purpose: number;
}

export interface MoodInfo {
  word: string;
  emoji: string;
  valence: number; // -1 … 1
}

export interface CharacterLive {
  id: string;
  name: string;
  x: number;
  y: number;
  /** Tiles walked this tick, in order (for client interpolation). */
  route: Vec2[];
  status: Status;
  action: string;
  mood: MoodInfo;
  locationId: string | null;
  carrying?: string | null;
  speech?: { text: string; to?: string; thought?: boolean } | null;
}

export type EventKind =
  | 'move'
  | 'say'
  | 'action'
  | 'conversation'
  | 'gossip'
  | 'secret'
  | 'mood'
  | 'relationship'
  | 'reflection'
  | 'plan'
  | 'economy'
  | 'world'
  | 'visitor'
  | 'craft'
  | 'goal'
  | 'arrival'
  | 'calendar'
  | 'think'
  | 'story'
  | 'system';

export interface TownEvent {
  id: number;
  tick: number;
  day: number;
  time: string;
  kind: EventKind;
  actors: string[];
  place?: string;
  text: string;
  importance: number;
}
