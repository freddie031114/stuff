import type { Resident } from '../resident.js';

export type Kind = 'clear' | 'cloudy' | 'rain' | 'storm' | 'fog' | 'snow';
/** WMO weather codes -> the world's weather kinds */
export function wmoToKind(code: number): Kind {
  if (code === 0 || code === 1) return 'clear';
  if (code === 2 || code === 3) return 'cloudy';
  if (code === 45 || code === 48) return 'fog';
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'snow';
  if ([95, 96, 99].includes(code)) return 'storm';
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return 'rain';
  return 'cloudy';
}

/**
 * Optional: mirror the real weather at a place (RESIDENT_REAL_WEATHER="lat,lon", e.g. "-33.87,151.21").
 * Off by default. Uses the free open-meteo API (no key, no personal data: only the coordinates you chose). Any failure just leaves the world's own weather.
 */
export class RealWeather {
  last: Kind | null = null; private timer: NodeJS.Timeout | null = null;
  constructor(private r: Resident, private lat: number, private lon: number, private f: typeof fetch = fetch, private log: (s: string) => void = () => {}) {}
  async poll(): Promise<Kind | null> {
    try {
      const res = await this.f(`https://api.open-meteo.com/v1/forecast?latitude=${this.lat}&longitude=${this.lon}&current=weather_code`, { signal: AbortSignal.timeout(6000) });
      if (!res.ok) return null;
      const code = Number(((await res.json()) as any)?.current?.weather_code);
      if (!Number.isFinite(code)) return null;
      this.last = wmoToKind(code); this.r.engine.forcedWeather = this.last;
      return this.last;
    } catch (e) { this.log(`[resident] real weather unavailable (${(e as Error).message}); using the world's own`); this.r.engine.forcedWeather = null; return null; }
  }
  start() { void this.poll(); this.timer = setInterval(() => void this.poll(), 30 * 60_000); this.timer.unref?.(); }
  stop() { if (this.timer) clearInterval(this.timer); this.r.engine.forcedWeather = null; }
}
export function makeRealWeather(r: Resident, env: NodeJS.ProcessEnv, log: (s: string) => void): RealWeather | null {
  const m = /^\s*(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)\s*$/.exec(env.RESIDENT_REAL_WEATHER ?? '');
  if (!m) { if (env.RESIDENT_REAL_WEATHER) log('[resident] RESIDENT_REAL_WEATHER must look like "-33.87,151.21"; real weather is off.'); return null; }
  return new RealWeather(r, Number(m[1]), Number(m[2]), fetch, log);
}
