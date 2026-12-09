import type { CharacterProfile, MoodInfo, Needs, Status, Vec2 } from '@town/shared';
import type { Destination, PlanStep } from '../agent/types.js';

export interface PrefTable {
  places: Record<string, number>;
  objects: Record<string, number>;
  topics: Record<string, number>;
}

export interface CharacterState {
  id: string;
  profile: CharacterProfile;
  x: number;
  y: number;
  status: Status;
  action: string;
  path: Vec2[];
  dest: Destination | null;
  busyUntil: number;
  speed: number;
  needs: Needs;
  mood: MoodInfo;
  moodResidue: number;
  coins: number;
  inventory: Record<string, number>;
  plan: PlanStep[];
  planDay: number;
  planDirty: boolean;
  prefs: PrefTable;
  locationId: string | null;
  convoId: number | null;
  speech: { text: string; to?: string; thought?: boolean; tick: number } | null;
  importanceAccum: number;
  lastReflectTick: number;
  lastDecisionTick: number;
  pendingWhispers: string[];
  recentActions: string[];
  arrivedTick: number;
  /** tick the character last woke / last ate etc. */
  lastAteTick: number;
  workTicksToday: number;
  wageAcc: number;
  recentTargets: string[];
  seen: Record<string, number>;
}

export interface WorldState {
  version: number;
  tick: number;
  rng: number;
  chars: Record<string, CharacterState>;
  charOrder: string[];
  nextEventId: number;
  nextMemoryId: number;
  nextConvoId: number;
  weather: { kind: string; since: number; until: number };
  stats: {
    decisions: number;
    llmDecisionCalls: number;
    busySkips: number;
    validationErrors: number;
    fallbacks: number;
    ticksRun: number;
  };
}

export const STATE_VERSION = 1;

export function defaultNeeds(): Needs {
  return { energy: 85, hunger: 70, social: 60, fun: 60, purpose: 60 };
}

export function newCharacterState(profile: CharacterProfile, pos: Vec2): CharacterState {
  return {
    id: profile.id,
    profile,
    x: pos.x,
    y: pos.y,
    status: 'idle',
    action: 'waking up',
    path: [],
    dest: null,
    busyUntil: 0,
    speed: profile.id === 'pip' ? 4 : profile.id === 'bea' ? 2 : 3,
    needs: defaultNeeds(),
    mood: { word: 'content', emoji: '🙂', valence: 0.2 },
    moodResidue: 0,
    coins: 40,
    inventory: {},
    plan: [],
    planDay: -1,
    planDirty: false,
    prefs: { places: {}, objects: {}, topics: {} },
    locationId: null,
    convoId: null,
    speech: null,
    importanceAccum: 0,
    lastReflectTick: 0,
    lastDecisionTick: -999,
    pendingWhispers: [],
    recentActions: [],
    arrivedTick: 0,
    lastAteTick: 0,
    workTicksToday: 0,
    wageAcc: 0,
    recentTargets: [],
    seen: {},
  };
}
