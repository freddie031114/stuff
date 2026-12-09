import { render } from 'preact';
import './style.css';
import { api, connect, loadStatic, onHello, onTick } from './net/connection';
import { store } from './net/store';
import { TownScene } from './world/scene';
import { Overlay } from './ui/App';
import { bus } from './ui/bus';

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
    ensureChars(s.chars.map((c) => c.id));
    const t = s.time!;
    scene.applyTick({ tick: s.tick, time: t, weather: s.weather, tickMs: s.tickMs, paused: s.paused, speed: s.speed, chars: s.chars, items: s.items });
  });
  onTick((m) => {
    ensureChars(m.chars.map((c) => c.id));
    scene.applyTick(m);
  });
  connect();
}
boot();
