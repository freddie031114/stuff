import { useState, useRef } from 'preact/hooks';

/** Categorical slots from the validated reference palette (dark-surface steps): blue, orange, aqua, magenta. */
export const SERIES = ['#338ced', '#e76624', '#00a888', '#e24d8b'];

export interface Series { name: string; color?: string; points: Array<{ x: number; y: number }> }

/** A thin-line chart with a crosshair tooltip, a legend for 2+ series, direct end labels, and a table view. One y-axis only. */
export function LineChart({ title, series, unit = '', height = 150, xLabel = 'Day', note }: { title: string; series: Series[]; unit?: string; height?: number; xLabel?: string; note?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const ref = useRef<SVGSVGElement>(null);
  const W = 320, padL = 34, padR = 8, padT = 8, padB = 20;
  const xs = [...new Set(series.flatMap((s) => s.points.map((p) => p.x)))].sort((a, b) => a - b);
  const ys = series.flatMap((s) => s.points.map((p) => p.y));
  const has = xs.length >= 2 && ys.length >= 2;
  const minX = xs[0] ?? 0, maxX = xs[xs.length - 1] ?? 1;
  let maxY = Math.max(...ys, 1e-9), minY = Math.min(0, ...ys);
  if (minY < 0) minY = Math.min(minY, -0.0001);
  if (maxY === minY) maxY = minY + 1;
  const nice = (v: number) => { const p = Math.pow(10, Math.floor(Math.log10(Math.abs(v) || 1))); const m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; };
  const top = maxY > 0 ? nice(maxY) : maxY;
  const sx = (x: number) => padL + ((x - minX) / Math.max(1, maxX - minX)) * (W - padL - padR);
  const sy = (y: number) => padT + (1 - (y - minY) / (top - minY)) * (height - padT - padB);
  const cols = series.map((s, i) => s.color ?? SERIES[i % SERIES.length]);
  const onMove = (e: MouseEvent | TouchEvent) => {
    const r = ref.current!.getBoundingClientRect(); const cx = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const px = ((cx - r.left) / r.width) * W; let best = xs[0], bd = 1e9;
    for (const x of xs) { const d = Math.abs(sx(x) - px); if (d < bd) { bd = d; best = x; } }
    setHover(best);
  };
  const fmt = (v: number) => (Math.abs(v) >= 100 ? Math.round(v).toString() : (Math.round(v * 100) / 100).toString()) + unit;
  const ticks = [minY, minY + (top - minY) / 2, top];
  return (
    <figure class="chart">
      <figcaption>{title}</figcaption>
      {has ? (
        <svg ref={ref} viewBox={`0 0 ${W} ${height}`} role="img" aria-label={title} onMouseMove={onMove} onTouchMove={onMove} onMouseLeave={() => setHover(null)} onTouchEnd={() => setHover(null)}>
          {ticks.map((t) => (<g key={t}><line x1={padL} x2={W - padR} y1={sy(t)} y2={sy(t)} class="grid" /><text x={padL - 4} y={sy(t) + 3} class="axis" text-anchor="end">{fmt(t)}</text></g>))}
          <text x={padL} y={height - 5} class="axis">{xLabel} {minX}</text><text x={W - padR} y={height - 5} class="axis" text-anchor="end">{maxX}</text>
          {series.map((s, i) => (
            <g key={s.name}>
              <polyline fill="none" stroke={cols[i]} stroke-width="2" stroke-linejoin="round" stroke-linecap="round" points={s.points.map((p) => `${sx(p.x)},${sy(p.y)}`).join(' ')} />
              {s.points.length > 0 && <circle cx={sx(s.points[s.points.length - 1].x)} cy={sy(s.points[s.points.length - 1].y)} r="3.5" fill={cols[i]} class="ring" />}
            </g>
          ))}
          {hover !== null && (<g><line x1={sx(hover)} x2={sx(hover)} y1={padT} y2={height - padB} class="cross" />{series.map((s, i) => { const p = s.points.find((q) => q.x === hover); return p ? <circle key={s.name} cx={sx(hover)} cy={sy(p.y)} r="4" fill={cols[i]} class="ring" /> : null; })}</g>)}
        </svg>
      ) : (<div class="empty">Not enough days yet.</div>)}
      {hover !== null && (<div class="tip" role="status">{xLabel} {hover}: {series.map((s, i) => { const p = s.points.find((q) => q.x === hover); return p ? <span key={s.name}><i style={{ background: cols[i] }} />{series.length > 1 ? s.name + ' ' : ''}{fmt(p.y)}</span> : null; })}</div>)}
      {series.length > 1 && (<div class="legend">{series.map((s, i) => (<span key={s.name}><i style={{ background: cols[i] }} />{s.name}</span>))}</div>)}
      {note && <div class="note">{note}</div>}
      <details class="tableview"><summary>Table</summary>
        <table><thead><tr><th>{xLabel}</th>{series.map((s) => <th key={s.name}>{s.name}</th>)}</tr></thead>
          <tbody>{xs.slice(-40).map((x) => (<tr key={x}><td>{x}</td>{series.map((s) => <td key={s.name}>{(s.points.find((p) => p.x === x)?.y ?? '')}</td>)}</tr>))}</tbody></table>
      </details>
    </figure>
  );
}

export function wordDiff(a: string, b: string): Array<{ t: string; k: 'same' | 'add' | 'del' }> {
  const A = a.split(/(\s+)/), B = b.split(/(\s+)/);
  const n = A.length, m = B.length;
  if (n * m > 160000) return [{ t: a, k: 'del' }, { t: ' ', k: 'same' }, { t: b, k: 'add' }];
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: Array<{ t: string; k: 'same' | 'add' | 'del' }> = [];
  let i = 0, j = 0;
  while (i < n && j < m) { if (A[i] === B[j]) { out.push({ t: A[i], k: 'same' }); i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) out.push({ t: A[i++], k: 'del' }); else out.push({ t: B[j++], k: 'add' }); }
  while (i < n) out.push({ t: A[i++], k: 'del' }); while (j < m) out.push({ t: B[j++], k: 'add' });
  return out;
}
export function Diff({ a, b }: { a: string; b: string }) {
  return <p class="diff">{wordDiff(a, b).map((s, i) => (s.k === 'same' ? <span key={i}>{s.t}</span> : s.k === 'add' ? <ins key={i}>{s.t}</ins> : <del key={i}>{s.t}</del>))}</p>;
}
