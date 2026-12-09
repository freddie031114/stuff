import { useEffect, useState } from 'preact/hooks';
import type { Newspaper } from '@town/shared';
import { api } from '../net/connection';

export function Paper({ onClose }: { onClose: () => void }) {
  const [list, setList] = useState<Array<{ day: number; headline: string }> | null>(null);
  const [day, setDay] = useState<number | null>(null);
  const [paper, setPaper] = useState<Newspaper | null>(null);

  useEffect(() => {
    let dead = false;
    const load = () => api<Array<{ day: number; headline: string }>>('/api/newspapers').then((l) => { if (!dead) { setList(l); setDay((d) => d ?? l[0]?.day ?? null); } }).catch(() => !dead && setList([]));
    load();
    const t = setInterval(load, 15000);
    return () => { dead = true; clearInterval(t); };
  }, []);
  useEffect(() => {
    if (day === null) return;
    api<Newspaper>(`/api/newspaper/${day}`).then(setPaper).catch(() => setPaper(null));
  }, [day]);

  const idx = list && day !== null ? list.findIndex((p) => p.day === day) : -1;
  const older = list && idx >= 0 && idx < list.length - 1 ? list[idx + 1].day : null;
  const newer = list && idx > 0 ? list[idx - 1].day : null;

  return (
    <section class="panel paper-panel" aria-label="The Town Crier">
      <header class="panel-head"><h2>The Town Crier</h2><button class="x" onClick={onClose} aria-label="Close">×</button></header>
      {list && list.length === 0 && <p class="empty">The first edition is printed at midnight (town time). Check back soon.</p>}
      {paper && (
        <article class="paper">
          <div class="paper-top">
            <span>{paper.dateLabel}</span>
            <span class="paper-price">One coin · Est. this morning</span>
            <span>{paper.weatherNote}</span>
          </div>
          <h1 class="masthead">The Tiny Town Crier</h1>
          <div class="tagline">{paper.tagline}</div>
          <h2 class="headline">{paper.headline}</h2>
          <div class="columns">
            {paper.stories.map((s, i) => (
              <section class={`story ${i === 0 ? 'lead' : ''}`}>
                <span class="tag">{s.tag}</span>
                <h3>{s.title}</h3>
                <p>{s.body}</p>
              </section>
            ))}
          </div>
        </article>
      )}
      {list && list.length > 0 && (
        <footer class="paper-nav">
          <button disabled={older === null} onClick={() => older !== null && setDay(older)}>← Earlier</button>
          <select value={day ?? ''} onChange={(e) => setDay(Number((e.target as HTMLSelectElement).value))} aria-label="Choose an edition">
            {list.map((p) => <option value={p.day}>Day {p.day + 1}: {p.headline.slice(0, 40)}</option>)}
          </select>
          <button disabled={newer === null} onClick={() => newer !== null && setDay(newer)}>Later →</button>
        </footer>
      )}
    </section>
  );
}
