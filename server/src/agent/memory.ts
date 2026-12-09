import type { TownDb } from '../db/db.js';
import { tokenize } from '../util/text.js';

export type MemoryType = 'observation' | 'conversation' | 'reflection' | 'plan' | 'thought' | 'summary' | 'event' | 'whisper' | 'diary';

export interface Memory {
  id: number;
  charId: string;
  tick: number;
  type: MemoryType;
  text: string;
  importance: number; // 1-10
  people: string[];
  place?: string;
  sources?: number[];
}

interface CharMemories {
  list: Memory[];
  tokens: Map<number, string[]>;
  df: Map<string, number>;
}

/**
 * In-memory memory stream per character with write-behind persistence to SQLite.
 * Tokens and document frequencies are cached for TF-IDF retrieval.
 */
export class MemoryStore {
  private chars = new Map<string, CharMemories>();
  private pendingInsert: Memory[] = [];
  private pendingDelete: number[] = [];
  nextId = 1;

  private bucket(charId: string): CharMemories {
    let b = this.chars.get(charId);
    if (!b) {
      b = { list: [], tokens: new Map(), df: new Map() };
      this.chars.set(charId, b);
    }
    return b;
  }

  private index(b: CharMemories, m: Memory) {
    const toks = tokenize(m.text);
    b.tokens.set(m.id, toks);
    for (const t of new Set(toks)) b.df.set(t, (b.df.get(t) ?? 0) + 1);
  }

  private unindex(b: CharMemories, m: Memory) {
    const toks = b.tokens.get(m.id);
    if (toks) for (const t of new Set(toks)) {
      const c = (b.df.get(t) ?? 1) - 1;
      if (c <= 0) b.df.delete(t);
      else b.df.set(t, c);
    }
    b.tokens.delete(m.id);
  }

  add(m: Omit<Memory, 'id'>): Memory {
    const mem: Memory = { ...m, id: this.nextId++ };
    mem.importance = Math.max(1, Math.min(10, Math.round(mem.importance * 10) / 10));
    const b = this.bucket(mem.charId);
    b.list.push(mem);
    this.index(b, mem);
    this.pendingInsert.push(mem);
    return mem;
  }

  /** Load without queueing persistence (used on startup). */
  load(m: Memory) {
    const b = this.bucket(m.charId);
    b.list.push(m);
    this.index(b, m);
    if (m.id >= this.nextId) this.nextId = m.id + 1;
  }

  remove(charId: string, ids: Set<number>) {
    const b = this.bucket(charId);
    const keep: Memory[] = [];
    for (const m of b.list) {
      if (ids.has(m.id)) {
        this.unindex(b, m);
        this.pendingDelete.push(m.id);
      } else keep.push(m);
    }
    b.list = keep;
  }

  all(charId: string): Memory[] {
    return this.bucket(charId).list;
  }

  count(charId?: string): number {
    if (charId) return this.bucket(charId).list.length;
    let n = 0;
    for (const b of this.chars.values()) n += b.list.length;
    return n;
  }

  get(charId: string, id: number): Memory | undefined {
    return this.bucket(charId).list.find((m) => m.id === id);
  }

  tokensOf(charId: string, id: number): string[] {
    return this.bucket(charId).tokens.get(id) ?? [];
  }

  docFreq(charId: string): { df: Map<string, number>; n: number } {
    const b = this.bucket(charId);
    return { df: b.df, n: b.list.length };
  }

  recent(charId: string, n: number, types?: MemoryType[]): Memory[] {
    const l = this.bucket(charId).list;
    const out: Memory[] = [];
    for (let i = l.length - 1; i >= 0 && out.length < n; i--) if (!types || types.includes(l[i].type)) out.push(l[i]);
    return out;
  }

  flush(db: TownDb | null) {
    if (!db || (!this.pendingInsert.length && !this.pendingDelete.length)) {
      this.pendingInsert = [];
      this.pendingDelete = [];
      return;
    }
    const ins = db.db.prepare(
      'INSERT OR REPLACE INTO memories(id,char_id,tick,type,text,importance,people,place,sources) VALUES(?,?,?,?,?,?,?,?,?)',
    );
    const del = db.db.prepare('DELETE FROM memories WHERE id=?');
    for (const m of this.pendingInsert)
      ins.run(m.id, m.charId, m.tick, m.type, m.text, m.importance, JSON.stringify(m.people), m.place ?? null, JSON.stringify(m.sources ?? []));
    for (const id of this.pendingDelete) del.run(id);
    this.pendingInsert = [];
    this.pendingDelete = [];
  }

  loadAll(db: TownDb) {
    const rows = db.db.prepare('SELECT * FROM memories ORDER BY id').all() as any[];
    for (const r of rows)
      this.load({
        id: r.id,
        charId: r.char_id,
        tick: r.tick,
        type: r.type,
        text: r.text,
        importance: r.importance,
        people: JSON.parse(r.people),
        place: r.place ?? undefined,
        sources: JSON.parse(r.sources),
      });
  }
}

const KEYWORD_WEIGHTS: Array<[RegExp, number]> = [
  [/\b(secret|lie|lied|lying|cheat|cheated|stole|steal|forg\w+|debt|betray\w*)\b/i, 3],
  [/\b(love|loves|romance|poem|kiss)\b/i, 2.5],
  [/\b(angry|furious|fight|argue|argued|quarrel|slam\w*)\b/i, 2],
  [/\b(festival|prize|invention|invent\w*|discovered|found out|announce\w*)\b/i, 1.5],
  [/\b(storm|fire|lightning|flood|thunder)\b/i, 2],
  [/\b(friend|friends|friendship|apolog\w+|thank\w*|gift|gave|present)\b/i, 1.2],
  [/\b(coins?|money|price|paid|cost)\b/i, 0.8],
  [/\b(whisper\w*|voice in the wind)\b/i, 2],
];

/** Cheap importance estimate (1-10) used when the LLM doesn't supply one. */
export function heuristicImportance(text: string, base = 2, peopleCount = 0): number {
  let s = base + (peopleCount > 0 ? 0.5 : 0);
  for (const [re, w] of KEYWORD_WEIGHTS) if (re.test(text)) s += w;
  return Math.max(1, Math.min(10, Math.round(s * 10) / 10));
}
