import type Database from 'better-sqlite3';
import * as webpush from 'web-push';

/**
 * Web Push for the installed web app (PWA). VAPID keys come from the environment only (RESIDENT_VAPID_PUBLIC / RESIDENT_VAPID_PRIVATE,
 * generated once on the server by deploy/gen-vapid.sh); without them push is simply off.
 * Subscriptions live in SQLite. Expired ones (404/410) are removed at once, flaky ones after 5 failures in a row.
 * The push endpoint is a URL the browser gives us and we then POST to, so only the real browser push services are accepted (no SSRF).
 */
export type PushRole = 'owner' | 'public';
export interface PushSub { endpoint: string; keys: { p256dh: string; auth: string } }
export interface PushPayload { title: string; body: string; url: string; tag?: string }
export type PushSender = (sub: PushSub, payload: string, opts: { TTL: number; urgency: 'low' | 'normal' | 'high' }) => Promise<{ statusCode?: number }>;

const ALLOWED_ENDPOINT = /^https:\/\/(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|[a-z0-9-]+\.push\.apple\.com|web\.push\.apple\.com|[a-z0-9.-]+\.notify\.windows\.com)\//i;
const B64URL = /^[A-Za-z0-9_-]{8,200}={0,2}$/;
export const MAX_PUBLIC_SUBS = 300;

export interface PushOpts { publicKey?: string; privateKey?: string; subject?: string; sender?: PushSender; now?: () => number }

export class PushService {
  readonly enabled: boolean;
  readonly publicKey: string;
  private sender: PushSender;
  constructor(private db: Database.Database, private o: PushOpts = {}) {
    db.exec('CREATE TABLE IF NOT EXISTS push_subs (endpoint TEXT PRIMARY KEY, p256dh TEXT, auth TEXT, role TEXT, created INTEGER, fails INTEGER DEFAULT 0, last_ok INTEGER DEFAULT 0)');
    this.publicKey = o.publicKey ?? '';
    this.enabled = !!(o.publicKey && o.privateKey) || !!o.sender;
    const subject = o.subject || 'mailto:resident@example.invalid';
    this.sender =
      o.sender ??
      (async (sub, payload, opts) => {
        const r = await webpush.sendNotification(sub, payload, { TTL: opts.TTL, urgency: opts.urgency, vapidDetails: { subject, publicKey: o.publicKey!, privateKey: o.privateKey! } });
        return { statusCode: r.statusCode };
      });
  }

  static fromEnv(db: Database.Database, env: NodeJS.ProcessEnv = process.env) {
    return new PushService(db, { publicKey: env.RESIDENT_VAPID_PUBLIC?.trim() || undefined, privateKey: env.RESIDENT_VAPID_PRIVATE?.trim() || undefined, subject: env.RESIDENT_VAPID_SUBJECT?.trim() || (env.RESIDENT_PUBLIC_URL?.startsWith('https://') ? env.RESIDENT_PUBLIC_URL.trim() : undefined) });
  }

  validate(sub: any): PushSub | null {
    if (!sub || typeof sub.endpoint !== 'string' || sub.endpoint.length > 600 || !ALLOWED_ENDPOINT.test(sub.endpoint)) return null;
    const k = sub.keys;
    if (!k || typeof k.p256dh !== 'string' || typeof k.auth !== 'string' || !B64URL.test(k.p256dh) || !B64URL.test(k.auth)) return null;
    return { endpoint: sub.endpoint, keys: { p256dh: k.p256dh, auth: k.auth } };
  }
  subscribe(sub: unknown, role: PushRole): { ok: boolean; error?: string } {
    if (!this.enabled) return { ok: false, error: 'push is not set up on this server' };
    const s = this.validate(sub);
    if (!s) return { ok: false, error: 'that does not look like a browser push subscription' };
    const existing = this.db.prepare('SELECT role FROM push_subs WHERE endpoint=?').get(s.endpoint) as any;
    if (!existing && role === 'public' && this.count('public') >= MAX_PUBLIC_SUBS) return { ok: false, error: 'too many subscribers right now' };
    // a public request can never downgrade or hijack an owner subscription
    const roleToStore: PushRole = existing?.role === 'owner' ? 'owner' : role;
    this.db.prepare('INSERT INTO push_subs(endpoint,p256dh,auth,role,created,fails) VALUES(?,?,?,?,?,0) ON CONFLICT(endpoint) DO UPDATE SET p256dh=excluded.p256dh, auth=excluded.auth, role=?, fails=0').run(s.endpoint, s.keys.p256dh, s.keys.auth, roleToStore, (this.o.now ?? Date.now)(), roleToStore);
    return { ok: true };
  }
  unsubscribe(endpoint: string) { this.db.prepare('DELETE FROM push_subs WHERE endpoint=?').run(endpoint); }
  count(role?: PushRole): number {
    return (role ? this.db.prepare('SELECT COUNT(*) c FROM push_subs WHERE role=?').get(role) : this.db.prepare('SELECT COUNT(*) c FROM push_subs').get() as any).c as number;
  }

  /** Send to the owner's devices only, or to everyone who subscribed. Returns how many went out, failed and were dropped as expired. */
  async broadcast(p: PushPayload, audience: 'all' | 'owner'): Promise<{ sent: number; failed: number; removed: number }> {
    const rows = (audience === 'owner' ? this.db.prepare("SELECT * FROM push_subs WHERE role='owner'").all() : this.db.prepare('SELECT * FROM push_subs').all()) as any[];
    const body = JSON.stringify({ title: p.title.slice(0, 80), body: p.body.slice(0, 240), url: p.url, tag: p.tag ?? 'resident' });
    let sent = 0, failed = 0, removed = 0;
    for (const row of rows) {
      try {
        await this.sender({ endpoint: row.endpoint, keys: { p256dh: row.p256dh, auth: row.auth } }, body, { TTL: 3600, urgency: p.tag === 'approval' || p.tag === 'trouble' ? 'high' : 'normal' });
        sent++;
        this.db.prepare('UPDATE push_subs SET fails=0, last_ok=? WHERE endpoint=?').run((this.o.now ?? Date.now)(), row.endpoint);
      } catch (e: any) {
        const code = Number(e?.statusCode ?? e?.status ?? 0);
        if (code === 404 || code === 410) { this.unsubscribe(row.endpoint); removed++; continue; }
        failed++;
        if (row.fails + 1 >= 5) { this.unsubscribe(row.endpoint); removed++; } else this.db.prepare('UPDATE push_subs SET fails=fails+1 WHERE endpoint=?').run(row.endpoint);
      }
    }
    return { sent, failed, removed };
  }
}
