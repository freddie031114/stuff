import { useMemo, useState } from 'preact/hooks';
import type { TownEvent } from '@town/shared';
import { useStore, store } from '../net/store';
import { kindStyle } from './kinds';
import { bus } from './bus';

const GROUPS: Array<[string, string]> = [
  ['all', 'All'],
  ['talk', 'Talk'],
  ['social', 'Bonds'],
  ['mind', 'Minds'],
  ['town', 'Town'],
];

export function jumpTo(ev: TownEvent) {
  const s = bus.scene;
  if (!s) return;
  const a = ev.actors?.[0];
  if (a && store.state.infos[a]) {
    s.focusChar(a);
    store.set({ selected: a });
  } else if (ev.place) s.focusLocation(ev.place);
}

export function Feed({ onClose }: { onClose?: () => void }) {
  const events = useStore((s) => s.events);
  const infos = useStore((s) => s.infos);
  const locs = useStore((s) => s.locations);
  const [who, setWho] = useState('');
  const [where, setWhere] = useState('');
  const [grp, setGrp] = useState('all');
  const list = useMemo(() => {
    const out: TownEvent[] = [];
    for (let i = events.length - 1; i >= 0 && out.length < 80; i--) {
      const e = events[i];
      if (e.kind === 'move' || e.kind === 'system') continue;
      if (who && !e.actors.includes(who)) continue;
      if (where && e.place !== where) continue;
      if (grp !== 'all' && kindStyle(e.kind).group !== grp) continue;
      out.push(e);
    }
    return out;
  }, [events, who, where, grp]);
  const nameOf = (id: string) => infos[id]?.name ?? id;
  return (
    <section class="panel feed" aria-label="Live feed">
      <header class="panel-head">
        <h2>Live feed</h2>
        {onClose && <button class="x" onClick={onClose} aria-label="Close feed">×</button>}
      </header>
      <div class="filters">
        <select value={who} onChange={(e) => setWho((e.target as HTMLSelectElement).value)} aria-label="Filter by character">
          <option value="">Everyone</option>
          {Object.values(infos).map((c) => <option value={c.id}>{c.name}</option>)}
        </select>
        <select value={where} onChange={(e) => setWhere((e.target as HTMLSelectElement).value)} aria-label="Filter by place">
          <option value="">Anywhere</option>
          {locs.map((l) => <option value={l.id}>{l.name}</option>)}
        </select>
      </div>
      <div class="seg" role="tablist">
        {GROUPS.map(([k, l]) => <button role="tab" aria-selected={grp === k} class={grp === k ? 'on' : ''} onClick={() => setGrp(k)}>{l}</button>)}
      </div>
      <ol class="events">
        {list.length === 0 && <li class="empty">Nothing yet… the town is waking up.</li>}
        {list.map((e) => {
          const k = kindStyle(e.kind);
          return (
            <li key={e.id} class="ev" style={{ '--c': k.color } as any} onClick={() => jumpTo(e)} title="Click to jump the camera">
              <span class="ev-ico" aria-hidden="true">{k.icon}</span>
              <div class="ev-body">
                <div class="ev-meta">
                  <span class="ev-time">{e.time}</span>
                  {e.actors.slice(0, 2).map((a) => <b>{nameOf(a)}</b>)}
                  <span class="ev-kind">{k.label}</span>
                </div>
                <div class="ev-text">{e.text}</div>
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
