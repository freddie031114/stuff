import { useEffect, useState } from 'preact/hooks';

/**
 * A banner for the owner: when Kami is waiting for a tap (an approval card, or a draft ready to send) it shows on screen here.
 * It only works in a browser where the owner has logged in to the panel once (the panel's own login cookie is what lets these two
 * calls through); for everyone else the calls are refused and nothing shows. Nothing secret is read: only the counts.
 */
export function OwnerBar() {
  const [n, setN] = useState<{ approvals: number; drafts: number } | null>(null);
  useEffect(() => {
    let off = false, t: any;
    const poll = async () => {
      try {
        const h = { 'x-panel': '1' };
        const [a, o] = await Promise.all([fetch('/panel/api/approvals', { credentials: 'same-origin', headers: h }), fetch('/panel/api/outbox', { credentials: 'same-origin', headers: h })]);
        if (!a.ok) { if (!off) setN(null); return; } // not logged in to the panel: show nothing, and stop asking for a while
        const ad = await a.json(), od = o.ok ? await o.json() : { items: [] };
        if (!off) setN({ approvals: (ad.pending ?? []).length, drafts: (od.items ?? []).length });
      } catch { /* offline: try again later */ }
    };
    void poll(); t = setInterval(poll, 20000);
    return () => { off = true; clearInterval(t); };
  }, []);
  useEffect(() => { const c = (n?.approvals ?? 0) + (n?.drafts ?? 0); const base = document.title.replace(/^\(\d+\) /, ''); document.title = c ? `(${c}) ${base}` : base; }, [n]);
  if (!n || (!n.approvals && !n.drafts)) return null;
  const bits = [n.approvals ? `${n.approvals} thing${n.approvals > 1 ? 's' : ''} waiting for your OK` : '', n.drafts ? `${n.drafts} draft${n.drafts > 1 ? 's' : ''} ready to send` : ''].filter(Boolean).join(' · ');
  return <a class="ownerbar" href="/panel#approvals" target="_blank" rel="noopener" aria-live="polite"><b>Kami needs you</b><span>{bits}</span><i>Open</i></a>;
}
