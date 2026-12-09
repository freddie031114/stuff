import type { World } from '../sim/world.js';

export const WEATHER_KINDS = ['clear', 'cloudy', 'rain', 'fog', 'storm'] as const;
export type WeatherKind = (typeof WEATHER_KINDS)[number];

const NEXT: Record<string, Array<[WeatherKind, number]>> = {
  clear: [['clear', 5], ['cloudy', 3], ['fog', 0.7], ['rain', 0.7]],
  cloudy: [['clear', 3], ['cloudy', 3], ['rain', 2], ['fog', 0.8], ['storm', 0.25]],
  rain: [['cloudy', 3], ['rain', 2], ['storm', 0.8], ['clear', 1]],
  fog: [['clear', 3], ['cloudy', 2]],
  storm: [['rain', 4], ['cloudy', 2]],
};

const MESSAGES: Record<string, string> = {
  clear: 'The sky clears and sunshine spills over the town.',
  cloudy: 'Clouds drift in over the rooftops.',
  rain: 'Rain begins to patter on the rooftops.',
  fog: 'A soft fog rolls in from the pond.',
  storm: 'A storm rolls in: thunder rumbles over the hills!',
};

export function setWeather(w: World, kind: string, durationTicks: number, announce = true) {
  const prev = w.state.weather.kind;
  w.state.weather = { kind, since: w.state.tick, until: w.state.tick + durationTicks };
  if (prev !== kind && announce) {
    const imp = kind === 'storm' ? 5 : 3;
    w.log('world', MESSAGES[kind] ?? `The weather turns ${kind}.`, { importance: imp });
    for (const c of w.chars) {
      if (c.status === 'sleeping') continue;
      w.remember(c.id, `The weather changed: ${MESSAGES[kind] ?? kind}`, { importance: imp - 1, place: c.locationId ?? undefined });
    }
  }
}

export function updateWeather(w: World) {
  if (w.state.tick < w.state.weather.until) return;
  const options = NEXT[w.state.weather.kind] ?? NEXT.clear;
  const next = w.rng.weighted(options.map((o) => o[0]), options.map((o) => o[1]));
  setWeather(w, next, w.rng.int(25, 90));
}
