import type { World } from './world.js';

/** Calendar lines for the decision prompt. Format: "text @placeId". Filled out in stage 11. */
export function calendarNow(_w: World): string[] {
  return [];
}

export function calendarForDay(_w: World): Array<{ hour: number; text: string; place: string }> {
  return [];
}

export function calendarEntries(_w: World): Array<{ id: string; title: string; placeId: string; startHour: number; endHour: number; weekday: number | null; active: boolean }> {
  return [];
}
