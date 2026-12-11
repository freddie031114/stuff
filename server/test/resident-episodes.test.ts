import { describe, it, expect } from 'vitest';
import { Resident } from '../src/resident/resident';
import { loadResidentConfig } from '../src/resident/config';
import { renderDayCard, dayImageHtml } from '../src/resident/share';

const mk = (seed = 41) => new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_WORLD_SEED: String(seed), RESIDENT_DIFFICULTY: 'gentle' } as any));
const BANNED = /\b(AI|A\.I\.|simulation|simulated|artificial|language model|the model|the server|the owner|tokens?|programme?d?)\b/;

describe('daily episodes', () => {
  it('a finished day becomes an episode: title, 3 to 5 beats, a joke, a cliffhanger and a hook; one per day; no outside-world words', async () => {
    const r = mk(); await r.runTicks(144 * 5 + 20);
    const list = r.episodes.s.list;
    expect(list.length).toBeGreaterThanOrEqual(4);
    expect(new Set(list.map((x) => x.day)).size).toBe(list.length);
    for (const ep of list) {
      expect(ep.title).toMatch(/^Day \d+: /); expect(ep.beats.length).toBeGreaterThanOrEqual(3); expect(ep.beats.length).toBeLessThanOrEqual(5);
      expect(ep.joke.length).toBeGreaterThan(10); expect(ep.cliff.length).toBeGreaterThan(10); expect(ep.hook.length).toBeGreaterThan(5);
      expect(JSON.stringify(ep)).not.toMatch(BANNED);
    }
    for (let i = 1; i < list.length; i++) expect(list[i].cliff).not.toBe(list[i - 1].cliff);
    expect(r.episodes.compose(list[0].day)).toBeNull(); // never twice for the same day
  });
  it('the share card and picture for a day use its episode', async () => {
    const r = mk(); await r.runTicks(144 * 3 + 20);
    const ep = r.episodes.s.list[1]; const html = renderDayCard(r, ep.day + 1, 'https://x.test')!;
    expect(html).toContain(ep.title.replace(/&/g, '&amp;')); expect(html).toContain('Episode'); const img = dayImageHtml(r, ep.day + 1)!; expect(img).toContain(`Episode ${ep.n}`);
  });
  it('is deterministic for the same seed', async () => {
    const a = mk(7), b = mk(7); await a.runTicks(144 * 3 + 10); await b.runTicks(144 * 3 + 10);
    expect(JSON.stringify(a.episodes.s.list)).toBe(JSON.stringify(b.episodes.s.list));
  });
});
