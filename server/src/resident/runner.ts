import type { Resident } from './resident.js';
import { publicState } from './api.js';

/** Real-time pacing for the Resident: one engine tick per `secondsPerTick`, never stalling on a failed step. */
export class ResidentRunner {
  paused = false;
  /** while the Resident sleeps nothing needs deciding, so the night is fast-forwarded for anyone watching (RESIDENT_SLEEP_FF, default 4, 1 = off) */
  ff = false;
  sleepFf = Math.max(1, Math.min(12, Number(process.env.RESIDENT_SLEEP_FF ?? 4) || 4));
  lastError: string | null = null;
  private failStreak = 0;
  private timer: NodeJS.Timeout | null = null;
  private stopped = true;
  private subs = new Set<(m: unknown) => void>();
  constructor(private r: Resident, private opts: { minDelayMs?: number } = {}) {
    r.listeners.push((ev) => this.broadcast({ type: 'event', event: ev.type, data: ev.data }));
  }
  subscribe(fn: (m: unknown) => void) { this.subs.add(fn); return () => this.subs.delete(fn); }
  private broadcast(m: unknown) { for (const s of this.subs) { try { s(m); } catch { /* ignore */ } } }
  pause() { this.paused = true; }
  resume() { this.paused = false; }
  get running() { return !this.stopped; }
  start() {
    if (!this.stopped) return;
    this.stopped = false;
    const loop = async () => {
      if (this.stopped) return;
      const t0 = Date.now();
      if (!this.paused) {
        try { await this.r.step(); this.lastError = null; this.failStreak = 0; } catch (e: any) { this.lastError = String(e?.stack ?? e).slice(0, 600); console.error('[resident] step failed (continuing):', e?.message ?? e); if (++this.failStreak === 5) void this.r.alerts?.trouble('errors', 'Five steps in a row failed. It is still trying; check the service log.'); }
        this.ff = this.sleepFf > 1 && this.r.me.status === 'sleeping';
        if (this.subs.size) this.broadcast({ type: 'state', state: publicState(this.r, this.paused, this.ff) });
      }
      const target = Math.max(this.opts.minDelayMs ?? 40, (this.r.secondsPerTick * 1000) / (this.ff ? this.sleepFf : 1));
      this.timer = setTimeout(loop, Math.max(10, target - (Date.now() - t0)));
    };
    this.timer = setTimeout(loop, 50);
  }
  stop() { this.stopped = true; if (this.timer) clearTimeout(this.timer); this.timer = null; }
}
