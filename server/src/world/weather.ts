import type { Season } from '@town/shared';
import type { World } from '../sim/world.js';

export const WEATHER_KINDS = ['clear', 'cloudy', 'rain', 'fog', 'storm', 'snow'] as const;
export type WeatherKind = (typeof WEATHER_KINDS)[number];

/** Season tilts the odds: summer is sunny with the odd thunderstorm, autumn wet and foggy, winter snowy. */
const SEASON_WEIGHT: Record<Season, Partial<Record<WeatherKind, number>>> = {
  spring: { rain: 1.3, clear: 1.1 },
  summer: { clear: 1.6, rain: 0.6, fog: 0.4, storm: 1.5 },
  autumn: { rain: 1.5, fog: 1.7, cloudy: 1.2, clear: 0.8 },
  winter: { clear: 0.8, cloudy: 1.3, fog: 1.2, storm: 0.3 },
};

const NEXT: Record<string, Array<[WeatherKind, number]>> = {
  clear: [['clear', 5], ['cloudy', 3], ['fog', 0.7], ['rain', 0.7]],
  cloudy: [['clear', 3], ['cloudy', 3], ['rain', 2], ['fog', 0.8], ['storm', 0.25]],
  rain: [['cloudy', 3], ['rain', 2], ['storm', 0.8], ['clear', 1]],
  fog: [['clear', 3], ['cloudy', 2]],
  storm: [['rain', 4], ['cloudy', 2]],
  snow: [['snow', 2.5], ['cloudy', 3], ['clear', 1.5], ['fog', 0.5]],
};

const MESSAGES: Record<string, string> = {
  clear: 'The sky clears and sunshine spills over the town.',
  cloudy: 'Clouds drift in over the rooftops.',
  rain: 'Rain begins to patter on the rooftops.',
  fog: 'A soft fog rolls in from the pond.',
  storm: 'A storm rolls in: thunder rumbles over the hills!',
  snow: 'Snow begins to drift down over the rooftops.',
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
  // a season turning mid-spell: rain freezes into snow, snow melts into rain
  const cur = w.state.weather.kind;
  if (w.time.season === 'winter' && cur === 'rain') return setWeather(w, 'snow', Math.max(5, w.state.weather.until - w.state.tick));
  if (w.time.season !== 'winter' && cur === 'snow') return setWeather(w, 'rain', Math.max(5, w.state.weather.until - w.state.tick));
  if (w.state.tick < w.state.weather.until) return;
  const season = w.time.season;
  const tilt = SEASON_WEIGHT[season];
  // winter turns rain into snow; the other seasons never snow
  const options = (NEXT[w.state.weather.kind] ?? NEXT.clear)
    .map(([k, wt]): [WeatherKind, number] => [season === 'winter' && k === 'rain' ? 'snow' : k, wt * (tilt[k] ?? 1)])
    .filter(([k]) => season === 'winter' || k !== 'snow');
  const next = w.rng.weighted(options.map((o) => o[0]), options.map((o) => o[1]));
  setWeather(w, next, w.rng.int(25, 90));
}
