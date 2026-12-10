import type { Resident } from './resident.js';
import type { Moment } from './moments.js';

/**
 * Optional phone alerts through ntfy for surprising moments. OFF unless RESIDENT_NTFY_TOPIC is set (the topic is a secret-ish name, so it
 * only ever comes from the environment). Messages contain only the Resident's own public highlight text, never private notes or visitor text.
 */
export interface AlertOpts { topic?: string; url?: string; minIntensity?: number; publicUrl?: string; fetchImpl?: typeof fetch; now?: () => number }
export class Alerts {
  enabled: boolean; sent = 0; last = 0; lastError = '';
  constructor(private r: Resident, private o: AlertOpts) { this.enabled = !!o.topic; if (this.enabled) r.moments.onAdd.push((m) => { void this.onMoment(m); }); }
  static fromEnv(r: Resident, env: NodeJS.ProcessEnv = process.env) {
    return new Alerts(r, { topic: env.RESIDENT_NTFY_TOPIC?.trim() || undefined, url: env.RESIDENT_NTFY_URL?.trim() || 'https://ntfy.sh', minIntensity: Number(env.RESIDENT_NTFY_MIN) || 8, publicUrl: env.RESIDENT_PUBLIC_URL?.trim() || undefined });
  }
  async onMoment(m: Moment) {
    if (!this.enabled || m.intensity < (this.o.minIntensity ?? 8)) return;
    const now = (this.o.now ?? Date.now)(); const gap = m.intensity >= 10 ? 5 * 60_000 : 20 * 60_000;
    if (now - this.last < gap) return;
    this.last = now;
    await this.send(`${this.r.me.name ?? 'The Resident'}: ${m.title}`, m.text.slice(0, 200), m.intensity >= 9 ? 4 : 3);
  }
  /** Owner-only alert (e.g. something waits for approval). */
  async notify(title: string, message: string, priority = 4) { if (this.enabled) await this.send(title, message, priority); }
  private async send(title: string, message: string, priority: number) {
    try {
      const res = await (this.o.fetchImpl ?? fetch)(this.o.url!, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ topic: this.o.topic, title, message, priority, tags: ['sparkles'], ...(this.o.publicUrl ? { click: this.o.publicUrl } : {}) }), signal: AbortSignal.timeout(8000) });
      if (!res.ok) throw new Error(`ntfy ${res.status}`);
      this.sent++; this.lastError = '';
    } catch (e: any) { this.lastError = String(e?.message ?? e).slice(0, 120); }
  }
}
