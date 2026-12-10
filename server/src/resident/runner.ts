import type { Resident } from './resident.js';
import { publicState } from './api.js';

/** Real-time pacing for the Resident: one engine tick per `secondsPerTick`, never stalling on a failed step. */
export class ResidentRunner {
  paused = false;
  lastError: string | null = null;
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
        try { await this.r.step(); this.lastError = null; } catch (e: any) { this.lastError = String(e?.stack ?? e).slice(0, 600); console.error('[resident] step failed (continuing):', e?.message ?? e); }
        if (this.subs.size) this.broadcast({ type: 'state', state: publicState(this.r, this.paused) });
      }
      const target = Math.max(this.opts.minDelayMs ?? 40, this.r.secondsPerTick * 1000);
      this.timer = setTimeout(loop, Math.max(10, target - (Date.now() - t0)));
    };
    this.timer = setTimeout(loop, 50);
  }
  stop() { this.stopped = true; if (this.timer) clearTimeout(this.timer); this.timer = null; }
}
