import { useEffect, useState } from 'preact/hooks';
import type { TimelineView } from '@town/shared';
import { api } from '../net/connection';
import { store, useStore } from '../net/store';
import { bus } from './bus';

const ICON: Record<string, string> = { relationship: '💞', secret: '🗝️', story: '📰', goal: '🎯', arrival: '🚪', calendar: '📅', craft: '🔧', world: '🌦️', friends: '🤝', rivals: '⚡', close: '💖' };

export function Timeline({ onClose }: { onClose: () => void }) {
  const infos = useStore((s) => s.infos);
  const [items, setItems] = useState<TimelineView[] | null>(null);
  useEffect(() => {
    let dead = false;
    const load = () => api<TimelineView[]>('/api/timeline').then((x) => !dead && setItems(x)).catch(() => !dead && setItems([]));
    load();
    const t = setInterval(load, 8000);
    return () => { dead = true; clearInterval(t); };
  }, []);
  const days = new Map<number, TimelineView[]>();
  for (const it of items ?? []) (days.get(it.day) ?? days.set(it.day, []).get(it.day)!).push(it);
  return (
    <section class="panel" aria-label="Town history">
      <header class="panel-head"><h2>Town history</h2><button class="x" onClick={onClose} aria-label="Close">×</button></header>
      <div class="tabbody">
        {items && items.length === 0 && <p class="empty">Nothing historic yet. Friendships, feuds, secrets and headlines will collect here.</p>}
        {[...days.entries()].map(([day, list]) => (
          <div class="tl-day">
            <h3>Day {day + 1}</h3>
            <ol class="tl">
              {list.map((t) => (
                <li>
                  <span class="tl-ico" aria-hidden="true">{ICON[t.kind] ?? '•'}</span>
                  <div>
                    <div class="tl-title"><b>{t.title}</b> <time>{t.time.split(' ')[1]}</time></div>
                    <div class="tl-text">{t.text}</div>
                    <div class="tl-actors">{t.actors.map((a) => <button class="pill" onClick={() => { bus.scene?.focusChar(a); store.set({ selected: a, panel: null }); }}>{infos[a]?.name ?? a}</button>)}</div>
                  </div>
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
    </section>
  );
}
