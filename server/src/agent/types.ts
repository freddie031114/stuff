import type { GameTime, MoodInfo, Needs, Status, Vec2 } from '@town/shared';

export const ACTION_KINDS = ['move_to', 'say', 'use_object', 'work', 'sleep', 'eat', 'wander', 'think', 'start_conversation', 'give_item'] as const;
export type ActionKind = (typeof ACTION_KINDS)[number];

export interface Action {
  action: ActionKind;
  /** location id, object id, or character id depending on action */
  target?: string;
  text?: string;
  item?: string;
  thought?: string;
  reason?: string;
}

export interface PlanStep {
  hour: number;
  activity: string;
  place: string;
}

export interface Destination {
  x: number;
  y: number;
  locId: string | null;
  objId?: string;
  then?: 'work' | 'sleep' | 'eat' | 'use' | 'converse' | 'idle';
  label: string;
  targetChar?: string;
}

export interface NearbyPerson {
  id: string;
  name: string;
  distance: number;
  status: Status;
  doing: string;
  talking: boolean;
  affinity: number | null;
  trust: number | null;
  familiarity: number | null;
  note: string | null;
  /** ticks since we last had a meaningful exchange (null = never) */
  sinceTalk?: number | null;
}

export interface PlaceInfo {
  id: string;
  name: string;
  kind: string;
  open: boolean;
  /** Place is a house that isn't this character's */
  private: boolean;
}

export interface DecisionContext {
  self: {
    id: string;
    name: string;
    needs: Needs;
    mood: MoodInfo;
    coins: number;
    inventory: Record<string, number>;
    locationId: string | null;
    locationName: string;
    x: number;
    y: number;
    homeId: string;
    jobPlace: string | null;
    jobOnDuty: boolean;
    jobStart: number | null;
    status: Status;
  };
  time: GameTime;
  weather: string;
  places: PlaceInfo[];
  nearby: NearbyPerson[];
  nearbyObjects: Array<{ id: string; name: string; kind: string }>;
  memories: string[];
  plan: PlanStep | null;
  calendar: string[];
  perceptions: string[];
  whispers: string[];
  likedPlaces: string[];
  dislikedPlaces: string[];
  offerings: Array<{ id: string; item: string; place: string }>;
  sharableGossip: number;
  goals: string[];
  /** recently said lines, used to avoid repetition */
  recentActions: string[];
  recentTargets: string[];
}

export type { Vec2 };
