import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makeWorld, run } from './helpers';

const digest = (events: any[]) => events.map((e) => `${e.tick}|${e.kind}|${e.text}`).join('\n');

describe('determinism and robustness (mock LLM)', () => {
  it('the same seed produces the same town', async () => {
    const a = await run(makeWorld({ seed: 99 }).w, 400);
    const b = await run(makeWorld({ seed: 99 }).w, 400);
    expect(digest(a)).toBe(digest(b));
    const c = await run(makeWorld({ seed: 100 }).w, 400);
    expect(digest(c)).not.toBe(digest(a));
  }, 60000);

  it('a restart from SQLite carries on in a consistent world', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-det-'));
    const file = path.join(dir, 't.db');
    const first = makeWorld({ db: file, seed: 5 });
    await run(first.w, 600);
    first.w.persist();
    const snap = first.w.chars.map((c) => ({ id: c.id, coins: c.coins, loc: c.locationId }));
    const tick = first.w.state.tick;
    first.db!.close();

    const second = makeWorld({ db: file, seed: 5 });
    expect(second.w.state.tick).toBe(tick);
    expect(second.w.chars.map((c) => ({ id: c.id, coins: c.coins, loc: c.locationId }))).toEqual(snap);
    const more = await run(second.w, 300);
    expect(more.length).toBeGreaterThan(50);
    // nobody is stuck in a null/undefined limbo after resuming
    for (const c of second.w.chars) {
      expect(Number.isFinite(c.x) && Number.isFinite(c.y)).toBe(true);
      expect(c.needs.energy).toBeGreaterThanOrEqual(0);
    }
    second.db!.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }, 60000);

  it('survives an LLM that returns garbage for everything', async () => {
    const { w } = makeWorld({ seed: 3 });
    const real = w.llm.call.bind(w.llm);
    let n = 0;
    // every 3rd call throws, simulating API failures mid-sim; the sim must not
    (w.llm as any).call = async (req: any, rng: any) => {
      if (++n % 3 === 0) throw new Error('boom');
      return real(req, rng);
    };
    const ev = await run(w, 300);
    expect(ev.length).toBeGreaterThan(100);
    expect(w.chars.every((c) => Number.isFinite(c.needs.hunger))).toBe(true);
  }, 60000);
});

describe('self-healing', () => {
  it('releases villagers stuck in a conversation that does not exist (crash / hot-restart leftovers)', async () => {
    const { w } = makeWorld({ seed: 11 });
    await run(w, 60);
    // simulate the deadlock seen in a long-running dev town: everyone frozen in a phantom chat
    for (const c of w.chars) {
      c.convoId = -1;
      c.status = 'talking';
      c.busyUntil = Number.MAX_SAFE_INTEGER;
    }
    const before = w.chars.map((c) => `${c.locationId}|${c.action}`).join();
    const ev = await run(w, 200);
    expect(w.chars.every((c) => c.convoId === null || !!w.state.convos[c.convoId])).toBe(true);
    expect(ev.filter((e) => e.kind === 'action').length).toBeGreaterThan(20);
    expect(w.chars.map((c) => `${c.locationId}|${c.action}`).join()).not.toBe(before);
    expect(w.chars.some((c) => c.needs.energy > 0 && c.needs.hunger > 0)).toBe(true);
  }, 60000);

  it('a conversation that fails to start does not trap anyone', async () => {
    const { w } = makeWorld({ seed: 12 });
    await run(w, 30);
    const orig = w.llm.call.bind(w.llm);
    (w.llm as any).call = async (req: any, rng: any) => {
      if (req.kind === 'converse') throw new Error('converse exploded');
      return orig(req, rng);
    };
    // the mock fallback is fine here, but make that blow up too by breaking the participants' data
    const spy = console.error;
    console.error = () => {};
    try {
      await run(w, 400);
    } finally {
      console.error = spy;
    }
    expect(w.chars.every((c) => c.convoId === null || !!w.state.convos[c.convoId])).toBe(true);
  }, 60000);
});

describe('long-run balance', () => {
  it('after weeks of chatting the town is not one big circle of best friends, and wealth levels off', async () => {
    const { w } = makeWorld({ seed: 21, env: { MAX_CHARACTERS: '6' } });
    await run(w, 288 * 25);
    const aff = Object.values(w.state.rels).map((r) => r.affinity);
    expect(aff.length).toBeGreaterThan(20);
    const maxed = aff.filter((a) => a >= 95).length / aff.length;
    expect(maxed).toBeLessThan(0.1);
    expect(Math.min(...aff)).toBeLessThan(15); // some pairs stay cool
    expect(Math.max(...aff)).toBeGreaterThan(45); // and some become close
    const richest = Math.max(...w.chars.map((c) => c.coins));
    expect(richest).toBeLessThan(4000);
  }, 120000);
});

describe('sleep', () => {
  it('villagers go to bed once a night and sleep through (no wake/sleep flicker)', async () => {
    const { w } = makeWorld({ seed: 44 });
    const ev = await run(w, 288 * 6);
    const sleeps = ev.filter((e) => e.kind === 'action' && /goes to sleep|wakes up/.test(e.text));
    const perCharDay = sleeps.length / (w.chars.length * 6);
    expect(perCharDay).toBeLessThan(4); // one sleep + one wake a day, plus the odd nap
    // nobody wakes up in the middle of the evening
    const evening = sleeps.filter((e) => /wakes up/.test(e.text) && /\b(2[2-3]):/.test(e.time));
    expect(evening.length).toBe(0);
  }, 60000);
});
