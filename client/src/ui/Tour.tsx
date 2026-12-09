import { useEffect } from 'preact/hooks';
import type { TownEvent } from '@town/shared';
import { store, useStore } from '../net/store';
import { bus } from './bus';

/**
 * "Tour": a gentle auto-director for people who just want to watch. Every ~12 s it cuts to whatever is most
 * interesting (big events first, then a chat, then someone walking), shows a small caption, and steps aside
 * for 25 s whenever the visitor touches the camera.
 */
const SHOT_MS = 12000;
const PAUSE_AFTER_INPUT_MS = 25000;
const BORING = new Set(['move', 'system', 'think', 'plan', 'action']);

function score(e: TownEvent, recent: string[]): number {
  if (BORING.has(e.kind)) return 0;
  let s = e.importance;
  if (e.kind === 'say' || e.kind === 'conversation') s = Math.max(s, 3.2);
  if (e.kind === 'story' || e.kind === 'calendar' || e.kind === 'arrival' || e.kind === 'craft') s += 1.5;
  const key = e.actors[0] ?? e.place ?? String(e.id);
  if (recent.includes(key)) s -= 3;
  return s + Math.random() * 0.8;
}

export function chooseShot(events: TownEvent[], chars: Array<{ id: string; status: string }>, recent: string[]): { kind: 'char' | 'place' | 'overview'; id?: string; caption: string; key: string } {
  const names = store.state.infos;
  let best: TownEvent | null = null;
  let bestScore = 2.4;
  for (let i = events.length - 1; i >= Math.max(0, events.length - 40); i--) {
    const sc = score(events[i], recent);
    if (sc > bestScore) {
      best = events[i];
      bestScore = sc;
    }
  }
  if (best) {
    const a = best.actors.find((id) => names[id]);
    const text = best.text.length > 90 ? best.text.slice(0, 88) + '…' : best.text;
    if (best.kind === 'calendar' || best.kind === 'world' || !a) {
      if (best.place) return { kind: 'place', id: best.place, caption: text, key: best.place };
    }
    if (a) return { kind: 'char', id: a, caption: text, key: a };
  }
  const talking = chars.filter((c) => c.status === 'talking' && !recent.includes(c.id));
  const pool = talking.length ? talking : chars.filter((c) => c.status !== 'sleeping' && !recent.includes(c.id));
  if (pool.length) {
    const c = pool[Math.floor(Math.random() * pool.length)];
    return { kind: 'char', id: c.id, caption: `Following ${names[c.id]?.name ?? c.id}`, key: c.id };
  }
  return { kind: 'overview', caption: 'The town is quiet…', key: 'overview' };
}

export function TourDirector() {
  const tour = useStore((s) => s.tour);
  useEffect(() => {
    if (!tour) {
      store.set({ tourCaption: '' });
      return;
    }
    const recent: string[] = [];
    let lastShot = 0;
    // switching the tour on is itself the visitor's wish: don't wait out an earlier camera touch
    if (bus.scene) bus.scene.lastUserInputAt = -1e9;
    const tick = () => {
      const scene = bus.scene;
      if (!scene) return;
      const now = performance.now();
      if (now - scene.lastUserInputAt < PAUSE_AFTER_INPUT_MS || now - lastShot < SHOT_MS) return;
      lastShot = now;
      const s = store.state;
      const shot = chooseShot(s.events, s.chars, recent);
      recent.push(shot.key);
      if (recent.length > 4) recent.shift();
      if (shot.kind === 'char' && shot.id) scene.tourFollow(shot.id);
      else if (shot.kind === 'place' && shot.id) scene.focusLocation(shot.id);
      else scene.release();
      store.set({ tourCaption: shot.caption });
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [tour]);
  return null;
}

export function TourCaption() {
  const tour = useStore((s) => s.tour);
  const caption = useStore((s) => s.tourCaption);
  if (!tour || !caption) return null;
  return (
    <div class="tour-caption" role="status">
      <span aria-hidden="true">🎬</span> {caption}
    </div>
  );
}
