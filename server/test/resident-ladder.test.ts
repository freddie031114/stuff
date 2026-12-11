import { describe, it, expect } from 'vitest';
import { Resident } from '../src/resident/resident';
import { loadResidentConfig } from '../src/resident/config';
import { RUNGS } from '../src/resident/ladder';
import { storyFeed } from '../src/resident/story';

const mk = (seed = 41) => new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: String(seed), RESIDENT_DIFFICULTY: 'gentle' } as any));
const BANNED = /\b(AI|A\.I\.|simulation|simulated|artificial|language model|the model|the server|the owner|tokens?|programme?d?)\b/;

describe('wonders ladder', () => {
  it('has a long list of unique rungs, none with outside-world words', () => {
    expect(RUNGS.length).toBeGreaterThanOrEqual(40);
    expect(new Set(RUNGS.map((x) => x.id)).size).toBe(RUNGS.length);
    for (const x of RUNGS) for (const t of [x.title, x.line, x.goal, x.why]) expect(t).not.toMatch(BANNED);
  });
  it('unlocks rungs from real state, records the day once, makes a moment and a celebration, and never repeats', async () => {
    const r = mk(); await r.runTicks(40);
    const before = r.ladder.s.order.length;
    r.verbs.s.raft = true; r.verbs.s.beacons.push({ id: 1, x: 3, y: 3, day: 1 } as any); r.ladder.s.lastCheck = -99; r.ladder.tick();
    expect(r.ladder.s.done.boat?.day).toBeDefined(); expect(r.ladder.s.done.beacon).toBeDefined();
    expect(r.ladder.s.order.length).toBeGreaterThanOrEqual(before + 2);
    const ms = r.moments.list({ minIntensity: 1, limit: 50 }).filter((m) => m.kind === 'wonder');
    expect(ms.some((m) => /First boat/.test(m.title))).toBe(true);
    expect(r.ladder.publicView().celebrate?.title).toBeTruthy();
    const n = ms.length; r.ladder.s.lastCheck = -99; r.ladder.tick(); expect(r.moments.list({ minIntensity: 1, limit: 80 }).filter((m) => m.kind === 'wonder').length).toBe(n);
    const v = r.ladder.publicView(); expect(v.total).toBe(RUNGS.length); expect(v.done).toBe(r.ladder.s.order.length); expect(v.next.length).toBeGreaterThan(0);
    expect(storyFeed(r, { days: 5 }).map((f) => f.text).join(' ')).toMatch(/wonder \d+ of \d+/);
  });
  it('old achievements found on the first look are filed quietly (no pile of celebrations)', async () => {
    const r = mk(); await r.runTicks(10);
    for (let i = 0; i < 3; i++) r.mem.addEpisode({ tick: 1, day: 0, kind: 'harvest', text: 'harvested', valence: 0.5 });
    r.engine.state.tick += 144 * 20; r.ladder.s.lastCheck = -99; r.ladder.tick();
    expect(r.ladder.s.done.harvest.day).toBe(0);
    expect(r.moments.list({ minIntensity: 1, limit: 50 }).filter((m) => m.kind === 'wonder' && /harvest/i.test(m.title))).toHaveLength(0);
  });
  it('offers the next rung as a goal option and as a prompt line', async () => {
    const r = mk(); await r.runTicks(10);
    expect(r.ladder.promptLines().join(' ')).toMatch(/Wonders so far/);
    expect(r.ladder.nextHint()?.goalText).toBeTruthy();
    let found = false; for (let d = 0; d < 60 && !found; d++) { const g = r.inner.mockGoal(d); if (g && g.kind === 'custom') found = true; } expect(found).toBe(true);
  });
});
