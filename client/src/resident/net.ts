import { useEffect, useState } from 'preact/hooks';

export function store<T>(init: T) {
  const subs = new Set<(v: T) => void>();
  return { _v: init, get value() { return this._v; }, set value(v: T) { this._v = v; subs.forEach((f) => f(v)); }, subs };
}
export function useStore<T>(s: ReturnType<typeof store<T>>): T {
  const [v, set] = useState<T>(s.value);
  useEffect(() => { s.subs.add(set); set(s.value); return () => { s.subs.delete(set); }; }, []);
  return v;
}

export interface RState {
  residentId: string; name: string | null; form: { shape: string; color: string; accent: string; feature: string; why: string } | null; tick: number;
  time: { label: string; day: number; hour: number; minute: number; season: string; daylight: number; dayOfYear: number };
  weather: string; x: number; y: number; facing: number; status: string; plan: { kind: string; label: string; progress: number } | null;
  needs: Record<string, number>; mood: string; inventory: Record<string, number>; thought: string; goal: string | null; selfVersion: number;
  resting: boolean; restReason: string | null; provider: string; live: boolean; paused: boolean; rev: string;
  counts: { structures: number; crops: number; recipes: number; blueprints: number; creations: number; collapses: number }; lifeSpeed: number;
}
export const state = store<RState | null>(null);
export const connected = store(false);
export const lastEvent = store<{ event: string; data: any; at: number } | null>(null);
type Listener = (s: RState) => void;
const listeners = new Set<Listener>();
export const onState = (f: Listener) => { listeners.add(f); return () => listeners.delete(f); };

export async function api<T = any>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(path, init);
  if (!r.ok) throw Object.assign(new Error(`${path} ${r.status}`), { status: r.status, body: await r.text().catch(() => '') });
  return r.json();
}

let ws: WebSocket | null = null;
export function connect() {
  const url = (location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host + '/ws';
  const open = () => {
    ws = new WebSocket(url);
    ws.onopen = () => { connected.value = true; };
    ws.onclose = () => { connected.value = false; setTimeout(open, 2000); };
    ws.onmessage = (m) => {
      try {
        const msg = JSON.parse(m.data);
        if (msg.type === 'hello' || msg.type === 'state') { state.value = msg.state; listeners.forEach((l) => l(msg.state)); }
        else if (msg.type === 'event') lastEvent.value = { event: msg.event, data: msg.data, at: Date.now() };
      } catch { /* ignore */ }
    };
  };
  open();
  // poll as a fallback (e.g. when websockets are blocked)
  setInterval(async () => { if (!connected.value) { try { const s = await api<RState>('/api/resident'); state.value = s; listeners.forEach((l) => l(s)); } catch { /* offline */ } } }, 4000);
}

export function visitorId(): string {
  let v = localStorage.getItem('visitorId');
  if (!v) { v = 'v' + Math.random().toString(36).slice(2, 12); localStorage.setItem('visitorId', v); }
  return v;
}
