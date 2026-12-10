import type { Resident } from './resident.js';
import type { Moment } from './moments.js';
import type { PushService } from './push.js';

/**
 * Phone alerts. Two channels, both optional:
 *  - ntfy (RESIDENT_NTFY_TOPIC [+ RESIDENT_NTFY_SERVER], the owner's private topic, only ever from the environment)
 *  - Web Push to installed PWAs (see push.ts)
 * Events: approval request, surprising moment, daily summary, service trouble, test.
 * Safety valves: at most `maxPerHour` alerts an hour (approvals have their own bucket), identical alerts are collapsed, quiet hours mute everything.
 * Alerts only ever carry the Resident's own public text, never private notes, visitor text, secrets or env contents.
 */
export type AlertKind = 'approval' | 'moment' | 'daily' | 'trouble' | 'test';
export interface SentRecord { ts: number; kind: AlertKind; channels: string[]; title: string; message: string; click: string | null; ok: boolean; error?: string }
export interface Quiet { from: number; to: number }
export interface AlertOpts {
  topic?: string; server?: string; publicUrl?: string; minIntensity?: number; maxPerHour?: number; quiet?: Quiet | null; tz?: string;
  push?: PushService | null; fetchImpl?: typeof fetch; now?: () => number;
}

const PRIORITY: Record<AlertKind, number> = { approval: 4, moment: 3, daily: 2, trouble: 4, test: 3 };
const TAGS: Record<AlertKind, string[]> = { approval: ['raised_hand'], moment: ['sparkles'], daily: ['scroll'], trouble: ['warning'], test: ['white_check_mark'] };
/** who gets web-push copies: moments and the daily story are public-interest; the rest is for the owner only */
const PUBLIC_KINDS = new Set<AlertKind>(['moment', 'daily']);

export function parseQuiet(v: string | undefined | null): Quiet | null {
  const m = /^\s*(\d{1,2})\s*[-–]\s*(\d{1,2})\s*$/.exec(v ?? '');
  if (!m) return null;
  const from = Number(m[1]), to = Number(m[2]);
  return from <= 23 && to <= 23 && from !== to ? { from, to } : null;
}

export class Alerts {
  sent = 0;
  lastError = '';
  quiet: Quiet | null;
  private log: SentRecord[] = [];
  private recent: number[] = [];
  private recentApprovals: number[] = [];
  private seen = new Map<string, number>();
  private origin = '';
  private lastTrouble = 0;

  constructor(private r: Resident, private o: AlertOpts) {
    const saved = r.mem.loadState<{ log: SentRecord[]; quiet?: Quiet | null; origin?: string; sent?: number }>('notify');
    this.log = saved?.log ?? [];
    this.sent = saved?.sent ?? this.log.filter((x) => x.ok).length;
    this.quiet = saved && 'quiet' in saved ? saved.quiet ?? null : o.quiet ?? null;
    this.origin = saved?.origin ?? '';
    r.moments.onAdd.push((m) => { void this.onMoment(m); });
  }

  static fromEnv(r: Resident, env: NodeJS.ProcessEnv = process.env, push: PushService | null = null) {
    return new Alerts(r, {
      topic: env.RESIDENT_NTFY_TOPIC?.trim() || undefined,
      server: env.RESIDENT_NTFY_SERVER?.trim() || env.RESIDENT_NTFY_URL?.trim() || 'https://ntfy.sh',
      minIntensity: Number(env.RESIDENT_NTFY_MIN) || 8,
      publicUrl: env.RESIDENT_PUBLIC_URL?.trim() || undefined,
      maxPerHour: Number(env.RESIDENT_NTFY_MAX_PER_HOUR) || 6,
      quiet: parseQuiet(env.RESIDENT_NTFY_QUIET),
      tz: env.RESIDENT_NTFY_TZ?.trim() || 'UTC',
      push,
    });
  }

  get enabled() { return !!this.o.topic || !!this.o.push?.enabled; }
  get ntfyEnabled() { return !!this.o.topic; }
  get topic() { return this.o.topic ?? ''; }
  get server() { return this.o.server ?? 'https://ntfy.sh'; }
  get tz() { return this.o.tz ?? 'UTC'; }
  get maxPerHour() { return this.o.maxPerHour ?? 6; }
  private now() { return (this.o.now ?? Date.now)(); }
  history(n = 20): SentRecord[] { return this.log.slice(-n).reverse(); }

  /** The public address, for links in alerts: RESIDENT_PUBLIC_URL, else the address the owner last used to open the panel. */
  baseUrl(): string { return (this.o.publicUrl || this.origin || '').replace(/\/+$/, ''); }
  learnOrigin(origin: string) {
    if (!/^https?:\/\/[a-z0-9.-]+(:\d+)?$/i.test(origin) || /localhost|127\.0\.0\.1/.test(origin) || origin === this.origin) return;
    this.origin = origin;
    this.persist();
  }
  setQuiet(q: Quiet | null) { this.quiet = q; this.persist(); }
  private persist() { this.r.mem.saveState('notify', { log: this.log.slice(-40), quiet: this.quiet, origin: this.origin, sent: this.sent }, this.r.engine.tick); }

  inQuietHours(): boolean {
    if (!this.quiet) return false;
    let h: number;
    try { h = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hour12: false, timeZone: this.tz }).format(new Date(this.now()))) % 24; } catch { h = new Date(this.now()).getUTCHours(); }
    const { from, to } = this.quiet;
    return from < to ? h >= from && h < to : h >= from || h < to;
  }

  // ---------------------------------------------------------------- events
  async onMoment(m: Moment) {
    if (!this.enabled || m.intensity < (this.o.minIntensity ?? 8)) return;
    await this.send('moment', `${this.r.me.name ?? 'The Resident'}: ${m.title}`, m.text.slice(0, 200), `/#moment=${m.id}`, `moment:${m.id}`, m.intensity >= 9 ? 4 : 3);
  }
  /** an approval is waiting: the detail stays in the panel, the alert only carries the title */
  async approval(title: string, id?: number) {
    await this.send('approval', 'Approval needed', title.slice(0, 120), '/panel#approvals', `approval:${id ?? title}`);
  }
  async daily(text: string, day: number) {
    await this.send('daily', `${this.r.me.name ?? 'The Resident'}: day ${day + 1}`, text.slice(0, 220), '/#feed', `daily:${day}`);
  }
  /** something is wrong with the service itself (resting at the budget cap, repeated errors) */
  async trouble(key: string, message: string) {
    await this.send('trouble', 'The Resident needs a look', message.slice(0, 200), '/panel', `trouble:${key}`);
  }
  async test() {
    return this.send('test', 'Test notification', `${this.r.me.name ?? 'The Resident'} says hello. If you can read this, alerts work.`, '/panel', `test:${this.now()}`, undefined, true);
  }
  /** back-compat for older callers */
  async notify(title: string, message: string, _priority = 4) { await this.send('approval', title, message, '/panel#approvals', `notify:${title}:${message}`); }

  // ---------------------------------------------------------------- delivery
  private async send(kind: AlertKind, title: string, message: string, path: string, key: string, priority?: number, force = false): Promise<SentRecord | null> {
    if (!this.enabled) return null;
    const now = this.now();
    if (!force) {
      if (this.inQuietHours()) return null;
      const dedupeMs = kind === 'trouble' ? 3 * 3600_000 : kind === 'approval' ? 12 * 3600_000 : 6 * 3600_000;
      const last = this.seen.get(key);
      if (last !== undefined && now - last < dedupeMs) return null;
      const bucket = kind === 'approval' ? this.recentApprovals : this.recent;
      while (bucket.length && now - bucket[0] > 3600_000) bucket.shift();
      if (bucket.length >= this.maxPerHour) return null;
      // spread moments out: no more than one every few minutes even when the hourly cap is not reached
      if (kind === 'moment' && this.recent.length && now - this.recent[this.recent.length - 1] < 4 * 60_000) return null;
      bucket.push(now);
    }
    this.seen.set(key, now);
    if (this.seen.size > 300) for (const [k, t] of this.seen) if (now - t > 24 * 3600_000) this.seen.delete(k);
    const base = this.baseUrl();
    const click = base ? base + path : null;
    const channels: string[] = [];
    let ok = false, error = '';
    if (this.o.topic) {
      channels.push('ntfy');
      try {
        const res = await (this.o.fetchImpl ?? fetch)(this.server, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ topic: this.o.topic, title, message, priority: priority ?? PRIORITY[kind], tags: TAGS[kind], ...(click ? { click } : {}) }), signal: AbortSignal.timeout(8000) });
        if (!res.ok) throw new Error(`ntfy ${res.status}`);
        ok = true;
      } catch (e: any) { error = String(e?.message ?? e).slice(0, 120); }
    }
    if (this.o.push?.enabled) {
      try {
        const n = await this.o.push.broadcast({ title, body: message, url: path, tag: kind }, PUBLIC_KINDS.has(kind) ? 'all' : 'owner');
        if (n.sent) { channels.push(`push×${n.sent}`); ok = true; }
        if (n.failed && !n.sent && !ok) error = error || `web push failed for ${n.failed}`;
      } catch (e: any) { error = error || String(e?.message ?? e).slice(0, 120); }
    }
    const rec: SentRecord = { ts: now, kind, channels, title, message, click, ok, ...(error ? { error } : {}) };
    this.log.push(rec);
    if (this.log.length > 60) this.log.shift();
    if (ok) { this.sent++; this.lastError = ''; } else if (error) this.lastError = error;
    this.persist();
    return rec;
  }
}
