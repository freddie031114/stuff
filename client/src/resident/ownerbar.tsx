import { useEffect, useRef, useState } from 'preact/hooks';

/**
 * "Needs you": for the owner only. When Kami is waiting for a tap (an approval card, a draft ready to send, a wish to review) a banner shows
 * at the top of the app; tap it to see the exact text of each approval with one-tap Approve / Decline. It works in a browser where the owner
 * has logged in to the panel once (the panel's own cookie lets these calls through); for anyone else the calls are refused and nothing shows.
 * Swipe the banner sideways (or tap x) to put it away: ids put away are remembered on this phone, and it returns only for something NEW.
 * The count also goes on the More tab (red badge) and on the app icon where the browser supports badges.
 */
const KEY = 'ownerbar.dismissed';
const load = (): string[] => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };
const save = (k: string[]) => { try { localStorage.setItem(KEY, JSON.stringify(k.slice(-200))); } catch { /* private mode */ } };
const H = { 'x-panel': '1', 'content-type': 'application/json' };
interface Appr { id: number; kind: string; title: string; detail: string; cents?: number }

export function OwnerBar({ onCount, hidden }: { onCount?: (n: number) => void; hidden?: boolean }) {
  const [data, setData] = useState<{ a: Appr[]; d: string[]; w: { id: number; text: string }[]; n: { id: string; level: string; text: string }[] } | null>(null);
  const [gone, setGone] = useState<string[]>(load); const [open, setOpen] = useState(false); const [msg, setMsg] = useState(''); const [busy, setBusy] = useState(0);
  const [dx, setDx] = useState(0); const drag = useRef<{ x: number; moved: boolean } | null>(null); const poller = useRef<() => void>(() => {});
  useEffect(() => {
    let off = false, t: any, every = 20000;
    const poll = async () => {
      try {
        const [a, o, w, nd] = await Promise.all(['approvals', 'outbox', 'inventions', 'needs'].map((x) => fetch(`/panel/api/${x}`, { credentials: 'same-origin', headers: H })));
        if (!a.ok) { if (!off) setData(null); if (a.status === 401 && every < 300000) { every = 300000; clearInterval(t); t = setInterval(poll, every); } return; } // not logged in: show nothing, ask rarely
        const ad = await a.json(), od = o.ok ? await o.json() : { items: [] }, wd = w.ok ? await w.json() : { wishes: [] }, nn = nd.ok ? await nd.json() : { alerts: [] };
        if (!off) setData({ a: ad.pending ?? [], d: (od.items ?? []).map((x: any) => `d${x.id}`), w: (wd.wishes ?? []).filter((x: any) => x.status === 'open').map((x: any) => ({ id: x.id, text: x.text })), n: nn.alerts ?? [] });
      } catch { /* offline: try again later */ }
    };
    poller.current = poll; void poll(); t = setInterval(poll, every);
    const vis = () => { if (!document.hidden) void poll(); }; document.addEventListener('visibilitychange', vis);
    return () => { off = true; clearInterval(t); document.removeEventListener('visibilitychange', vis); };
  }, []);
  const A = (data?.a ?? []).filter((x) => !gone.includes(`a${x.id}`)), D = (data?.d ?? []).filter((k) => !gone.includes(k)), W = (data?.w ?? []).filter((x) => !gone.includes(`w${x.id}`)), N = (data?.n ?? []).filter((x) => !gone.includes(`n${x.id}`));
  const count = A.length + D.length + W.length + N.length;
  useEffect(() => {
    onCount?.(count); const base = document.title.replace(/^\(\d+\) /, ''); document.title = count ? `(${count}) ${base}` : base;
    try { const nav: any = navigator; if (count) nav.setAppBadge?.(count); else nav.clearAppBadge?.(); } catch { /* not supported */ }
    if (!count) setOpen(false);
  }, [count]);
  useEffect(() => { if (!msg) return; const t = setTimeout(() => setMsg(''), 3500); return () => clearTimeout(t); }, [msg]);
  if (hidden || (!count && !msg)) return null;
  const away = () => { const next = [...gone, ...A.map((x) => `a${x.id}`), ...D, ...W.map((x) => `w${x.id}`), ...N.map((x) => `n${x.id}`)]; save(next); setGone(next); setDx(0); setOpen(false); };
  const decide = async (a: Appr, action: 'approve' | 'deny') => {
    setBusy(a.id);
    try {
      const r = await fetch(`/panel/api/approvals/${a.id}`, { method: 'POST', credentials: 'same-origin', headers: H, body: JSON.stringify({ action }) });
      try { navigator.vibrate?.(action === 'approve' ? 25 : [15, 40, 15]); } catch { /* not supported */ }
      setMsg(r.ok ? (action === 'approve' ? 'Approved ✓' : 'Declined') : 'That did not go through (it may have already been decided).');
    } catch { setMsg('No connection; nothing was changed.'); }
    setBusy(0); void poller.current();
  };
  const bits = [A.length ? `${A.length} thing${A.length > 1 ? 's' : ''} waiting for your OK` : '', D.length ? `${D.length} draft${D.length > 1 ? 's' : ''} ready to send` : '', W.length ? `${W.length} wish${W.length > 1 ? 'es' : ''} to review` : '', N.length ? `${N.length} heads-up${N.length > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ');
  const down = (e: PointerEvent) => { if ((e.target as HTMLElement).closest('.ownerx, .ownercards')) return; drag.current = { x: e.clientX, moved: false }; try { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); } catch { /* ignore */ } };
  const move = (e: PointerEvent) => { const g = drag.current; if (!g) return; const v = e.clientX - g.x; if (Math.abs(v) > 6) g.moved = true; setDx(v); };
  const up = () => { const g = drag.current; drag.current = null; if (g && Math.abs(dx) > 70) away(); else if (g && !g.moved) setOpen((o) => !o); setDx(0); };
  return <div class="ownerwrap">
    {count > 0 && <div class="ownerbar" style={{ transform: `translateX(${dx}px)`, opacity: Math.max(0.25, 1 - Math.abs(dx) / 260), touchAction: 'pan-y' }} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { drag.current = null; setDx(0); }}>
      <div class="ownerhead"><b>Needs you</b><span>{bits}</span><i>{open ? 'Hide' : 'Open'}</i></div>
      <button class="ownerx" aria-label="Dismiss" onClick={away}>×</button>
      {open && <div class="ownercards">
        {A.map((a) => <div class="oc" key={a.id}><b>{a.title}</b><pre>{a.detail}</pre><div class="ocbtns"><button class="yes" disabled={busy === a.id} onClick={() => decide(a, 'approve')}>Approve</button><button class="no" disabled={busy === a.id} onClick={() => decide(a, 'deny')}>Decline</button></div></div>)}
        {W.map((w) => <div class="oc" key={`w${w.id}`}><b>A wish to review</b><pre>{w.text}</pre><a href="/panel#inventions" target="_blank" rel="noopener">Open in the panel</a></div>)}
        {N.map((n) => <div class="oc" key={`n${n.id}`}><b>{n.level === 'bad' ? 'Needs attention' : 'Heads-up'}</b><pre>{n.text}</pre><div class="ocbtns"><button class="no" onClick={() => { const next = [...gone, `n${n.id}`]; save(next); setGone(next); }}>Got it</button></div></div>)}
        {D.length > 0 && <div class="oc"><b>{D.length} draft{D.length > 1 ? 's' : ''} ready to send</b><a href="/panel#approvals" target="_blank" rel="noopener">Open in the panel</a></div>}
      </div>}
    </div>}
    {msg && <div class="ownermsg" role="status">{msg}</div>}
  </div>;
}
