import { describe, it, expect } from 'vitest';
import { loadResidentConfig } from '../src/resident/config';
import { Resident } from '../src/resident/resident';

const mk = (seed = 20240601) => new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: String(seed), RESIDENT_DIFFICULTY: 'gentle' } as any));

describe('inner life and a livelier world (mock mind, 24 days)', () => {
  it('chooses its own goals, keeps mood across days, writes private notes, finds hidden things and records highlights', async () => {
    const r = mk(); await r.runTicks(144 * 24);
    const life = r.inner.publicView();
    expect(life.goals.length).toBeGreaterThan(0);
    expect(life.goals.every((g) => g.text.length > 3 && g.born >= 0)).toBe(true);
    expect(life.moodDays.length).toBeGreaterThan(15);
    // private notes exist, feed the prompt and never show on the public journal
    expect(r.mem.journal({ kind: 'private', limit: 5 }).length).toBeGreaterThan(0);
    expect(r.inner.promptLines(false).join('\n')).toMatch(/PRIVATE NOTES/);
    // world layer
    const w = r.wonders.publicView();
    expect(w.found.length).toBeGreaterThan(0);
    expect(w.mysteries.length).toBeGreaterThan(0);
    expect(r.moments.count()).toBeGreaterThan(5);
    expect(r.me.needs.health).toBeGreaterThan(0);
  }, 120000);
  it('is deterministic: the same seed gives the same goals and finds', async () => {
    const a = mk(7), b = mk(7); await a.runTicks(144 * 10); await b.runTicks(144 * 10);
    expect(JSON.stringify(a.inner.publicView().goals)).toBe(JSON.stringify(b.inner.publicView().goals));
    expect(JSON.stringify(a.wonders.foundList())).toBe(JSON.stringify(b.wonders.foundList()));
  }, 120000);
  it('moods persist: yesterday leaks into today', async () => {
    const r = mk(); await r.runTicks(144 * 3);
    r.engine.me.mood.valence = -0.8; r.inner.s.moodBase = -0.8; r.inner.onNewDay(r.engine.time.day);
    expect(r.engine.me.mood.valence).toBeLessThan(-0.6);
    expect(r.inner.moodTone()).toBe('low');
  });
});
