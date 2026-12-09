import type { ServerMessage } from '@town/shared';
import { store } from './store';

type TickHandler = (m: Extract<ServerMessage, { type: 'tick' }>) => void;
const tickHandlers = new Set<TickHandler>();
export const onTick = (h: TickHandler) => (tickHandlers.add(h), () => tickHandlers.delete(h));
const helloHandlers = new Set<() => void>();
export const onHello = (h: () => void) => (helloHandlers.add(h), () => helloHandlers.delete(h));

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(path, init);
  if (!r.ok) throw new Error(`${path}: ${r.status}`);
  return r.json() as Promise<T>;
}

export async function loadStatic() {
  const [map, chars] = await Promise.all([api<any>('/api/map'), api<any[]>('/api/characters')]);
  const infos: Record<string, any> = {};
  for (const c of chars) infos[c.id] = { id: c.id, name: c.name, job: c.job, appearance: c.appearance, age: c.age };
  store.set({ map, infos });
  return { map, infos };
}

let ws: WebSocket | null = null;
let retry = 0;
export function connect() {
  const proto = location.protocol === 'https:' ? 'wss' : 'ws';
  ws = new WebSocket(`${proto}://${location.host}/ws`);
  ws.onopen = () => {
    retry = 0;
    store.set({ connected: true });
  };
  ws.onmessage = (ev) => {
    let m: ServerMessage;
    try {
      m = JSON.parse(ev.data);
    } catch {
      return;
    }
    switch (m.type) {
      case 'hello':
        store.applySnapshot(m.snapshot);
        helloHandlers.forEach((h) => h());
        break;
      case 'tick':
        store.applyTick(m);
        tickHandlers.forEach((h) => h(m));
        break;
      case 'visitors':
        store.set({ visitors: m.n });
        break;
      case 'reset':
        location.reload();
        break;
    }
  };
  ws.onclose = () => {
    store.set({ connected: false });
    setTimeout(connect, Math.min(8000, 800 * 2 ** retry++));
  };
  ws.onerror = () => ws?.close();
  setInterval(() => ws?.readyState === 1 && ws.send(JSON.stringify({ type: 'ping' })), 25000);
}
