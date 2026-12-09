import type { Newspaper } from '@town/shared';
import type { World } from './world.js';
import { Rng } from '../util/rng.js';
import { charDay, dayDigest, type DayDigest } from './digest.js';
import { DiarySchema, NewspaperSchema } from '../llm/schemas.js';
import { decisionSystem, diaryPrompt, newspaperPrompt, newspaperSystem } from '../agent/prompts.js';

/** Writes every character's diary + the Town Crier for the day that just ended. Runs at game-midnight. */
export async function writeChronicle(w: World, day: number): Promise<{ digest: DayDigest; paper: Newspaper | null }> {
  const digest = dayDigest(w, day);
  // own RNG stream so writing the paper never perturbs the simulation's randomness
  const rng = new Rng((day * 2654435761 + 0x9e3779b9) >>> 0);

  // diaries (cheap model, in parallel)
  await Promise.all(
    w.chars.map(async (c) => {
      try {
        const cd = charDay(w, c.id, day, digest);
        const out = await w.llm.call({ kind: 'diary', system: decisionSystem(c.profile), prompt: diaryPrompt(cd), context: cd, schema: DiarySchema, maxTokens: 450, charId: c.id }, rng);
        saveDiary(w, c.id, day, out.text);
      } catch (e) {
        console.error(`[chronicle] diary for ${c.id} failed:`, (e as Error).message);
      }
    }),
  );

  // newspaper (smart model)
  let paper: Newspaper | null = null;
  try {
    const out = await w.llm.call({ kind: 'newspaper', system: newspaperSystem(), prompt: newspaperPrompt(digest), context: digest, schema: NewspaperSchema, maxTokens: 1400, smart: true }, rng);
    paper = { day, dateLabel: digest.dateLabel, headline: out.headline, tagline: out.tagline, stories: out.stories, weatherNote: out.weatherNote };
    savePaper(w, paper);
    w.log('story', `The Town Crier's ${digest.weekdayName} edition is out: “${paper.headline}”`, { importance: 4 });
    w.addTimeline('story', 'The Town Crier', `${digest.dateLabel}: ${paper.headline}`, []);
    // the whole town reads the paper at breakfast
    for (const c of w.chars) w.remember(c.id, `Read the Town Crier: “${paper.headline}”.`, { type: 'event', importance: 3.5 });
  } catch (e) {
    console.error('[chronicle] newspaper failed:', (e as Error).message);
  }
  return { digest, paper };
}

function saveDiary(w: World, charId: string, day: number, text: string) {
  if (w.db) w.db.db.prepare('INSERT OR REPLACE INTO diaries(char_id, day, text) VALUES(?,?,?)').run(charId, day, text);
  else {
    const all = ((w.state.flags.diaries ??= {}) as Record<string, Array<{ day: number; text: string }>>);
    const arr = (all[charId] ??= []);
    arr.push({ day, text });
    if (arr.length > 14) arr.shift();
  }
}

function savePaper(w: World, paper: Newspaper) {
  if (w.db) w.db.db.prepare('INSERT OR REPLACE INTO newspapers(day, headline, json) VALUES(?,?,?)').run(paper.day, paper.headline, JSON.stringify(paper));
  else {
    const arr = ((w.state.flags.papers ??= []) as Newspaper[]);
    arr.push(paper);
    if (arr.length > 14) arr.shift();
  }
}
