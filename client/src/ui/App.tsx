import { useEffect, useState } from 'preact/hooks';
import { store, useStore } from '../net/store';
import { Portrait } from './Portrait';
import { Feed } from './Feed';
import { CharacterPanel } from './CharacterPanel';
import { Graph } from './Graph';
import { Interact } from './Interact';
import { Paper } from './Paper';
import { Timeline } from './Timeline';
import { TownPanel } from './Town';
import { bus } from './bus';
import { TourCaption, TourDirector } from './Tour';
import { ReplayBar, startReplay, stopReplay } from './Replay';

const SEASON_ICON: Record<string, string> = { spring: '🌸', summer: '☀️', autumn: '🍂', winter: '❄️' };
const WEATHER_ICON: Record<string, string> = { clear: '☀️', cloudy: '⛅', rain: '🌧️', fog: '🌫️', storm: '⛈️' };

export function Loading() {
  const loaded = useStore((s) => s.loaded);
  return (
    <div class={`loading ${loaded ? 'done' : ''}`} aria-hidden={loaded} role="status">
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
  const visitors = useStore((s) => s.visitors);
  const paused = useStore((s) => s.paused);
  const speed = useStore((s) => s.speed);
  const icon = time && time.daylight < 0.35 ? '🌙' : WEATHER_ICON[weather] ?? '☀️';
  return (
    <div class="hud hud-tl">
      <span class="chip clock" title="Town time">
        <span class="big" aria-hidden="true">{icon}</span>
        <b>{time?.label ?? '--:--'}</b>
        <span class="dim">Day {(time?.day ?? 0) + 1}</span>
      </span>
      <span class="chip small dim" title="Season and weather">{time?.season ? `${SEASON_ICON[time.season]} ${time.season} · ` : ''}{weather}</span>
      {speed !== 1 && <span class="chip small">×{speed}</span>}
      {paused && <span class="chip small warn">paused</span>}
      <span class="chip small dim" title={connected ? 'Connected' : 'Reconnecting…'}>
        <span class={`dot ${connected ? 'ok' : 'off'}`} />{visitors > 0 ? `${visitors} watching` : connected ? 'live' : 'offline'}
      </span>
    </div>
  );
}

/** Screen-reader announcements for the big moments (events of importance, goals, arrivals, the paper). */
export function LiveRegion() {
  const [msg, setMsg] = useState('');
  useEffect(() => {
    let last = store.state.events.at(-1)?.id ?? 0;
    let queue: string[] = [];
    let busy = false;
    const pump = () => {
      if (busy || !queue.length) return;
      busy = true;
      setMsg(queue.shift()!);
      setTimeout(() => { busy = false; pump(); }, 4500);
    };
    return store.subscribe(() => {
      const fresh = store.state.events.filter((e) => e.id > last);
      if (!fresh.length) return;
      last = fresh[fresh.length - 1].id;
      for (const e of fresh) if (e.importance >= 6 || ['arrival', 'goal', 'calendar', 'story'].includes(e.kind) && e.importance >= 4.5) queue.push(e.text);
      queue = queue.slice(-4);
      pump();
    });
  }, []);
  return <div class="sr-only" role="status" aria-live="polite" aria-atomic="true">{msg}</div>;
}

/** Keeps the tab title in step with the town clock, and adds keyboard camera controls. */
export function Keyboard() {
  const time = useStore((s) => s.time);
  useEffect(() => {
    document.title = time ? `Tiny Town · ${time.label}` : 'Tiny Town';
  }, [time?.label]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
      const step = e.shiftKey ? 3 : 1;
      const s = bus.scene;
      if (!s || e.ctrlKey || e.metaKey || e.altKey) return;
      switch (e.key) {
        case 'ArrowLeft': s.nudge(-step, 0); break;
        case 'ArrowRight': s.nudge(step, 0); break;
        case 'ArrowUp': s.nudge(0, -step); break;
        case 'ArrowDown': s.nudge(0, step); break;
        case '+': case '=': s.zoomBy(0.85); break;
        case '-': case '_': s.zoomBy(1.18); break;
        default: return;
      }
      e.preventDefault();
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  return null;
}

export function Nav() {
  const panel = useStore((s) => s.panel);
  const muted = useStore((s) => s.muted);
  const tour = useStore((s) => s.tour);
  const replay = useStore((s) => s.replay);
  const btn = (id: string, label: string, icon: string) => (
    <button class={`nav-btn ${panel === id ? 'on' : ''}`} onClick={() => store.set({ panel: panel === id ? null : id, ...(id ? { selected: null } : {}) })} aria-pressed={panel === id}>
      <span aria-hidden="true">{icon}</span><span class="lbl">{label}</span>
    </button>
  );
  return (
    <nav class="hud hud-nav" aria-label="Panels">
      {btn('interact', 'Visit', '🎐')}
      {btn('feed', 'Feed', '💬')}
      {btn('graph', 'Bonds', '🕸️')}
      {btn('town', 'Town', '🏘️')}
      {btn('timeline', 'History', '📜')}
      {btn('paper', 'Crier', '📰')}
      {btn('about', 'About', 'ℹ️')}
      <button class="nav-btn" onClick={() => store.set({ tour: !tour })} aria-pressed={tour} title="Let the camera tour the town for you">
        <span aria-hidden="true">🎬</span><span class="lbl">Tour</span>
      </button>
      <button class="nav-btn" onClick={() => (replay ? stopReplay() : void startReplay())} aria-pressed={!!replay} title="Watch a time-lapse of the last day">
        <span aria-hidden="true">⏪</span><span class="lbl">Replay</span>
      </button>
      <button class="nav-btn" onClick={() => store.set({ muted: !muted })} aria-pressed={!muted} title="Toggle sound">
        <span aria-hidden="true">{muted ? '🔇' : '🔊'}</span><span class="lbl">Sound</span>
      </button>
    </nav>
  );
}

export function Roster() {
  const infos = useStore((s) => s.infos);
  const chars = useStore((s) => s.chars);
  const selected = useStore((s) => s.selected);
  return (
    <div class="hud roster" role="toolbar" aria-label="Villagers">
      {chars.map((c) => {
        const inf = infos[c.id];
        if (!inf) return null;
        return (
          <button aria-pressed={selected === c.id} class={`rchip ${selected === c.id ? 'on' : ''}`} onClick={() => { if (selected === c.id) { bus.scene?.release(); store.set({ selected: null }); } else { bus.scene?.focusChar(c.id); store.set({ selected: c.id, panel: null }); } }} title={`${inf.name} · ${c.mood.word}`}>
            <Portrait ap={inf.appearance} size={38} mood={c.mood.valence} />
            <span class="rname">{inf.name.split(' ')[0]}</span>
            <span class="rmood">{c.mood.emoji}</span>
          </button>
        );
      })}
    </div>
  );
}

export function About({ onClose }: { onClose: () => void }) {
  const provider = useStore((s) => s.provider);
  return (
    <section class="panel about">
      <header class="panel-head"><h2>About this town</h2><button class="x" onClick={onClose} aria-label="Close">×</button></header>
      <div class="tabbody">
        <p>Tiny Town is a little 3D village where six AI characters live around the clock. Each one has memories, moods, needs, goals and opinions about their neighbours. They gossip, keep secrets, fall out and make up, whether or not anyone is watching.</p>
        <p>Click a villager to follow them and read their mind. Drag to look around, scroll to zoom, double-click the ground to pull back.</p>
        <p class="dim">Inspired by Stanford's “Generative Agents” and the cosy world of Pino. Running on: <b>{provider === 'mock' ? 'the built-in storyteller (mock mode, free)' : provider}</b>.</p>
      </div>
    </section>
  );
}

export function Panels() {
  const panel = useStore((s) => s.panel);
  const selected = useStore((s) => s.selected);
  const close = () => store.set({ panel: null });
  useEffect(() => {
    const mobile = window.innerWidth <= 760;
    bus.scene?.setBottomInset(mobile && (selected || (panel && panel !== 'about')) ? window.innerHeight * 0.5 : 0);
  }, [panel, selected]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (store.state.selected) { bus.scene?.release(); store.set({ selected: null }); } else store.set({ panel: null });
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  return (
    <>
      {panel === 'feed' && <div class="dock dock-right"><Feed onClose={close} /></div>}
      {panel === 'graph' && <div class="dock dock-center"><Graph onClose={close} /></div>}
      {panel === 'interact' && <div class="dock dock-center"><Interact onClose={close} /></div>}
      {panel === 'about' && <div class="dock dock-center"><About onClose={close} /></div>}
      {panel === 'town' && <div class="dock dock-right"><TownPanel onClose={close} /></div>}
      {panel === 'timeline' && <div class="dock dock-right"><Timeline onClose={close} /></div>}
      {panel === 'paper' && <div class="dock dock-paper"><Paper onClose={close} /></div>}
      {selected && <div class="dock dock-left"><CharacterPanel id={selected} onClose={() => { bus.scene?.release(); store.set({ selected: null }); }} /></div>}
    </>
  );
}

export function Overlay() {
  return (
    <>
      <Hud />
      <Nav />
      <Roster />
      <span id="panels-start" tabIndex={-1} />
      <Panels />
      <LiveRegion />
      <Keyboard />
      <TourDirector />
      <TourCaption />
      <ReplayBar />
      <Loading />
    </>
  );
}
