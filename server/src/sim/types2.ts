export interface ConvoLine {
  speaker: string;
  text: string;
}

export interface Conversation {
  id: number;
  participants: string[];
  lines: ConvoLine[];
  cursor: number;
  startedTick: number;
  place: string | null;
  topic: string;
  summary: string;
  outcome: Array<{ id: string; memory: string; importance: number; affinityDelta: number; trustDelta: number; note: string; mood: number }>;
  shared: Array<{ from: string; factId: number; retold?: string }>;
  revealed: Array<{ owner: string; to: string[] }>;
}

export type FactKind = 'gossip' | 'secret' | 'news' | 'event';

export interface Fact {
  id: number;
  parentId: number | null;
  kind: FactKind;
  /** whom the fact is about */
  subject: string | null;
  text: string;
  origin: string;
  tick: number;
  /** how true it still is (mutations lower it) */
  truth: number;
}

export interface KnowledgeEntry {
  tick: number;
  from: string | null;
  /** the character's own version of the fact (may differ from canonical) */
  factId: number;
}

export interface WorldItem {
  id: number;
  kind: 'offering' | 'creation';
  name: string;
  desc: string;
  locId: string;
  x: number;
  y: number;
  creator: string | null;
  tick: number;
  claimedBy: string | null;
  /** sub-kind (e.g. 'flower', 'book') */
  sub?: string;
}
