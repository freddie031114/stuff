import type { World } from '../sim/world.js';
import { setWeather } from './weather.js';

export interface WorldEventDef {
  id: string;
  label: string;
  description: string;
  /** visitors may trigger/vote for it */
  visitor: boolean;
  run: (w: World) => void;
}

/** Catalogue of small world events (admin + visitor-voted). Extended in later stages. */
export const WORLD_EVENTS: WorldEventDef[] = [
  { id: 'rain', label: 'Gentle rain', description: 'A soft rain falls on the town.', visitor: true, run: (w) => setWeather(w, 'rain', 40) },
  { id: 'fog', label: 'Morning fog', description: 'A thick, dreamy fog drifts in.', visitor: true, run: (w) => setWeather(w, 'fog', 36) },
  { id: 'storm', label: 'Thunderstorm', description: 'Thunder and lightning!', visitor: false, run: (w) => setWeather(w, 'storm', 30) },
  {
    id: 'rainbow',
    label: 'Rainbow',
    description: 'A rainbow arcs over the town; everyone who sees it smiles.',
    visitor: true,
    run: (w) => {
      setWeather(w, 'clear', 30, false);
      for (const c of w.chars) {
        if (c.status === 'sleeping') continue;
        c.moodResidue = Math.min(1, c.moodResidue + 0.18);
        w.remember(c.id, 'A rainbow arched over the whole town today.', { importance: 4, place: c.locationId ?? undefined });
      }
    },
  },
  {
    id: 'busker',
    label: 'Travelling busker',
    description: 'A travelling busker plays a cheerful tune in the square.',
    visitor: true,
    run: (w) => {
      for (const c of w.chars) {
        if (c.status === 'sleeping') continue;
        c.needs.fun = Math.min(100, c.needs.fun + 14);
        w.remember(c.id, 'A travelling busker played a cheerful tune in the square.', { importance: 4, place: 'square' });
      }
    },
  },
  {
    id: 'stray_cat',
    label: 'Stray cat',
    description: 'A small ginger cat wanders into town and charms everyone.',
    visitor: true,
    run: (w) => {
      for (const c of w.chars) {
        if (c.status === 'sleeping') continue;
        c.needs.social = Math.min(100, c.needs.social + 6);
        w.remember(c.id, 'A stray ginger cat wandered through town. Everyone is talking about it.', { importance: 4 });
      }
    },
  },
  { id: 'sunshine', label: 'Sunshine', description: 'The clouds part.', visitor: true, run: (w) => setWeather(w, 'clear', 50) },
];

export function triggerWorldEvent(w: World, id: string): boolean {
  const def = WORLD_EVENTS.find((e) => e.id === id);
  if (!def) return false;
  def.run(w);
  w.log('world', `Something is in the air: ${def.description}`, { importance: 5 });
  return true;
}
