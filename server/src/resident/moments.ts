import type { Resident } from './resident.js';
import { cutWords } from './text.js';

/**
 * Highlights: the notable moments of the Resident's life, each with where it happened, how intense it was and a short trail of
 * where it had just been (so the client can fly to it and replay it). Written by the Resident's own code, never from visitor text.
 */
export interface Moment { id: number; tick: number; day: number; label: string; kind: string; title: string; text: string; x: number; y: number; intensity: number; mood: string; trail: Array<[number, number]> }

const SCHEMA = `CREATE TABLE IF NOT EXISTS moments (id INTEGER PRIMARY KEY AUTOINCREMENT, tick INTEGER NOT NULL, day INTEGER NOT NULL, label TEXT NOT NULL, kind TEXT NOT NULL, title TEXT NOT NULL, text TEXT NOT NULL, x REAL NOT NULL, y REAL NOT NULL, intensity INTEGER NOT NULL DEFAULT 3, mood TEXT NOT NULL DEFAULT '', trail TEXT NOT NULL DEFAULT '[]');
CREATE INDEX IF NOT EXISTS idx_moments_tick ON moments(tick);`;

export class Moments {
  private trailBuf: Array<[number, number]> = [];
  /** called by listeners (ntfy etc.) when a moment is recorded */
  onAdd: Array<(m: Moment) => void> = [];
  constructor(private r: Resident) { r.mem.db.exec(SCHEMA); }
  sample() { const me = this.r.engine.me; const p: [number, number] = [Math.round(me.x * 10) / 10, Math.round(me.y * 10) / 10]; const last = this.trailBuf[this.trailBuf.length - 1]; if (!last || last[0] !== p[0] || last[1] !== p[1]) { this.trailBuf.push(p); if (this.trailBuf.length > 14) this.trailBuf.shift(); } }
  add(m: { kind: string; title: string; text: string; intensity?: number; x?: number; y?: number }): Moment {
    const e = this.r.engine, t = e.time;
    const row = { tick: e.tick, day: t.day, label: t.label, kind: m.kind, title: cutWords(m.title, 80), text: cutWords(m.text, 400), x: m.x ?? e.me.x, y: m.y ?? e.me.y, intensity: Math.max(1, Math.min(10, Math.round(m.intensity ?? 4))), mood: e.me.mood.word, trail: this.trailBuf.slice() };
    const id = Number(this.r.mem.db.prepare('INSERT INTO moments(tick,day,label,kind,title,text,x,y,intensity,mood,trail) VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(row.tick, row.day, row.label, row.kind, row.title, row.text, row.x, row.y, row.intensity, row.mood, JSON.stringify(row.trail)).lastInsertRowid);
    const full = { id, ...row };
    for (const f of this.onAdd) { try { f(full); } catch { /* alerts never stop a life */ } }
    this.r.emit('moment', { id, kind: row.kind, title: row.title, text: row.text, intensity: row.intensity });
    return full;
  }
  private map(x: any): Moment { return { ...x, trail: JSON.parse(x.trail || '[]') }; }
  list(opts: { sinceTick?: number; minIntensity?: number; limit?: number; kind?: string } = {}): Moment[] {
    const where = ['tick > ?', 'intensity >= ?']; const args: any[] = [opts.sinceTick ?? -1, opts.minIntensity ?? 1];
    if (opts.kind) { where.push('kind = ?'); args.push(opts.kind); }
    args.push(Math.min(500, opts.limit ?? 100));
    return (this.r.mem.db.prepare(`SELECT * FROM moments WHERE ${where.join(' AND ')} ORDER BY id DESC LIMIT ?`).all(...args) as any[]).map((x) => this.map(x));
  }
  get(id: number): Moment | null { const x = this.r.mem.db.prepare('SELECT * FROM moments WHERE id=?').get(id) as any; return x ? this.map(x) : null; }
  count() { return (this.r.mem.db.prepare('SELECT COUNT(*) c FROM moments').get() as any).c as number; }
}
