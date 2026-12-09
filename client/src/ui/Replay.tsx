import { api } from '../net/connection';
import { store, useStore } from '../net/store';
import { bus } from './bus';
import type { CharacterLive, TickMessage } from '@town/shared';

type Frame = Pick<TickMessage, 'tick' | 'time' | 'weather' | 'chars'>;
interface ReplayData { minutesPerTick: number; frames: Frame[] }

/** Real seconds each merged step lasts, and how many server ticks are folded into one step. */
const STEP_SECONDS = 0.4;
const FOLD = 3;
let stopFn: (() => void) | null = null;

/** Fold FOLD consecutive frames into one: last positions, but every tile walked along the way (so nobody teleports). */
export function foldFrames(frames: Frame[], k = FOLD): Frame[] {
  const out: Frame[] = [];
  for (let i = 0; i < frames.length; i += k) {
    const group = frames.slice(i, i + k);
    const last = group[group.length - 1];
    const chars: CharacterLive[] = last.chars.map((c) => {
      const route = group.flatMap((f) => f.chars.find((x) => x.id === c.id)?.route ?? []);
      const spoke = [...group].reverse().map((f) => f.chars.find((x) => x.id === c.id)?.speech).find(Boolean) ?? null;
      return { ...c, route: route.slice(-48), speech: c.speech ?? spoke };
    });
    out.push({ ...last, chars });
  }
  return out;
}

export function stopReplay() {
  stopFn?.();
}

export async function startReplay() {
  const scene = bus.scene;
  if (!scene || store.state.replay) return;
  store.set({ replay: { active: true, progress: 0, label: 'Fetching the last day…' } });
  let data: ReplayData;
  try {
    data = await api<ReplayData>('/api/replay');
  } catch {
    store.set({ replay: null });
    return;
  }
  if (data.frames.length < 12) {
    store.set({ replay: { active: true, progress: 0, label: 'Not enough history yet. Check back in a little while.' } });
    setTimeout(() => store.set({ replay: null }), 3500);
    return;
  }
  const steps = foldFrames(data.frames);
  let i = 0;
  const live = store.state;
  scene.release();
  const timer = setInterval(() => {
    if (i >= steps.length) return stopReplay();
    const f = steps[i++];
    scene.applyTick({ tick: f.tick, time: f.time, weather: f.weather, tickMs: STEP_SECONDS * 1000, paused: false, speed: 1, chars: f.chars, items: live.items }, data.minutesPerTick * FOLD);
    const hh = Math.floor(f.time.minuteOfDay / 60);
    const mm = String(Math.floor(f.time.minuteOfDay % 60)).padStart(2, '0');
    store.set({ replay: { active: true, progress: i / steps.length, label: `Time-lapse · Day ${f.time.day} · ${String(hh).padStart(2, '0')}:${mm}` } });
  }, STEP_SECONDS * 1000);
  stopFn = () => {
    clearInterval(timer);
    stopFn = null;
    store.set({ replay: null });
    // snap the scene back to the live town
    const s = store.state;
    if (s.time) scene.applyTick({ tick: s.tick, time: s.time, weather: s.weather, tickMs: s.tickMs, paused: s.paused, speed: s.speed, chars: s.chars, items: s.items });
  };
}

export function ReplayBar() {
  const r = useStore((s) => s.replay);
  if (!r) return null;
  return (
    <div class="replay-bar" role="status">
      <span aria-hidden="true">⏪</span>
      <span class="replay-label">{r.label}</span>
      <span class="replay-track"><i style={{ width: `${Math.round(r.progress * 100)}%` }} /></span>
      <button onClick={stopReplay}>Back to live</button>
    </div>
  );
}
