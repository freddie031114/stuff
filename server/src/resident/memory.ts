import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

/**
 * The growth engine's stores. Everything lasting about the Resident lives here, and every lasting change is written to
 * `changes` together with the episodes that caused it ("if it can't be explained, it didn't happen").
 */
const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, json TEXT NOT NULL, tick INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS episodes (id INTEGER PRIMARY KEY AUTOINCREMENT, tick INTEGER NOT NULL, day INTEGER NOT NULL, place TEXT, kind TEXT NOT NULL DEFAULT 'life',
  text TEXT NOT NULL, people TEXT NOT NULL DEFAULT '[]', topics TEXT NOT NULL DEFAULT '[]', valence REAL NOT NULL, arousal REAL NOT NULL, importance REAL NOT NULL, links TEXT NOT NULL DEFAULT '[]', archived INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS idx_ep_day ON episodes(day); CREATE INDEX IF NOT EXISTS idx_ep_arch ON episodes(archived, tick);
CREATE TABLE IF NOT EXISTS tastes (key TEXT PRIMARY KEY, domain TEXT NOT NULL, topic TEXT NOT NULL, affect REAL NOT NULL, count INTEGER NOT NULL, trend REAL NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'forming',
  peak REAL NOT NULL DEFAULT 0, supporters TEXT NOT NULL DEFAULT '[]', recent TEXT NOT NULL DEFAULT '[]', first_day INTEGER NOT NULL, last_day INTEGER NOT NULL, logged REAL NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS beliefs (id INTEGER PRIMARY KEY AUTOINCREMENT, statement TEXT NOT NULL, confidence REAL NOT NULL, evidence TEXT NOT NULL DEFAULT '[]', source TEXT NOT NULL DEFAULT 'experience',
  reliability REAL NOT NULL DEFAULT 0.8, first_day INTEGER NOT NULL, last_day INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'held', history TEXT NOT NULL DEFAULT '[]', topic TEXT);
CREATE TABLE IF NOT EXISTS skills (name TEXT PRIMARY KEY, level REAL NOT NULL, practice REAL NOT NULL DEFAULT 0, first_day INTEGER NOT NULL, last_day INTEGER NOT NULL, milestone INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS journal (id INTEGER PRIMARY KEY AUTOINCREMENT, day INTEGER NOT NULL, tick INTEGER NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, text TEXT NOT NULL, data TEXT);
CREATE TABLE IF NOT EXISTS changes (id INTEGER PRIMARY KEY AUTOINCREMENT, day INTEGER NOT NULL, tick INTEGER NOT NULL, kind TEXT NOT NULL, subject TEXT NOT NULL, title TEXT NOT NULL, before TEXT, after TEXT, because TEXT NOT NULL, episodes TEXT NOT NULL DEFAULT '[]');
CREATE INDEX IF NOT EXISTS idx_changes_day ON changes(day);
CREATE TABLE IF NOT EXISTS self_versions (version INTEGER PRIMARY KEY, day INTEGER NOT NULL, tick INTEGER NOT NULL, doc TEXT NOT NULL, summary TEXT NOT NULL, changes TEXT NOT NULL DEFAULT '[]', stays TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS growth (day INTEGER PRIMARY KEY, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS visitors (id TEXT PRIMARY KEY, name TEXT NOT NULL, familiarity REAL NOT NULL DEFAULT 0, trust REAL NOT NULL DEFAULT 20, warmth REAL NOT NULL DEFAULT 0, impression TEXT NOT NULL DEFAULT '', first_day INTEGER NOT NULL, last_day INTEGER NOT NULL, messages INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS summaries (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, start_day INTEGER NOT NULL, end_day INTEGER NOT NULL, text TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS curiosity (id INTEGER PRIMARY KEY AUTOINCREMENT, question TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'open', interest REAL NOT NULL DEFAULT 0.5, created_day INTEGER NOT NULL, answered_day INTEGER, notes TEXT NOT NULL DEFAULT '[]', topic TEXT);
CREATE TABLE IF NOT EXISTS sources (domain TEXT PRIMARY KEY, uses INTEGER NOT NULL DEFAULT 0, good INTEGER NOT NULL DEFAULT 0, bad INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS projects (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active', start_day INTEGER NOT NULL, end_day INTEGER, goals TEXT NOT NULL DEFAULT '[]', log TEXT NOT NULL DEFAULT '[]');
CREATE TABLE IF NOT EXISTS llm_calls (id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER, role TEXT, kind TEXT, model TEXT, tokens_in INTEGER, tokens_out INTEGER, cached_in INTEGER, cost REAL, ms INTEGER, ok INTEGER);
CREATE TABLE IF NOT EXISTS snapshots (day INTEGER PRIMARY KEY, json TEXT NOT NULL);
`;

export type Json = Record<string, any>;
export interface EpisodeIn { tick: number; day: number; place?: string | null; kind?: string; text: string; people?: string[]; topics?: string[]; valence: number; arousal?: number; importance?: number; links?: number[] }
export interface Episode { id: number; tick: number; day: number; place: string | null; kind: string; text: string; people: string[]; topics: string[]; valence: number; arousal: number; importance: number; links: number[]; archived: number }
export interface Taste { key: string; domain: string; topic: string; affect: number; count: number; trend: number; status: string; peak: number; supporters: number[]; recent: Array<[number, number]>; first_day: number; last_day: number; logged: number }
export interface Belief { id: number; statement: string; confidence: number; evidence: number[]; source: string; reliability: number; first_day: number; last_day: number; status: string; history: Array<{ from: string; to: string; day: number; because: string; evidence: number[] }>; topic: string | null }
export interface Skill { name: string; level: number; practice: number; first_day: number; last_day: number; milestone: number }
export interface Change { id: number; day: number; tick: number; kind: string; subject: string; title: string; before: string | null; after: string | null; because: string; episodes: number[] }

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const STOP = new Set('the a an and or of to in on at is it i my me was were be been am are this that with for as but so if then by from up out not no do did have has had'.split(' '));
export const tokens = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s_]/g, ' ').split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w));
export function jaccard(a: string, b: string): number {
  const x = new Set(tokens(a)), y = new Set(tokens(b));
  if (!x.size || !y.size) return 0;
  let n = 0;
  for (const t of x) if (y.has(t)) n++;
  return n / (x.size + y.size - n);
}

const DOMAIN: Array<[string, RegExp]> = [
  ['place', /^(pond|forest|hills?|clearing|shore|meadow|home|garden|stream|hut|lookout|dock|workshop|gallery|stars?|woods)$/],
  ['food', /^(berries|fruit|nuts|fish|mushrooms|herbs|grain|flatbread|stew|dried_fruit|roasted_nuts|cooked_fish|salted_fish|honey_cake|bread|porridge)$/],
  ['activity', /^(foraging|fishing|crafting|building|cooking|farming|resting|exploring|writing|drawing|music|practising|gardening|reading|designing|planting|wandering|thinking)$/],
  ['aesthetic', /^(sunset|dawn|rain|snow|fog|mist|storm|firelight|fire|moonlight|colour|colours|light|quiet|birdsong|wind|blossom|autumn|winter|summer|spring)$/],
  ['music', /^(song|songs|melody|humming|rhythm|drumming|singing|tune)$/],
];
export function topicDomain(topic: string): string {
  if (topic.startsWith('visitor:')) return 'people';
  for (const [d, re] of DOMAIN) if (re.test(topic)) return d;
  return 'topic';
}

export class Memory {
  readonly db: Database.Database;
  constructor(public readonly file: string) {
    if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
    this.db = new Database(file);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('synchronous = NORMAL');
    this.db.exec(SCHEMA);
  }
  close() { this.db.close(); }
  exec(sql: string) { this.db.exec(sql); }

  setMeta(k: string, v: string) { this.db.prepare('INSERT OR REPLACE INTO meta(key,value) VALUES(?,?)').run(k, v); }
  getMeta(k: string): string | null { return (this.db.prepare('SELECT value FROM meta WHERE key=?').get(k) as any)?.value ?? null; }
  saveState(key: string, obj: unknown, tick: number) { this.db.prepare('INSERT OR REPLACE INTO state(key,json,tick) VALUES(?,?,?)').run(key, JSON.stringify(obj), tick); }
  loadState<T>(key: string): T | null { const r = this.db.prepare('SELECT json FROM state WHERE key=?').get(key) as any; return r ? (JSON.parse(r.json) as T) : null; }

  // ------------------------------------------------------------------ episodes
  private mapEp(r: any): Episode { return { ...r, people: JSON.parse(r.people), topics: JSON.parse(r.topics), links: JSON.parse(r.links) }; }
  /** Record an episode and let it shape tastes and skills' evidence. Returns the stored episode. */
  addEpisode(e: EpisodeIn): Episode {
    const arousal = clamp(e.arousal ?? 0.3, 0, 1);
    const importance = clamp(e.importance ?? 3, 1, 10);
    const valence = clamp(e.valence, -1, 1);
    const topics = [...new Set((e.topics ?? []).map((t) => t.toLowerCase().trim()).filter(Boolean))].slice(0, 8);
    const info = this.db.prepare('INSERT INTO episodes(tick,day,place,kind,text,people,topics,valence,arousal,importance,links) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(
      e.tick, e.day, e.place ?? null, e.kind ?? 'life', e.text.slice(0, 600), JSON.stringify(e.people ?? []), JSON.stringify(topics), valence, arousal, importance, JSON.stringify(e.links ?? []));
    const ep: Episode = { id: Number(info.lastInsertRowid), tick: e.tick, day: e.day, place: e.place ?? null, kind: e.kind ?? 'life', text: e.text, people: e.people ?? [], topics, valence, arousal, importance, links: e.links ?? [], archived: 0 };
    this.updateTastes(ep);
    return ep;
  }
  episode(id: number): Episode | null { const r = this.db.prepare('SELECT * FROM episodes WHERE id=?').get(id); return r ? this.mapEp(r) : null; }
  episodesByDay(day: number): Episode[] { return (this.db.prepare('SELECT * FROM episodes WHERE day=? ORDER BY id').all(day) as any[]).map((r) => this.mapEp(r)); }
  recentEpisodes(n: number): Episode[] { return (this.db.prepare('SELECT * FROM episodes WHERE archived=0 ORDER BY id DESC LIMIT ?').all(n) as any[]).map((r) => this.mapEp(r)).reverse(); }
  episodeCount(): number { return (this.db.prepare('SELECT COUNT(*) c FROM episodes WHERE archived=0').get() as any).c; }
  existingIds(ids: number[]): number[] {
    if (!ids.length) return [];
    return (this.db.prepare(`SELECT id FROM episodes WHERE id IN (${ids.map(() => '?').join(',')})`).all(...ids) as any[]).map((r) => r.id);
  }

  /** recency + importance + relevance (TF-IDF over the candidate set). Pluggable: pass a different `relevance` to use embeddings later. */
  retrieve(query: string, nowTick: number, k = 6, relevance: (q: string[], docs: string[][]) => number[] = tfidfRelevance): Array<{ ep: Episode; score: number }> {
    const cands = (this.db.prepare('SELECT * FROM episodes WHERE archived=0 ORDER BY id DESC LIMIT 700').all() as any[]).map((r) => this.mapEp(r));
    if (!cands.length) return [];
    const q = tokens(query);
    const rel = relevance(q, cands.map((c) => tokens(`${c.text} ${c.topics.join(' ')} ${c.place ?? ''}`)));
    const scored = cands.map((ep, i) => {
      const ageDays = Math.max(0, (nowTick - ep.tick) / 144);
      const recency = Math.pow(0.5, ageDays / 3);
      return { ep, score: recency + ep.importance / 10 + 1.5 * rel[i] + 0.25 * Math.abs(ep.valence) };
    });
    return scored.sort((a, b) => b.score - a.score).slice(0, k);
  }

  // ------------------------------------------------------------------ tastes
  private mapTaste(r: any): Taste { return { ...r, supporters: JSON.parse(r.supporters), recent: JSON.parse(r.recent) }; }
  tastes(): Taste[] { return (this.db.prepare('SELECT * FROM tastes ORDER BY ABS(affect) DESC').all() as any[]).map((r) => this.mapTaste(r)); }
  taste(key: string): Taste | null { const r = this.db.prepare('SELECT * FROM tastes WHERE key=?').get(key); return r ? this.mapTaste(r) : null; }
  /** Tastes "present" in the Resident's life: enough experience, and a clear leaning. */
  presentTastes(): Taste[] { return this.tastes().filter((t) => t.count >= 4 && (Math.abs(t.affect) >= 0.22 || ((t.status === 'liked' || t.status === 'disliked') && Math.abs(t.affect) >= 0.14))); }

  private updateTastes(ep: Episode) {
    for (const topic of ep.topics) {
      if (topic.length < 2 || topic.length > 40) continue;
      const domain = topicDomain(topic);
      const key = `${domain}:${topic}`;
      const t = this.taste(key) ?? { key, domain, topic, affect: 0, count: 0, trend: 0, status: 'forming', peak: 0, supporters: [], recent: [], first_day: ep.day, last_day: ep.day, logged: 0 };
      const wasPresent = t.count >= 4 && (Math.abs(t.affect) >= 0.22 || ((t.status === 'liked' || t.status === 'disliked') && Math.abs(t.affect) >= 0.14));
      const signal = ep.valence * (0.5 + 0.5 * ep.arousal);
      t.count++;
      const alpha = Math.min(0.35, Math.max(0.12, 1 / t.count));
      t.affect = t.affect * (1 - alpha) + signal * alpha;
      // satiation: the same thing over and over in one day wears the shine off
      const today = t.recent.filter(([id]) => id > ep.id - 12).length;
      const sameDay = t.last_day === ep.day ? today : 0;
      if (sameDay >= 3 && ep.arousal < 0.5) t.affect -= Math.sign(t.affect || 1) * 0.012;
      t.recent.push([ep.id, Math.round(ep.valence * 100) / 100]);
      if (t.recent.length > 8) t.recent.shift();
      if (Math.abs(ep.valence) >= 0.3 || ep.importance >= 5) { t.supporters.push(ep.id); if (t.supporters.length > 6) t.supporters.shift(); }
      const last4 = t.recent.slice(-4);
      t.trend = Math.round((last4.reduce((a, [, v]) => a + v, 0) / last4.length - t.affect) * 100) / 100;
      t.affect = Math.round(clamp(t.affect, -1, 1) * 1000) / 1000;
      t.peak = Math.max(t.peak, Math.abs(t.affect));
      t.last_day = ep.day;
      const present = t.count >= 4 && (Math.abs(t.affect) >= 0.22 || ((t.status === 'liked' || t.status === 'disliked') && Math.abs(t.affect) >= 0.14));
      const label = this.tasteLabel(t);
      if (present && Math.abs(t.logged) >= 0.22 && Math.sign(t.logged) !== Math.sign(t.affect)) {
        const before = `${label} (${t.logged > 0 ? 'liked' : 'disliked'})`;
        t.status = t.affect > 0 ? 'liked' : 'disliked';
        this.addChange({ day: ep.day, tick: ep.tick, kind: 'taste', subject: key, title: `Changed its mind about ${label}`, before, after: `${label} (${t.affect > 0 ? 'now liked' : 'now disliked'})`, because: `Recent experiences with ${topic} felt ${t.affect > 0 ? 'good' : 'bad'}, the opposite of before.`, episodes: t.supporters.slice(-4) });
        t.logged = t.affect;
      } else if (present && !wasPresent) {
        t.status = t.affect > 0 ? 'liked' : 'disliked';
        t.logged = t.affect;
        this.addChange({ day: ep.day, tick: ep.tick, kind: 'taste', subject: key, title: `A new ${t.affect > 0 ? 'liking' : 'dislike'}: ${label}`, before: null, after: `${label} (${t.affect > 0 ? '+' : ''}${t.affect.toFixed(2)} after ${t.count} experiences)`, because: `${t.count} experiences with ${topic}, mostly ${t.affect > 0 ? 'pleasant' : 'unpleasant'}.`, episodes: t.supporters.slice(-4) });
      } else if (present && wasPresent && Math.abs(t.affect) - Math.abs(t.logged) >= 0.2 && Math.sign(t.affect) === Math.sign(t.logged)) {
        this.addChange({ day: ep.day, tick: ep.tick, kind: 'taste', subject: key, title: `Feeling about ${label} grew stronger`, before: `${Math.abs(t.logged).toFixed(2)}`, after: `${Math.abs(t.affect).toFixed(2)}`, because: `More experiences with ${topic} kept reinforcing it.`, episodes: t.supporters.slice(-3) });
        t.logged = t.affect;
      }
      this.db.prepare('INSERT OR REPLACE INTO tastes(key,domain,topic,affect,count,trend,status,peak,supporters,recent,first_day,last_day,logged) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)').run(
        t.key, t.domain, t.topic, t.affect, t.count, t.trend, t.status, t.peak, JSON.stringify(t.supporters), JSON.stringify(t.recent), t.first_day, t.last_day, t.logged);
    }
  }
  tasteLabel(t: { domain: string; topic: string }): string {
    const name = t.topic.replace(/_/g, ' ').replace(/^visitor:/, '');
    return t.domain === 'place' ? `the ${name}` : t.domain === 'activity' ? name : name;
  }
  /** Daily: unseen tastes fade; a liking that has faded is noted ("I used to love X"). */
  dailyTasteDrift(day: number, tick: number) {
    for (const t of this.tastes()) {
      if (t.last_day > day - 3) continue;
      const before = t.affect;
      t.affect = Math.round(t.affect * 0.96 * 1000) / 1000;
      const present = t.count >= 4 && Math.abs(before) >= 0.14 && (t.status === 'liked' || t.status === 'disliked');
      if (present && Math.abs(t.affect) < 0.14 && Math.abs(t.logged) >= 0.14) {
        this.addChange({ day, tick, kind: 'taste', subject: t.key, title: `Drifted away from ${this.tasteLabel(t)}`, before: `${t.logged > 0 ? 'liked' : 'disliked'} it`, after: 'no strong feeling any more', because: `Nothing involving ${t.topic} has come up for ${day - t.last_day} days.`, episodes: t.supporters.slice(-3) });
        t.status = 'faded';
        t.logged = t.affect;
      }
      this.db.prepare('UPDATE tastes SET affect=?, status=?, logged=? WHERE key=?').run(t.affect, t.status, t.logged, t.key);
    }
  }

  // ------------------------------------------------------------------ beliefs
  private mapBelief(r: any): Belief { return { ...r, evidence: JSON.parse(r.evidence), history: JSON.parse(r.history) }; }
  beliefs(includeAbandoned = false): Belief[] {
    return (this.db.prepare(`SELECT * FROM beliefs ${includeAbandoned ? '' : "WHERE status!='abandoned'"} ORDER BY confidence DESC`).all() as any[]).map((r) => this.mapBelief(r));
  }
  belief(id: number): Belief | null { const r = this.db.prepare('SELECT * FROM beliefs WHERE id=?').get(id); return r ? this.mapBelief(r) : null; }
  findBelief(statement: string): Belief | null {
    let best: Belief | null = null, bs = 0;
    for (const b of this.beliefs(true)) { const s = jaccard(b.statement, statement); if (s > bs) { bs = s; best = b; } }
    return bs >= 0.55 ? best : null;
  }
  private saveBelief(b: Belief) {
    this.db.prepare('UPDATE beliefs SET statement=?, confidence=?, evidence=?, reliability=?, last_day=?, status=?, history=? WHERE id=?').run(b.statement, b.confidence, JSON.stringify(b.evidence), b.reliability, b.last_day, b.status, JSON.stringify(b.history), b.id);
  }
  /**
   * Learn something, or firm up/weaken something already believed.
   * delta > 0: supporting evidence. delta < 0: contradicting evidence; with `replacement`, enough doubt flips the belief.
   * Every outcome is recorded in `changes` with its evidence. Evidence is required.
   */
  upsertBelief(i: { statement: string; delta?: number; evidence: number[]; source?: string; reliability?: number; day: number; tick: number; replacement?: string; because?: string; topic?: string; initial?: number }): { belief: Belief; event: 'new' | 'stronger' | 'weaker' | 'revised' | 'abandoned' | 'unchanged' } {
    const evidence = this.existingIds(i.evidence);
    if (!evidence.length) throw new Error('a belief change needs evidence (existing episode ids)');
    const rel = clamp(i.reliability ?? 0.8, 0.1, 1);
    const ex = this.findBelief(i.statement);
    if (!ex) {
      const info = this.db.prepare('INSERT INTO beliefs(statement,confidence,evidence,source,reliability,first_day,last_day,topic) VALUES(?,?,?,?,?,?,?,?)').run(i.statement.slice(0, 240), clamp(i.initial ?? 0.5 * rel + 0.15, 0.1, 0.9), JSON.stringify(evidence), i.source ?? 'experience', rel, i.day, i.day, i.topic ?? null);
      const b = this.belief(Number(info.lastInsertRowid))!;
      this.addChange({ day: i.day, tick: i.tick, kind: 'belief', subject: `belief:${b.id}`, title: 'Learned something', before: null, after: `${b.statement} (confidence ${b.confidence.toFixed(2)})`, because: i.because ?? `From ${i.source ?? 'experience'}.`, episodes: evidence });
      return { belief: b, event: 'new' };
    }
    const d = i.delta ?? 0.3;
    const before = ex.confidence;
    ex.evidence = [...new Set([...ex.evidence, ...evidence])].slice(-8);
    ex.last_day = i.day;
    if (d >= 0) {
      ex.confidence = clamp(ex.confidence + (1 - ex.confidence) * d * rel, 0, 0.98);
      if (ex.status === 'doubted' && ex.confidence > 0.5) ex.status = 'held';
      this.saveBelief(ex);
      if (ex.confidence - before >= 0.12) this.addChange({ day: i.day, tick: i.tick, kind: 'belief', subject: `belief:${ex.id}`, title: 'Grew surer', before: `${before.toFixed(2)}`, after: `${ex.statement} (${ex.confidence.toFixed(2)})`, because: i.because ?? 'More evidence agreed with it.', episodes: evidence });
      return { belief: ex, event: ex.confidence - before >= 0.12 ? 'stronger' : 'unchanged' };
    }
    ex.confidence = clamp(ex.confidence + ex.confidence * d * rel * 1.2, 0, 1);
    if (ex.confidence < 0.3 && i.replacement) {
      const old = ex.statement;
      ex.history.push({ from: old, to: i.replacement, day: i.day, because: i.because ?? 'It was contradicted.', evidence });
      ex.statement = i.replacement.slice(0, 240);
      ex.confidence = 0.55;
      ex.status = 'revised';
      this.saveBelief(ex);
      this.addChange({ day: i.day, tick: i.tick, kind: 'belief', subject: `belief:${ex.id}`, title: 'Changed its mind', before: old, after: ex.statement, because: i.because ?? 'It was contradicted.', episodes: evidence });
      return { belief: ex, event: 'revised' };
    }
    if (ex.confidence < 0.15) {
      ex.status = 'abandoned';
      this.saveBelief(ex);
      this.addChange({ day: i.day, tick: i.tick, kind: 'belief', subject: `belief:${ex.id}`, title: 'Let go of a belief', before: ex.statement, after: 'no longer believed', because: i.because ?? 'Too much evidence against it.', episodes: evidence });
      return { belief: ex, event: 'abandoned' };
    }
    if (ex.confidence < 0.4) ex.status = 'doubted';
    this.saveBelief(ex);
    this.addChange({ day: i.day, tick: i.tick, kind: 'belief', subject: `belief:${ex.id}`, title: 'Started to doubt something', before: before.toFixed(2), after: `${ex.statement} (${ex.confidence.toFixed(2)})`, because: i.because ?? 'New evidence went against it.', episodes: evidence });
    return { belief: ex, event: 'weaker' };
  }

  // ------------------------------------------------------------------ skills
  skills(): Skill[] { return this.db.prepare('SELECT * FROM skills ORDER BY level DESC').all() as Skill[]; }
  skill(name: string): Skill | null { return (this.db.prepare('SELECT * FROM skills WHERE name=?').get(name) as Skill) ?? null; }
  skillLevel(name: string): number { return this.skill(name)?.level ?? 0; }
  /** Deliberate practice: diminishing returns as the level rises. Returns the gain. */
  practice(name: string, effort: number, day: number, tick: number, episodeId?: number): number {
    const s = this.skill(name) ?? { name, level: 0, practice: 0, first_day: day, last_day: day, milestone: 0 };
    const gain = Math.max(0, effort) * 2.4 * (1 - s.level / 105);
    s.level = Math.round(clamp(s.level + gain, 0, 100) * 100) / 100;
    s.practice += effort;
    s.last_day = day;
    const ms = Math.floor(s.level / 10);
    if (ms > s.milestone) {
      this.addChange({ day, tick, kind: 'skill', subject: `skill:${name}`, title: `${name} reached level ${ms * 10}`, before: `${(ms - 1) * 10}`, after: `${ms * 10}`, because: `${Math.round(s.practice)} units of practice.`, episodes: episodeId ? [episodeId] : [] });
      s.milestone = ms;
    }
    this.db.prepare('INSERT OR REPLACE INTO skills(name,level,practice,first_day,last_day,milestone) VALUES(?,?,?,?,?,?)').run(s.name, s.level, s.practice, s.first_day, s.last_day, s.milestone);
    return gain;
  }
  dailySkillDecay(day: number) {
    for (const s of this.skills()) if (s.last_day <= day - 3 && s.level > 0) this.db.prepare('UPDATE skills SET level=? WHERE name=?').run(Math.max(0, Math.round((s.level - 0.25 - s.level * 0.004) * 100) / 100), s.name);
  }

  // ------------------------------------------------------------------ changes, journal
  addChange(c: { day: number; tick: number; kind: string; subject: string; title: string; before?: string | null; after?: string | null; because: string; episodes: number[] }) {
    this.db.prepare('INSERT INTO changes(day,tick,kind,subject,title,before,after,because,episodes) VALUES(?,?,?,?,?,?,?,?,?)').run(c.day, c.tick, c.kind, c.subject, c.title, c.before ?? null, c.after ?? null, c.because, JSON.stringify(c.episodes));
  }
  changes(opts: { sinceDay?: number; kind?: string; limit?: number } = {}): Change[] {
    const rows = this.db.prepare(`SELECT * FROM changes WHERE day>=? ${opts.kind ? 'AND kind=?' : ''} ORDER BY id DESC LIMIT ?`).all(...([opts.sinceDay ?? 0, ...(opts.kind ? [opts.kind] : []), opts.limit ?? 200] as any[])) as any[];
    return rows.map((r) => ({ ...r, episodes: JSON.parse(r.episodes) }));
  }
  addJournal(e: { day: number; tick: number; kind: string; title: string; text: string; data?: unknown }): number {
    const id = Number(this.db.prepare('INSERT INTO journal(day,tick,kind,title,text,data) VALUES(?,?,?,?,?,?)').run(e.day, e.tick, e.kind, e.title, e.text, e.data ? JSON.stringify(e.data) : null).lastInsertRowid);
    try { this.journalHook?.({ id, ...e }); } catch { /* a listener never breaks the journal */ }
    return id;
  }
  /** called after every journal entry (used to mirror entries to Discord) */
  journalHook?: (e: { id: number; day: number; tick: number; kind: string; title: string; text: string }) => void;
  journal(opts: { day?: number; q?: string; kind?: string; limit?: number } = {}): Array<{ id: number; day: number; tick: number; kind: string; title: string; text: string; data: any }> {
    const where: string[] = [], args: any[] = [];
    if (opts.day !== undefined) { where.push('day=?'); args.push(opts.day); }
    if (opts.kind) { where.push('kind=?'); args.push(opts.kind); }
    if (opts.q) { where.push('(text LIKE ? OR title LIKE ?)'); args.push(`%${opts.q}%`, `%${opts.q}%`); }
    args.push(opts.limit ?? 100);
    return (this.db.prepare(`SELECT * FROM journal ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC LIMIT ?`).all(...args) as any[]).map((r) => ({ ...r, data: r.data ? JSON.parse(r.data) : null }));
  }

  // ------------------------------------------------------------------ visitors (relationships)
  visitor(id: string) { return this.db.prepare('SELECT * FROM visitors WHERE id=?').get(id) as any; }
  visitors() { return this.db.prepare('SELECT * FROM visitors ORDER BY familiarity DESC LIMIT 50').all() as any[]; }
  touchVisitor(id: string, name: string, day: number, d: { familiarity?: number; trust?: number; warmth?: number; impression?: string }) {
    const v = this.visitor(id) ?? { id, name, familiarity: 0, trust: 20, warmth: 0, impression: '', first_day: day, last_day: day, messages: 0 };
    v.familiarity = clamp(v.familiarity + (d.familiarity ?? 0), 0, 100);
    v.trust = clamp(v.trust + (d.trust ?? 0), 0, 100);
    v.warmth = clamp(v.warmth + (d.warmth ?? 0), -100, 100);
    if (d.impression) v.impression = d.impression.slice(0, 160);
    v.last_day = day;
    v.messages++;
    this.db.prepare('INSERT OR REPLACE INTO visitors(id,name,familiarity,trust,warmth,impression,first_day,last_day,messages) VALUES(?,?,?,?,?,?,?,?,?)').run(v.id, v.name, v.familiarity, v.trust, v.warmth, v.impression, v.first_day, v.last_day, v.messages);
    return v;
  }


  // ------------------------------------------------------------------ curiosity, growth, snapshots, llm accounting
  episodesSince(tick: number): Episode[] { return (this.db.prepare('SELECT * FROM episodes WHERE tick>? ORDER BY id').all(tick) as any[]).map((r) => this.mapEp(r)); }
  addQuestion(question: string, day: number, interest = 0.5, topic?: string): { id: number; isNew: boolean } {
    const open = this.db.prepare("SELECT id, question, interest FROM curiosity WHERE status IN ('open','digging')").all() as Array<{ id: number; question: string; interest: number }>;
    const dup = open.find((q) => jaccard(q.question, question) >= 0.6);
    if (dup) { this.db.prepare('UPDATE curiosity SET interest=? WHERE id=?').run(Math.min(1, dup.interest + 0.1), dup.id); return { id: dup.id, isNew: false }; }
    if (open.length >= 12) { const weakest = open.sort((a, b) => a.interest - b.interest)[0]; this.db.prepare("UPDATE curiosity SET status='dropped' WHERE id=?").run(weakest.id); }
    return { id: Number(this.db.prepare('INSERT INTO curiosity(question,interest,created_day,topic) VALUES(?,?,?,?)').run(question.slice(0, 240), interest, day, topic ?? null).lastInsertRowid), isNew: true };
  }
  questions(status?: string): Array<{ id: number; question: string; status: string; interest: number; created_day: number; answered_day: number | null; notes: string[]; topic: string | null }> {
    const rows = (status ? this.db.prepare('SELECT * FROM curiosity WHERE status=? ORDER BY interest DESC, id DESC LIMIT 60').all(status) : this.db.prepare('SELECT * FROM curiosity ORDER BY id DESC LIMIT 80').all()) as any[];
    return rows.map((r) => ({ ...r, notes: JSON.parse(r.notes) }));
  }
  updateQuestion(id: number, d: { status?: string; note?: string; day?: number }) {
    const q = this.db.prepare('SELECT * FROM curiosity WHERE id=?').get(id) as any;
    if (!q) return;
    const notes = JSON.parse(q.notes) as string[];
    if (d.note) notes.push(d.note.slice(0, 400));
    this.db.prepare('UPDATE curiosity SET status=?, notes=?, answered_day=? WHERE id=?').run(d.status ?? q.status, JSON.stringify(notes.slice(-6)), d.status === 'answered' ? d.day ?? q.created_day : q.answered_day, id);
  }
  saveGrowth(day: number, row: unknown) { this.db.prepare('INSERT OR REPLACE INTO growth(day,json) VALUES(?,?)').run(day, JSON.stringify(row)); }
  growth(): any[] { return (this.db.prepare('SELECT json FROM growth ORDER BY day').all() as any[]).map((r) => JSON.parse(r.json)); }
  saveSnapshot(day: number, snap: unknown) { this.db.prepare('INSERT OR REPLACE INTO snapshots(day,json) VALUES(?,?)').run(day, JSON.stringify(snap)); }
  snapshots(): Array<{ day: number; snap: any }> { return (this.db.prepare('SELECT day,json FROM snapshots ORDER BY day').all() as any[]).map((r) => ({ day: r.day, snap: JSON.parse(r.json) })); }
  recordCall(r: { ts: number; role: string; kind: string; model: string; tokensIn: number; tokensOut: number; cachedIn: number; costUsd: number; ms: number; ok: boolean }) {
    this.db.prepare('INSERT INTO llm_calls(ts,role,kind,model,tokens_in,tokens_out,cached_in,cost,ms,ok) VALUES(?,?,?,?,?,?,?,?,?,?)').run(r.ts, r.role, r.kind, r.model, r.tokensIn, r.tokensOut, r.cachedIn, r.costUsd, r.ms, r.ok ? 1 : 0);
  }
  spendSince(ts: number): { cost: number; calls: number } {
    const r = this.db.prepare('SELECT COALESCE(SUM(cost),0) c, COUNT(*) n FROM llm_calls WHERE ts>=? AND ok=1').get(ts) as any;
    return { cost: r.c, calls: r.n };
  }
  spendByDay(): Array<{ day: string; cost: number; calls: number; tokensIn: number; tokensOut: number }> {
    return this.db.prepare("SELECT strftime('%Y-%m-%d', ts/1000, 'unixepoch') day, SUM(cost) cost, COUNT(*) calls, SUM(tokens_in) tokensIn, SUM(tokens_out) tokensOut FROM llm_calls WHERE ok=1 GROUP BY day ORDER BY day DESC LIMIT 30").all() as any[];
  }

  // ------------------------------------------------------------------ forgetting & consolidation
  /** Old, low-stakes episodes are compressed into a weekly summary; strong, emotional, repeated or linked ones persist. */
  consolidate(day: number, tick: number, summarise: (eps: Episode[], startDay: number, endDay: number) => string): number {
    const cutoff = day - 7;
    const rows = (this.db.prepare('SELECT * FROM episodes WHERE archived=0 AND day<=? AND importance<6 AND ABS(valence)<0.55 ORDER BY id').all(cutoff) as any[]).map((r) => this.mapEp(r));
    const linked = new Set<number>();
    for (const b of this.beliefs(true)) b.evidence.forEach((e) => linked.add(e));
    for (const t of this.tastes()) t.supporters.forEach((e) => linked.add(e));
    for (const c of this.db.prepare('SELECT episodes FROM changes').all() as Array<{ episodes: string }>) (JSON.parse(c.episodes) as number[]).forEach((e) => linked.add(e));
    const old = rows.filter((e) => !linked.has(e.id));
    if (!old.length) return 0;
    const byWeek = new Map<number, Episode[]>();
    for (const e of old) { const w = Math.floor(e.day / 7); (byWeek.get(w) ?? byWeek.set(w, []).get(w)!).push(e); }
    // previously archived rows older than two weeks are dropped; freshly archived ones stay until a later pass
    this.db.prepare('DELETE FROM episodes WHERE archived=1 AND day<?').run(day - 14);
    for (const [w, eps] of byWeek) this.db.prepare('INSERT INTO summaries(kind,start_day,end_day,text) VALUES(?,?,?,?)').run('week', w * 7, w * 7 + 6, summarise(eps, w * 7, w * 7 + 6).slice(0, 900));
    this.db.prepare(`UPDATE episodes SET archived=1 WHERE id IN (${old.map((e) => e.id).join(',')})`).run();
    // hard bound
    const n = this.episodeCount();
    if (n > 4000) this.db.prepare('UPDATE episodes SET archived=1 WHERE id IN (SELECT id FROM episodes WHERE archived=0 AND importance<6 ORDER BY importance, id LIMIT ?)').run(n - 3500);
    this.db.prepare('DELETE FROM llm_calls WHERE id<(SELECT MAX(id)-20000 FROM llm_calls)').run();
    return old.length;
  }
  summaries(limit = 6): Array<{ id: number; kind: string; start_day: number; end_day: number; text: string }> { return this.db.prepare('SELECT * FROM summaries ORDER BY id DESC LIMIT ?').all(limit) as any[]; }
  stats() {
    const c = (t: string) => (this.db.prepare(`SELECT COUNT(*) c FROM ${t}`).get() as any).c as number;
    return { episodes: c('episodes'), tastes: c('tastes'), beliefs: c('beliefs'), skills: c('skills'), journal: c('journal'), changes: c('changes'), selfVersions: c('self_versions'), summaries: c('summaries'), bytes: this.file === ':memory:' ? 0 : fs.statSync(this.file).size };
  }
}

/** TF-IDF relevance of each document to the query, scaled to 0..1 (documents sharing no query term score 0). */
export function tfidfRelevance(q: string[], docs: string[][]): number[] {
  if (!q.length) return docs.map(() => 0);
  const N = docs.length;
  const df = new Map<string, number>();
  for (const d of docs) for (const t of new Set(d)) df.set(t, (df.get(t) ?? 0) + 1);
  const raw = docs.map((d) => {
    if (!d.length) return 0;
    const tf = new Map<string, number>();
    for (const t of d) tf.set(t, (tf.get(t) ?? 0) + 1);
    let s = 0;
    for (const t of new Set(q)) { const f = tf.get(t); if (f) s += (f / d.length) * Math.log(1 + N / (df.get(t) ?? 1)); }
    return s;
  });
  const max = Math.max(...raw);
  return max > 0 ? raw.map((r) => r / max) : raw;
}
