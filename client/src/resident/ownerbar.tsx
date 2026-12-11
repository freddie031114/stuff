import { useEffect, useRef, useState } from 'preact/hooks';

/**
 * A banner for the owner: when Kami is waiting for a tap (an approval card, or a draft ready to send) it shows on screen here.
 * It only works in a browser where the owner has logged in to the panel once (the panel's own login cookie is what lets these two
 * calls through); for everyone else the calls are refused and nothing shows. Nothing secret is read: only ids and counts.
 * Swipe it sideways (or tap x) to put it away: the ids you put away are remembered on this phone, so it comes back only for something NEW.
 */
const KEY = 'ownerbar.dismissed';
const load = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };
const save = (k: string[]) => { try { localStorage.setItem(KEY, JSON.stringify(k.slice(-200))); } catch { /* private mode */ } };

export function OwnerBar({ onCount }: { onCount?: (n: number) => void }) {
  const [items, setItems] = useState<{ a: string[]; d: string[] } | null>(null);
  const [gone, setGone] = useState<string[]>(load);
  const [dx, setDx] = useState(0); const drag = useRef<{ x: number; moved: boolean } | null>(null);
  useEffect(() => {
    let off = false, t: any, every = 20000;
    const poll = async () => {
      try {
        const h = { 'x-panel': '1' };
        // ask first whether this browser is the owner's (always 200): a visitor never triggers a 401 in the console
        const who = await fetch('/panel/whoami', { credentials: 'same-origin' }).then((x) => (x.ok ? x.json() : { owner: false })).catch(() => ({ owner: false }));
        if (!who.owner) { if (!off) setItems(null); if (every < 300000) { every = 300000; clearInterval(t); t = setInterval(poll, every); } return; }
        if (every > 20000) { every = 20000; clearInterval(t); t = setInterval(poll, every); }
        const [a, o] = await Promise.all([fetch('/panel/api/approvals', { credentials: 'same-origin', headers: h }), fetch('/panel/api/outbox', { credentials: 'same-origin', headers: h })]);
        if (!a.ok) { if (!off) setItems(null); if (a.status === 401 && every < 300000) { every = 300000; clearInterval(t); t = setInterval(poll, every); } return; } // not logged in to the panel: show nothing, and ask only every 5 minutes
        const ad = await a.json(), od = o.ok ? await o.json() : { items: [] };
        if (!off) setItems({ a: (ad.pending ?? []).map((x: any) => `a${x.id}`), d: (od.items ?? []).map((x: any) => `d${x.id}`) });
      } catch { /* offline: try again later */ }
    };
    void poll(); t = setInterval(poll, every);
    return () => { off = true; clearInterval(t); };
  }, []);
  const a = (items?.a ?? []).filter((k) => !gone.includes(k)), d = (items?.d ?? []).filter((k) => !gone.includes(k));
  const count = a.length + d.length;
  useEffect(() => { onCount?.(count); const base = document.title.replace(/^\(\d+\) /, ''); document.title = count ? `(${count}) ${base}` : base; }, [count]);
  if (!count) return null;
  const away = () => { const next = [...gone, ...a, ...d]; save(next); setGone(next); setDx(0); };
  const bits = [a.length ? `${a.length} thing${a.length > 1 ? 's' : ''} waiting for your OK` : '', d.length ? `${d.length} draft${d.length > 1 ? 's' : ''} ready to send` : ''].filter(Boolean).join(' · ');
  const down = (e: PointerEvent) => { if ((e.target as HTMLElement).closest('.ownerx')) return; drag.current = { x: e.clientX, moved: false }; try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* ignore */ } };
  const move = (e: PointerEvent) => { const g = drag.current; if (!g) return; const v = e.clientX - g.x; if (Math.abs(v) > 6) g.moved = true; setDx(v); };
  const up = () => { const g = drag.current; drag.current = null; if (g && Math.abs(dx) > 70) away(); else setDx(0); };
  return <div class="ownerbar" style={{ transform: `translateX(${dx}px)`, opacity: Math.max(0.25, 1 - Math.abs(dx) / 260), touchAction: 'pan-y' }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
    <a draggable={false} href="/panel#approvals" target="_blank" rel="noopener" onClick={(e) => { if (drag.current?.moved || Math.abs(dx) > 6) e.preventDefault(); }}><b>Kami needs you</b><span>{bits}</span><i>Open</i></a>
    <button class="ownerx" aria-label="Dismiss" onClick={away}>×</button>
  </div>;
}
