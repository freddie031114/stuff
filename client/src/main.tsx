import { render } from 'preact';
import './style.css';
import { api, connect, loadStatic, onHello, onTick } from './net/connection';
import { store } from './net/store';
import { TownScene } from './world/scene';
import { Overlay } from './ui/App';
import { bus } from './ui/bus';
import { Ambient } from './audio/ambient';

async function boot() {
  const app = document.getElementById('app')!;
  const world = document.createElement('div');
  world.id = 'world';
  const ui = document.createElement('div');
  ui.id = 'ui';
  app.append(world, ui);
  render(<Overlay />, ui);
  const { map, infos } = await loadStatic();
  const scene = new TownScene(world, map, infos, { onSelect: (id) => store.set({ selected: id }) });
  (window as any).__town = scene;
  bus.scene = scene;
  api<any[]>('/api/events?limit=200').then((r) => store.set({ events: r.length ? r : store.state.events })).catch(() => {});
  let fetching = false;
  const ensureChars = (ids: string[]) => {
    if (fetching || ids.every((id) => store.state.infos[id])) return;
    fetching = true;
    Promise.all([api<any[]>('/api/characters'), api<any>('/api/state')])
      .then(([chars, snap]) => {
        const infos = { ...store.state.infos };
        for (const c of chars) if (!infos[c.id]) {
          infos[c.id] = { id: c.id, name: c.name, job: c.job, appearance: c.appearance, age: c.age };
          scene.addCharacter(infos[c.id]);
        }
        store.set({ infos, homes: snap.homes });
        scene.nameHouses(infos, snap.homes);
      })
      .catch(() => {})
      .finally(() => (fetching = false));
  };
  onHello(() => {
    const s = store.state;
    scene.nameHouses(store.state.infos, s.homes);
    scene.syncItems(s.items);
    scene.setCalendar(s.calendar);
    ensureChars(s.chars.map((c) => c.id));
    const t = s.time!;
    scene.applyTick({ tick: s.tick, time: t, weather: s.weather, tickMs: s.tickMs, paused: s.paused, speed: s.speed, chars: s.chars, items: s.items });
  });
  let calDay = -1;
  onTick((m) => {
    // the calendar changes as the week (and the season) moves on: refresh it once per game day
    if (m.time.day !== calDay) {
      calDay = m.time.day;
      api<any[]>('/api/calendar').then((c) => { store.set({ calendar: c }); scene.setCalendar(c); }).catch(() => {});
    }
    ensureChars(m.chars.map((c) => c.id));
    if (store.state.replay) return; // a time-lapse owns the scene until it ends
    scene.applyTick(m);
  });
  // ---- sound (muted until the visitor asks for it)
  const ambient = new Ambient();
  (window as any).__ambient = ambient;
  let wasMuted = true;
  store.subscribe(() => {
    const m = store.state.muted;
    if (m !== wasMuted) {
      wasMuted = m;
      ambient.setMuted(m);
      if (!m) ambient.update({ daylight: store.state.time?.daylight ?? 1, weather: store.state.weather });
    }
  });
  setInterval(() => ambient.update({ daylight: store.state.time?.daylight ?? 1, weather: store.state.weather }), 2000);
  let lastEvent = 0;
  onTick((m) => {
    for (const e of m.events) {
      if (e.id <= lastEvent) continue;
      lastEvent = e.id;
      if (e.kind === 'calendar' && /has begun/.test(e.text)) ambient.chime('bell');
      else if (e.kind === 'goal' && /achieved/.test(e.text)) ambient.chime('sparkle');
    }
  });
  connect();
}
boot();
