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
  { id: 'sunshine', label: 'Sunshine', description: 'The clouds part.', visitor: true, run: (w) => setWeather(w, 'clear', 50) },
];

export function triggerWorldEvent(w: World, id: string): boolean {
  const def = WORLD_EVENTS.find((e) => e.id === id);
  if (!def) return false;
  def.run(w);
  w.log('world', `Something is in the air: ${def.description}`, { importance: 5 });
  return true;
}
