import type { World } from './world.js';
import { compressMemories } from '../agent/brain.js';
import { decayPrefs } from '../agent/preferences.js';
import { writeChronicle } from './chronicle.js';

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
  await Promise.all(w.chars.map((c) => compressMemories(w, c)));
  for (const c of w.chars) {
    if (!c.profile.job) c.coins += 14; // retirement pension
    c.workTicksToday = 0;
    decayPrefs(c.prefs);
  }
}
