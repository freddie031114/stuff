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
  onHello(() => {
    const s = store.state;
    scene.nameHouses(infos, s.homes);
    scene.syncItems(s.items);
    const t = s.time!;
    scene.applyTick({ tick: s.tick, time: t, weather: s.weather, tickMs: s.tickMs, paused: s.paused, speed: s.speed, chars: s.chars, items: s.items });
  });
  onTick((m) => scene.applyTick(m));
  connect();
}
boot();
