import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makeWorld, run } from './helpers';
import { TownDb } from '../src/db/db';

describe('headless simulation', () => {
  it('runs 300 ticks without crashes or validation errors and is varied', async () => {
    const { w, llm } = makeWorld();
    const events = await run(w, 300);
    expect(w.state.stats.validationErrors).toBe(0);
    expect(llm.stats.validationErrors).toBe(0);
    expect(w.state.stats.fallbacks).toBe(0);
    const kinds = new Set(events.map((e) => e.kind));
    for (const k of ['move', 'say', 'action', 'conversation']) expect(kinds.has(k), k).toBe(true);
    // variety: many distinct sentences
    expect(new Set(events.map((e) => e.text)).size).toBeGreaterThan(150);
    // saves LLM calls: well under one call per character-tick
    const rate = w.state.stats.llmDecisionCalls / (w.state.stats.ticksRun * w.chars.length);
    expect(rate).toBeLessThan(0.5);
  });

  it('characters follow their jobs on schedule', async () => {
    const { w } = makeWorld();
    const seen: Record<string, boolean> = {};
    for (let i = 0; i < 288; i++) {
      await run(w, 1);
      for (const c of w.chars) {
        const job = c.profile.job;
        if (job && c.status === 'working' && c.locationId === job.location) {
          expect(w.time.hour, `${c.id} worked outside hours`).toBeGreaterThanOrEqual(job.start);
          expect(w.time.hour).toBeLessThan(job.end + 1);
          seen[c.id] = true;
        }
      }
    }
    for (const id of ['mira', 'odd', 'juniper', 'fenn', 'pip']) expect(seen[id], `${id} never worked`).toBe(true);
  });

  it('characters walk between places over several ticks (never teleport)', async () => {
    const { w } = makeWorld();
    const last: Record<string, { x: number; y: number }> = {};
    for (let i = 0; i < 200; i++) {
      await run(w, 1);
      for (const c of w.chars) {
        const p = last[c.id];
        if (p) expect(Math.hypot(c.x - p.x, c.y - p.y)).toBeLessThanOrEqual(c.speed * 1.5 + 0.01);
        last[c.id] = { x: c.x, y: c.y };
      }
    }
  });

  it('nobody enters someone else\'s house', async () => {
    const { w } = makeWorld();
    for (let i = 0; i < 400; i++) {
      await run(w, 1);
      for (const c of w.chars) {
        const l = w.locationOf(c.x, c.y);
        if (l?.kind === 'house') expect(l.id, `${c.id} in ${l.id}`).toBe(c.profile.home);
      }
    }
  });
});

describe('persistence', () => {
  it('resumes exactly where it left off after a restart', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-'));
    const f1 = path.join(dir, 'a.db');
    const f2 = path.join(dir, 'b.db');
    // uninterrupted run
    const a = makeWorld({ db: f1 });
    await run(a.w, 120);
    const snapA = a.w.chars.map((c) => [c.id, c.x, c.y, c.status, c.coins, Math.round(c.needs.hunger * 100)]);
    const memA = a.w.memories.count();
    a.db!.close();
    // interrupted run: 60 ticks, close, reopen, 60 more
    const b1 = makeWorld({ db: f2 });
    await run(b1.w, 60);
    b1.db!.close();
    const b2 = makeWorld({ db: f2 });
    expect(b2.w.state.tick).toBe(60);
    expect(b2.w.memories.count()).toBeGreaterThan(0);
    await run(b2.w, 60);
    const snapB = b2.w.chars.map((c) => [c.id, c.x, c.y, c.status, c.coins, Math.round(c.needs.hunger * 100)]);
    expect(snapB).toEqual(snapA);
    expect(b2.w.memories.count()).toBe(memA);
    b2.db!.close();
    const check = new TownDb(f2);
    expect((check.db.prepare('SELECT COUNT(*) n FROM events').get() as any).n).toBeGreaterThan(50);
    check.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
});
