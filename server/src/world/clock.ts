import { seasonOfDay, type GameTime } from '@town/shared';

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
export const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
/** The town starts at 06:00 on day 0 (a Monday). */
export const START_MINUTE = 6 * 60;

export class Clock {
  constructor(
    public minutesPerTick = 5,
    public tick = 0,
  ) {}

  get ticksPerDay(): number {
    return Math.round(1440 / this.minutesPerTick);
  }

  at(tick = this.tick): GameTime {
    return timeAt(tick, this.minutesPerTick);
  }
}

export function daylight(minuteOfDay: number): number {
  const h = minuteOfDay / 60;
  // dawn 5.5–7.5, dusk 18.5–20.5
  if (h >= 7.5 && h <= 18.5) return 1;
  if (h < 5.5 || h > 20.5) return 0;
  if (h < 7.5) return (h - 5.5) / 2;
  return 1 - (h - 18.5) / 2;
}

export function timeAt(tick: number, minutesPerTick: number): GameTime {
  const total = START_MINUTE + tick * minutesPerTick;
  const day = Math.floor(total / 1440);
  const minuteOfDay = total % 1440;
  const hour = Math.floor(minuteOfDay / 60);
  const minute = minuteOfDay % 60;
  const weekday = day % 7;
  const label = `${WEEKDAYS[weekday]} ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
  return { tick, day, weekday, weekdayName: WEEKDAY_NAMES[weekday], hour, minute, minuteOfDay, label, daylight: daylight(minuteOfDay), season: seasonOfDay(day), dayOfYear: day % 28 };
}

/** Is `hour` within [start, end) allowing wrap past midnight. */
export function hourInRange(hour: number, start: number, end: number): boolean {
  if (start <= end) return hour >= start && hour < end;
  return hour >= start || hour < end;
}
