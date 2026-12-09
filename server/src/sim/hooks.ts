import type { World } from './world.js';
import { compressMemories } from '../agent/brain.js';
import { decayPrefs } from '../agent/preferences.js';
import { driftRelationships } from '../agent/social.js';
import { writeChronicle } from './chronicle.js';
import { dailyEconomy, earn } from './economy.js';
import { dailyGoals } from './goals.js';
import { maybeStartProject } from './projects.js';
import { maybeArrive } from './newcomer.js';

/** Hooks that run at specific times of day (midnight rollover etc.). */
export async function runWorldHooks(w: World): Promise<void> {
  const last = w.state.flags.lastDay as number | undefined;
  if (last === undefined) {
    w.state.flags.lastDay = w.time.day;
    return;
  }
  if (last !== w.time.day) {
    w.state.flags.lastDay = w.time.day;
    await onNewDay(w, last);
  }
}

async function onNewDay(w: World, finishedDay: number) {
  await writeChronicle(w, finishedDay);
  dailyEconomy(w, finishedDay);
  await dailyGoals(w);
  await maybeArrive(w, finishedDay);
  maybeStartProject(w);
  driftRelationships(w);
  w.db?.prune(w.state.tick);
  await Promise.all(w.chars.map((c) => compressMemories(w, c)));
  for (const c of w.chars) {
    if (!c.profile.job) earn(w, c, 14, 'pension'); // retirement pension
    c.workTicksToday = 0;
    decayPrefs(c.prefs);
  }
}
