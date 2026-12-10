import type { World } from './world.js';
import type { CharacterState } from './state.js';
import { getRel } from '../agent/relationships.js';
import { transfer } from './economy.js';

/** Every villager has a fixed birthday somewhere in the 28-day year (derived from their id, so it survives restarts). */
export function birthdayDay(id: string): number {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return (h >>> 0) % 28;
}

export function birthdayLabel(id: string): string {
  const d = birthdayDay(id);
  const season = ['Spring', 'Summer', 'Autumn', 'Winter'][Math.floor(d / 7)];
  return `${season} ${(d % 7) + 1}`;
}

export const isBirthdayToday = (w: World, c: CharacterState) => w.time.dayOfYear === birthdayDay(c.id);

/** Run once at the start of each new game day. */
export function announceBirthdays(w: World) {
  for (const c of w.chars) {
    if (!isBirthdayToday(w, c)) continue;
    const name = c.profile.name;
    if (w.time.day >= 28) c.profile.age += 1; // a year has passed since they arrived
    c.moodResidue = Math.min(1, c.moodResidue + 0.4);
    c.needs.fun = Math.min(100, c.needs.fun + 15);
    const text = `Today is ${name}'s birthday${w.time.day >= 28 ? `: ${c.profile.age} years old` : ''}.`;
    w.log('calendar', text, { actors: [c.id], place: c.locationId ?? undefined, importance: 5.5 });
    w.addTimeline('calendar', `${name}'s birthday`, text, [c.id]);
    w.remember(c.id, `It is my birthday today. I wonder who will remember.`, { importance: 6 });
    // the two people who like them most chip in for a little present
    const fans = w.chars
      .filter((o) => o.id !== c.id)
      .map((o) => ({ o, aff: getRel(w.state.rels, o.id, c.id)?.affinity ?? 0 }))
      .filter((x) => x.aff >= 15)
      .sort((a, b) => b.aff - a.aff)
      .slice(0, 2);
    for (const { o } of fans) {
      const paid = transfer(w, o, c, 6);
      w.remember(o.id, `It is ${name}'s birthday today. I gave ${paid ? 'them a little present' : 'them my best wishes'}.`, { importance: 4.5, people: [c.id] });
      if (paid) w.log('economy', `${o.profile.name} gives ${name} a birthday present.`, { actors: [o.id, c.id], importance: 3.5 });
    }
    for (const o of w.chars) if (o.id !== c.id && !fans.some((f) => f.o.id === o.id)) w.remember(o.id, `It is ${name}'s birthday today.`, { importance: 4, people: [c.id] });
  }
}
