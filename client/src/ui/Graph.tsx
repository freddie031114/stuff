import { useEffect, useRef, useState } from 'preact/hooks';
import type { GraphView } from '@town/shared';
import { api } from '../net/connection';
import { store, useStore } from '../net/store';
import { Portrait } from './Portrait';

interface N { id: string; name: string; color: string; mood: string; x: number; y: number; vx: number; vy: number; fixed?: boolean }

export function Graph({ onClose }: { onClose: () => void }) {
  const infos = useStore((s) => s.infos);
  const [g, setG] = useState<GraphView | null>(null);
  const nodes = useRef<N[]>([]);
  const [, force] = useState(0);
  const dragging = useRef<N | null>(null);
  const svg = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<string | null>(null);

  useEffect(() => {
    let dead = false;
    const load = () => api<GraphView>('/api/relationships').then((x) => !dead && setG(x)).catch(() => {});
    load();
    const t = setInterval(load, 4000);
    return () => { dead = true; clearInterval(t); };
  }, []);

  useEffect(() => {
    if (!g) return;
    const old = new Map(nodes.current.map((n) => [n.id, n]));
    nodes.current = g.nodes.map((n, i) => old.get(n.id) ?? { ...n, x: 300 + Math.cos(i * 2.1) * 120, y: 220 + Math.sin(i * 2.1) * 120, vx: 0, vy: 0 });
    for (const n of nodes.current) { const src = g.nodes.find((x) => x.id === n.id)!; n.mood = src.mood; n.color = src.color; }
  }, [g]);

  useEffect(() => {
    let raf = 0;
    let alpha = 1;
    const W = 600, H = 440;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const ns = nodes.current;
      if (!g || ns.length === 0) return;
      alpha = Math.max(0.03, alpha * 0.995);
      for (let i = 0; i < ns.length; i++)
        for (let j = i + 1; j < ns.length; j++) {
          const a = ns[i], b = ns[j];
          let dx = b.x - a.x, dy = b.y - a.y;
          const d2 = Math.max(60, dx * dx + dy * dy);
          const f = (9000 / d2) * alpha;
          const d = Math.sqrt(d2);
          dx /= d; dy /= d;
          a.vx -= dx * f; a.vy -= dy * f; b.vx += dx * f; b.vy += dy * f;
        }
      for (const e of g.edges) {
        const a = ns.find((n) => n.id === e.from), b = ns.find((n) => n.id === e.to);
        if (!a || !b) continue;
        const dx = b.x - a.x, dy = b.y - a.y;
        const d = Math.max(1, Math.hypot(dx, dy));
        const want = 230 - Math.max(0, e.affinity) * 1.6 + Math.max(0, -e.affinity) * 0.6;
        const k = 0.012 * alpha * (d - want) / d;
        a.vx += dx * k; a.vy += dy * k; b.vx -= dx * k; b.vy -= dy * k;
      }
      for (const n of ns) {
        n.vx += (W / 2 - n.x) * 0.004 * alpha; n.vy += (H / 2 - n.y) * 0.004 * alpha;
        if (n.fixed) { n.vx = n.vy = 0; continue; }
        n.vx *= 0.82; n.vy *= 0.82;
        n.x = Math.max(40, Math.min(W - 40, n.x + n.vx)); n.y = Math.max(40, Math.min(H - 40, n.y + n.vy));
      }
      force((v) => (v + 1) % 1e6);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [g]);

  const pt = (e: PointerEvent) => {
    const r = svg.current!.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * 600, y: ((e.clientY - r.top) / r.height) * 440 };
  };
  const ns = nodes.current;
  // merge A→B / B→A into one edge with two arrowheads of colour
  const pairs = new Map<string, { a: string; b: string; ab?: number; ba?: number; fam: number }>();
  for (const e of g?.edges ?? []) {
    const key = [e.from, e.to].sort().join('|');
    const p = pairs.get(key) ?? { a: [e.from, e.to].sort()[0], b: [e.from, e.to].sort()[1], fam: 0 };
    if (e.from === p.a) p.ab = e.affinity; else p.ba = e.affinity;
    p.fam = Math.max(p.fam, e.familiarity);
    pairs.set(key, p);
  }
  return (
    <section class="panel graph" aria-label="Relationship graph">
      <header class="panel-head"><h2>Who feels what</h2><button class="x" onClick={onClose} aria-label="Close">×</button></header>
      <svg ref={svg} viewBox="0 0 600 440" class="gsvg"
        onPointerMove={(e) => { if (dragging.current) { const p = pt(e as any); dragging.current.x = p.x; dragging.current.y = p.y; } }}
        onPointerUp={() => { if (dragging.current) dragging.current.fixed = false; dragging.current = null; }}
        onPointerLeave={() => { if (dragging.current) dragging.current.fixed = false; dragging.current = null; }}>
        {[...pairs.values()].map((p) => {
          const a = ns.find((n) => n.id === p.a), b = ns.find((n) => n.id === p.b);
          if (!a || !b) return null;
          const avg = ((p.ab ?? 0) + (p.ba ?? 0)) / ((p.ab !== undefined ? 1 : 0) + (p.ba !== undefined ? 1 : 0) || 1);
          const col = avg >= 0 ? `hsl(${120 + Math.min(1, avg / 60) * 20} ${30 + avg / 2}% ${48}%)` : `hsl(8 ${40 + Math.min(40, -avg / 2)}% 58%)`;
          const w = 1.5 + Math.min(6, p.fam / 14) + Math.abs(avg) / 25;
          const key = `${p.a}|${p.b}`;
          return (
            <g onPointerEnter={() => setHover(key)} onPointerLeave={() => setHover(null)}>
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="transparent" stroke-width="14" />
              <line x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={col} stroke-width={w} stroke-linecap="round" stroke-dasharray={avg < -20 ? '2 6' : undefined} opacity={hover && hover !== key ? 0.25 : 0.9} />
              {hover === key && (
                <text x={(a.x + b.x) / 2} y={(a.y + b.y) / 2 - 8} text-anchor="middle" class="elabel">
                  {`${infos[p.a]?.name.split(' ')[0]} → ${infos[p.b]?.name.split(' ')[0]}: ${Math.round(p.ab ?? 0)} · back: ${Math.round(p.ba ?? 0)}`}
                </text>
              )}
            </g>
          );
        })}
        {ns.map((n) => {
          const inf = infos[n.id];
          return (
            <g transform={`translate(${n.x} ${n.y})`} class="gnode" onPointerDown={(e) => { dragging.current = n; n.fixed = true; (e.target as Element).setPointerCapture?.(e.pointerId); }} onDblClick={() => store.set({ selected: n.id, panel: null })}>
              <foreignObject x="-22" y="-22" width="44" height="44">
                <div style="width:44px;height:44px;pointer-events:none">{inf && <Portrait ap={inf.appearance} size={44} ring="#fff3" />}</div>
              </foreignObject>
              <text y="38" text-anchor="middle" class="nlabel">{n.name.split(' ')[0]} {n.mood}</text>
            </g>
          );
        })}
      </svg>
      <p class="legend"><span style="color:#8fd19e">━ friendly</span> <span style="color:#e8826a">┅ rivals</span> · thicker = know each other better · drag nodes · double-click to open a character</p>
    </section>
  );
}
