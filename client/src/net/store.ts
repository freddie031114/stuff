import { useEffect, useState } from 'preact/hooks';
import type { Appearance, CharacterLive, GameTime, ItemView, LocationView, MapData, Snapshot, TickMessage, TownEvent, CalendarEntry } from '@town/shared';

export interface CharInfo {
  id: string;
  name: string;
  job: string | null;
  appearance: Appearance;
  age: number;
}

export interface TownState {
  connected: boolean;
  loaded: boolean;
  tick: number;
  time: GameTime | null;
  weather: string;
  tickMs: number;
  paused: boolean;
  speed: number;
  chars: CharacterLive[];
  infos: Record<string, CharInfo>;
  locations: LocationView[];
  items: ItemView[];
  events: TownEvent[];
  visitors: number;
  calendar: CalendarEntry[];
  homes: Record<string, string>;
  provider: string;
  selected: string | null;
  panel: string | null;
  map: MapData | null;
  muted: boolean;
  whisperTo: string | null;
  /** auto-director (camera tour) on/off and its current caption */
  tour: boolean;
  tourCaption: string;
  /** time-lapse replay of the last day (null = live) */
  replay: { active: boolean; progress: number; label: string } | null;
}

export const initialState = (): TownState => ({
  connected: false,
  loaded: false,
  tick: 0,
  time: null,
  weather: 'clear',
  tickMs: 10000,
  paused: false,
  speed: 1,
  chars: [],
  infos: {},
  locations: [],
  items: [],
  events: [],
  visitors: 0,
  calendar: [],
  homes: {},
  provider: 'mock',
  selected: null,
  panel: typeof window !== 'undefined' && window.innerWidth >= 900 ? 'feed' : null,
  map: null,
  muted: true,
  whisperTo: null,
  tour: false,
  tourCaption: '',
  replay: null,
});

type Listener = () => void;
class Store {
  state: TownState = initialState();
  private ls = new Set<Listener>();
  private pending = false;
  set(patch: Partial<TownState>) {
    this.state = { ...this.state, ...patch };
    if (!this.pending) {
      this.pending = true;
      queueMicrotask(() => {
        this.pending = false;
        this.ls.forEach((l) => l());
      });
    }
  }
  subscribe(l: Listener) {
    this.ls.add(l);
    return () => this.ls.delete(l);
  }
  applySnapshot(s: Snapshot) {
    this.set({
      loaded: true,
      tick: s.tick,
      time: s.time,
      weather: s.weather,
      tickMs: s.tickMs,
      paused: s.paused,
      speed: s.speed,
      chars: s.chars,
      locations: s.locations,
      items: s.items,
      events: s.events,
      visitors: s.visitors,
      calendar: s.calendar,
      homes: s.homes,
      provider: s.provider,
    });
  }
  applyTick(m: TickMessage) {
    const known = new Set(this.state.events.map((e) => e.id));
    const fresh = m.events.filter((e) => !known.has(e.id));
    const events = fresh.length ? [...this.state.events, ...fresh].slice(-400) : this.state.events;
    this.set({
      tick: m.tick,
      time: m.time,
      weather: m.weather,
      tickMs: m.tickMs,
      paused: m.paused,
      speed: m.speed,
      chars: m.chars,
      events,
      ...(m.items ? { items: m.items } : {}),
      ...(m.locations ? { locations: m.locations } : {}),
    });
  }
}
export const store = new Store();

export function useStore<T>(sel: (s: TownState) => T): T {
  const [v, setV] = useState(() => sel(store.state));
  useEffect(() => {
    const run = () => setV((old) => {
      const n = sel(store.state);
      return Object.is(old, n) ? old : n;
    });
    run();
    return store.subscribe(run);
  }, []);
  return v;
}
