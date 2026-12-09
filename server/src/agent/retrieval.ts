import type { Memory } from './memory.js';
import { MemoryStore } from './memory.js';
import { tokenize } from '../util/text.js';

export interface RetrievalWeights {
  recency: number;
  importance: number;
  relevance: number;
}

export const DEFAULT_WEIGHTS: RetrievalWeights = { recency: 1, importance: 1, relevance: 1.6 };
/** Recency half-life in game hours. */
export const HALF_LIFE_HOURS = 20;

export function recencyScore(ageHours: number, halfLife = HALF_LIFE_HOURS): number {
  return Math.pow(0.5, Math.max(0, ageHours) / halfLife);
}

export function importanceScore(importance: number): number {
  return Math.max(0, Math.min(1, importance / 10));
}

/** Cosine similarity between TF-IDF vectors of a query and a document. */
export function tfidfCosine(queryTokens: string[], docTokens: string[], df: Map<string, number>, n: number): number {
  if (!queryTokens.length || !docTokens.length) return 0;
  const idf = (t: string) => Math.log(1 + (n + 1) / ((df.get(t) ?? 0) + 1));
  const tf = (toks: string[]) => {
    const m = new Map<string, number>();
    for (const t of toks) m.set(t, (m.get(t) ?? 0) + 1);
    return m;
  };
  const q = tf(queryTokens);
  const d = tf(docTokens);
  let dot = 0;
  let qn = 0;
  let dn = 0;
  for (const [t, c] of q) {
    const w = c * idf(t);
    qn += w * w;
    const dc = d.get(t);
    if (dc) dot += w * dc * idf(t);
  }
  for (const [t, c] of d) {
    const w = c * idf(t);
    dn += w * w;
  }
  if (qn === 0 || dn === 0) return 0;
  return dot / Math.sqrt(qn * dn);
}

export interface ScoredMemory {
  memory: Memory;
  score: number;
  parts: { recency: number; importance: number; relevance: number };
}

export interface RetrieveOptions {
  query: string;
  nowTick: number;
  minutesPerTick: number;
  k?: number;
  people?: string[];
  weights?: RetrievalWeights;
  types?: Memory['type'][];
}

export function scoreMemory(
  m: Memory,
  queryTokens: string[],
  docTokens: string[],
  df: Map<string, number>,
  n: number,
  nowTick: number,
  minutesPerTick: number,
  people: string[] = [],
  w: RetrievalWeights = DEFAULT_WEIGHTS,
): ScoredMemory {
  const ageHours = ((nowTick - m.tick) * minutesPerTick) / 60;
  const recency = recencyScore(ageHours);
  const importance = importanceScore(m.importance);
  let relevance = tfidfCosine(queryTokens, docTokens, df, n);
  if (people.length && m.people.some((p) => people.includes(p))) relevance = Math.min(1, relevance + 0.35);
  return { memory: m, score: w.recency * recency + w.importance * importance + w.relevance * relevance, parts: { recency, importance, relevance } };
}

export function retrieve(store: MemoryStore, charId: string, opts: RetrieveOptions): ScoredMemory[] {
  const { df, n } = store.docFreq(charId);
  const qt = tokenize(opts.query);
  const w = opts.weights ?? DEFAULT_WEIGHTS;
  const out: ScoredMemory[] = [];
  const list = store.all(charId);
  // only consider the most recent 1500 memories for speed
  for (let i = Math.max(0, list.length - 1500); i < list.length; i++) {
    const m = list[i];
    if (opts.types && !opts.types.includes(m.type)) continue;
    out.push(scoreMemory(m, qt, store.tokensOf(charId, m.id), df, n, opts.nowTick, opts.minutesPerTick, opts.people, w));
  }
  out.sort((a, b) => b.score - a.score);
  return out.slice(0, opts.k ?? 6);
}
