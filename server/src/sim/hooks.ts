import { expireNotices } from './visitor.js';
import { announceBirthdays } from './birthdays.js';
import { seasonOfDay, type Season } from '@town/shared';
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

const SEASON_ARRIVES: Record<Season, [string, string]> = {
  spring: ['Spring arrives', 'Spring has arrived: blossom on the trees and mud on every boot.'],
  summer: ['Summer arrives', 'Summer has arrived. Long golden days, and the pond is finally warm.'],
  autumn: ['Autumn arrives', 'Autumn has arrived: leaves turning copper, and pumpkins getting smug.'],
  winter: ['Winter arrives', 'Winter has arrived. Frost on the windows and snow in the forecast.'],
};

function announceSeason(w: World, season: Season) {
  const [title, text] = SEASON_ARRIVES[season];
  w.log('calendar', text, { importance: 6 });
  w.addTimeline('calendar', title, text, []);
  for (const c of w.chars) w.remember(c.id, text, { importance: 4, type: 'observation' });
}

async function onNewDay(w: World, finishedDay: number) {
  if (seasonOfDay(finishedDay + 1) !== seasonOfDay(finishedDay)) announceSeason(w, seasonOfDay(finishedDay + 1));
  await writeChronicle(w, finishedDay);
  dailyEconomy(w, finishedDay);
  await dailyGoals(w);
  await maybeArrive(w, finishedDay);
  announceBirthdays(w);
  maybeStartProject(w);
  driftRelationships(w);
  expireNotices(w);
  w.db?.prune(w.state.tick);
  await Promise.all(w.chars.map((c) => compressMemories(w, c)));
  for (const c of w.chars) {
    if (!c.profile.job) earn(w, c, 14, 'pension'); // retirement pension
    c.workTicksToday = 0;
    decayPrefs(c.prefs);
  }
}
