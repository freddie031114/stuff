import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';

export const SCHEMA_VERSION = 1;

const SCHEMA = `
CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS state (key TEXT PRIMARY KEY, json TEXT NOT NULL, tick INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS memories (
  id INTEGER PRIMARY KEY, char_id TEXT NOT NULL, tick INTEGER NOT NULL, type TEXT NOT NULL, text TEXT NOT NULL,
  importance REAL NOT NULL, people TEXT NOT NULL DEFAULT '[]', place TEXT, sources TEXT NOT NULL DEFAULT '[]'
);
CREATE INDEX IF NOT EXISTS idx_memories_char ON memories(char_id, tick);
CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY, tick INTEGER NOT NULL, day INTEGER NOT NULL, time TEXT NOT NULL, kind TEXT NOT NULL,
  actors TEXT NOT NULL DEFAULT '[]', place TEXT, text TEXT NOT NULL, importance REAL NOT NULL DEFAULT 3
);
CREATE INDEX IF NOT EXISTS idx_events_tick ON events(tick);
CREATE TABLE IF NOT EXISTS diaries (char_id TEXT NOT NULL, day INTEGER NOT NULL, text TEXT NOT NULL, PRIMARY KEY(char_id, day));
CREATE TABLE IF NOT EXISTS newspapers (day INTEGER PRIMARY KEY, headline TEXT NOT NULL, json TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS timeline (id INTEGER PRIMARY KEY, tick INTEGER NOT NULL, day INTEGER NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, text TEXT NOT NULL, data TEXT);
CREATE TABLE IF NOT EXISTS llm_calls (id INTEGER PRIMARY KEY AUTOINCREMENT, tick INTEGER, kind TEXT, model TEXT, tokens_in INTEGER, tokens_out INTEGER, ms INTEGER, ok INTEGER, mocked INTEGER);
`;

export interface MemoryRow {
  id: number;
  char_id: string;
  tick: number;
  type: string;
  text: string;
  importance: number;
  people: string;
  place: string | null;
  sources: string;
}

export class TownDb {
  readonly db: Database.Database;
  constructor(public readonly file: string) {
    if (file !== ':memory:') fs.mkdirSync(path.dirname(file), { recursive: true });
    this.db = new Database(file);
    this.db.pragma('journal_mode = WAL');
    this.db.pragma('synchronous = NORMAL');
    this.db.exec(SCHEMA);
    this.setMeta('schema_version', String(SCHEMA_VERSION));
  }

  setMeta(key: string, value: string) {
    this.db.prepare('INSERT OR REPLACE INTO meta(key,value) VALUES(?,?)').run(key, value);
  }
  getMeta(key: string): string | null {
    const r = this.db.prepare('SELECT value FROM meta WHERE key=?').get(key) as { value: string } | undefined;
    return r?.value ?? null;
  }

  saveState(key: string, obj: unknown, tick: number) {
    this.db.prepare('INSERT OR REPLACE INTO state(key,json,tick) VALUES(?,?,?)').run(key, JSON.stringify(obj), tick);
  }
  loadState<T>(key: string): T | null {
    const r = this.db.prepare('SELECT json FROM state WHERE key=?').get(key) as { json: string } | undefined;
    return r ? (JSON.parse(r.json) as T) : null;
  }

  /** Wipe all simulation data (admin reset). */
  reset() {
    this.db.transaction(() => {
      for (const t of ['state', 'memories', 'events', 'diaries', 'newspapers', 'timeline', 'llm_calls']) this.db.prepare(`DELETE FROM ${t}`).run();
    })();
  }

  /**
   * Keep the database from growing forever: ordinary events older than `keepTicks` are dropped
   * (important ones, importance >= 6, stay), and the audit table is trimmed to its newest rows.
   */
  prune(nowTick: number, keepTicks = 288 * 14): { events: number; calls: number } {
    const events = this.db.prepare('DELETE FROM events WHERE tick < ? AND importance < 6').run(nowTick - keepTicks).changes;
    const calls = this.db.prepare('DELETE FROM llm_calls WHERE id <= (SELECT COALESCE(MAX(id), 0) - 20000 FROM llm_calls)').run().changes;
    return { events, calls };
  }

  transaction<T>(fn: () => T): T {
    return this.db.transaction(fn)();
  }

  close() {
    this.db.close();
  }
}
