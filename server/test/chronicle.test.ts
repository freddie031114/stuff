import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { makeWorld, run } from './helpers';
import { newspaperFor, newspaperList } from '../src/sim/newspaper';
import { diariesFor } from '../src/sim/stories';
import { whisperTo } from '../src/sim/visitor';
import { NewspaperSchema, DiarySchema } from '../src/llm/schemas';

const DAY = 288;

describe('Town Crier + diaries (2-day mock sim)', () => {
  it('prints a valid newspaper at each game midnight and every villager writes a diary', async () => {
    const { w } = makeWorld({ seed: 11 });
    whisperTo(w, 'mira', 'the pond looks lovely tonight');
    await run(w, DAY * 2 + 3);
    const list = newspaperList(w);
    expect(list.map((p) => p.day).sort()).toEqual([0, 1]);
    for (const d of [0, 1]) {
      const p = newspaperFor(w, String(d))!;
      expect(NewspaperSchema.safeParse({ headline: p.headline, tagline: p.tagline, stories: p.stories, weatherNote: p.weatherNote }).success).toBe(true);
      expect(p.stories.length).toBeGreaterThanOrEqual(3);
      expect(p.stories.length).toBeLessThanOrEqual(5);
      expect(p.dateLabel).toContain(`Day ${d + 1}`);
      const text = JSON.stringify(p).toLowerCase();
      expect(text).not.toContain('pond looks lovely'); // visitor words never reach the paper
    }
    expect(newspaperFor(w, 'latest')!.day).toBe(1);
    for (const c of w.chars) {
      const diary = diariesFor(w, c.id);
      expect(diary.map((e) => e.day).sort()).toEqual([0, 1]);
      for (const e of diary) expect(DiarySchema.safeParse({ text: e.text }).success).toBe(true);
    }
    // diaries differ between characters and between days
    const texts = new Set(w.chars.flatMap((c) => diariesFor(w, c.id).map((e) => e.text)));
    expect(texts.size).toBe(w.chars.length * 2);
    // the paper is logged and remembered
    expect(w.recentEvents.some((e) => e.kind === 'story' && e.text.includes('Town Crier'))).toBe(true);
    expect(w.state.timeline.some((t) => t.kind === 'story')).toBe(true);
    expect(w.memories.all('mira').some((m) => /Town Crier/.test(m.text))).toBe(true);
  });

  it('stores them in SQLite when a database is present', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'town-chron-'));
    try {
      const { w, db } = makeWorld({ seed: 3, db: path.join(dir, 't.db') });
      await run(w, DAY + 2);
      expect(newspaperList(w)).toHaveLength(1);
      expect(newspaperFor(w, '0')!.stories.length).toBeGreaterThanOrEqual(3);
      expect(diariesFor(w, 'odd')).toHaveLength(1);
      db!.close();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
