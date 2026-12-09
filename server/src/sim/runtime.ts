import type { ServerMessage, TickMessage } from '@town/shared';
import type { Config } from '../config.js';
import type { TownDb } from '../db/db.js';
import type { LLMService } from '../llm/provider.js';
import { World } from './world.js';
import { runTick, type TickResult } from './engine.js';
import { itemViews, locationViews } from '../api/views.js';
import { refreshHeadlines } from './rss.js';

type Listener = (msg: ServerMessage) => void;

/** Owns the world and drives the tick loop in real time; fans results out to subscribers. */
export class SimRuntime {
  world: World;
  paused = false;
  speed = 1;
  readonly startedAt = Date.now();
  errorCount = 0;
  lastError: string | null = null;
  avgTickDurationMs = 0;
  private consecutiveErrors = 0;
  private timer: NodeJS.Timeout | null = null;
  private running = false;
  private listeners = new Set<Listener>();
  private visitors = 0;
  /** keys → last time (ms) a visitor was seen, for "sleep when nobody is watching" */
  private lastVisitorAt = Date.now();

  constructor(
    public cfg: Config,
    public db: TownDb | null,
    public llm: LLMService,
  ) {
    this.world = World.create(cfg, db, llm);
    if (db) {
      const ins = db.db.prepare('INSERT INTO llm_calls (tick, kind, model, tokens_in, tokens_out, ms, ok, mocked) VALUES (?,?,?,?,?,?,?,0)');
      llm.recorder = (r) => {
        ins.run(this.world.state.tick, r.kind, r.model, r.tokensIn, r.tokensOut, r.ms, r.ok ? 1 : 0);
      };
    }
  }

  // ---- visitors ----------------------------------------------------------
  visitorCount(): number {
    return this.visitors;
  }
  visitorJoined() {
    this.visitors++;
    this.lastVisitorAt = Date.now();
    this.broadcast({ type: 'visitors', n: this.visitors });
    if (this.visitors === 1 && this.running) this.kick();
  }
  visitorLeft() {
    this.visitors = Math.max(0, this.visitors - 1);
    this.lastVisitorAt = Date.now();
    this.broadcast({ type: 'visitors', n: this.visitors });
  }

  // ---- subscriptions -------------------------------------------------------
  subscribe(fn: Listener): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
  broadcast(msg: ServerMessage) {
    for (const l of this.listeners) {
      try {
        l(msg);
      } catch {
        /* a dead socket must not stop the sim */
      }
    }
  }

  effectiveTickMs(): number {
    let ms = this.cfg.tickMs / Math.max(0.05, this.speed);
    // "sleep when nobody is watching": slow the world right down (and cut LLM spend)
    if (this.cfg.idleSlowdown > 1 && this.visitors === 0 && Date.now() - this.lastVisitorAt > 60_000) ms *= this.cfg.idleSlowdown;
    return ms;
  }

  // ---- loop ------------------------------------------------------------------
  start() {
    if (this.running) return;
    this.running = true;
    this.startRss();
    this.schedule(this.effectiveTickMs());
  }
  private rssTimer: NodeJS.Timeout | null = null;
  private startRss() {
    if (!this.cfg.rssUrl || this.rssTimer) return;
    const go = () => void refreshHeadlines(this.world, this.cfg.rssUrl);
    go();
    this.rssTimer = setInterval(go, this.cfg.rssEveryMin * 60_000);
    this.rssTimer.unref?.();
  }
  stop() {
    if (this.rssTimer) clearInterval(this.rssTimer);
    this.rssTimer = null;
    this.running = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.world.persist();
  }
  /** Re-arm the timer right now (used after unpausing / speed changes). */
  kick() {
    if (!this.running) return;
    if (this.timer) clearTimeout(this.timer);
    this.schedule(0);
  }
  private schedule(ms: number) {
    this.timer = setTimeout(() => void this.loop(), ms);
  }

  private tickMessage(r: TickResult): TickMessage {
    return {
      type: 'tick',
      tick: r.tick,
      time: r.time,
      weather: r.weather,
      tickMs: this.effectiveTickMs(),
      paused: this.paused,
      speed: this.speed,
      chars: r.chars,
      events: r.events,
      items: itemViews(this.world),
      locations: locationViews(this.world),
    };
  }

  /** The last day or so of per-tick positions, so visitors can watch a time-lapse of what they missed. */
  readonly frames: Array<Pick<TickMessage, 'tick' | 'time' | 'weather' | 'chars'>> = [];
  static readonly MAX_FRAMES = 300;
  replay() {
    return { minutesPerTick: this.cfg.tickGameMinutes, frames: this.frames };
  }

  /** Run one tick now and broadcast it (also used by tests and the admin "step" endpoint). */
  async step(): Promise<TickResult> {
    const r = await runTick(this.world);
    this.frames.push({ tick: r.tick, time: r.time, weather: r.weather, chars: r.chars });
    if (this.frames.length > SimRuntime.MAX_FRAMES) this.frames.splice(0, this.frames.length - SimRuntime.MAX_FRAMES);
    this.broadcast(this.tickMessage(r));
    return r;
  }

  private async loop() {
    if (!this.running) return;
    const t0 = performance.now();
    if (!this.paused) {
      try {
        await this.step();
        this.consecutiveErrors = 0;
      } catch (e: any) {
        this.errorCount++;
        this.consecutiveErrors++;
        this.lastError = String(e?.stack ?? e).slice(0, 400);
        console.error('[sim] tick failed:', e);
      }
    }
    const dur = performance.now() - t0;
    this.avgTickDurationMs = this.avgTickDurationMs ? this.avgTickDurationMs * 0.9 + dur * 0.1 : dur;
    const backoff = this.consecutiveErrors ? Math.min(30_000, 500 * 2 ** this.consecutiveErrors) : 0;
    this.schedule(Math.max(10, this.effectiveTickMs() - dur) + backoff);
  }

  // ---- admin ---------------------------------------------------------------------
  pause() {
    this.paused = true;
    this.broadcast({ type: 'visitors', n: this.visitors });
  }
  resume() {
    this.paused = false;
    this.kick();
  }
  setSpeed(x: number) {
    this.speed = Math.max(0.1, Math.min(60, x));
    this.kick();
  }
  async reset() {
    const wasRunning = this.running;
    this.running = false;
    if (this.timer) clearTimeout(this.timer);
    this.db?.reset();
    this.world = World.create({ ...this.cfg }, this.db, this.llm);
    this.frames.length = 0;
    this.broadcast({ type: 'reset' });
    this.running = wasRunning;
    if (wasRunning) this.schedule(this.effectiveTickMs());
  }
}
