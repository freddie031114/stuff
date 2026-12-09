import { useStore } from '../net/store';

export function Loading() {
  const loaded = useStore((s) => s.loaded);
  return (
    <div class={`loading ${loaded ? 'done' : ''}`} aria-hidden={loaded}>
      <h1>Tiny Town</h1>
      <p>Waking up the villagers…</p>
      <div class="bar"><i /></div>
    </div>
  );
}

export function Hud() {
  const time = useStore((s) => s.time);
  const weather = useStore((s) => s.weather);
  const connected = useStore((s) => s.connected);
  return (
    <div class="hud" style="top:12px;left:12px">
      <span class="chip">
        <b>{time?.label ?? '--:--'}</b>
        <span>{weather}</span>
        <span>{connected ? '●' : '○'}</span>
      </span>
    </div>
  );
}
