import { useEffect, useState } from 'preact/hooks';
import { store, useStore, jumpTo } from './net';

/**
 * The installed-app side: service worker, "Install" button (Android/desktop prompt, iPhone hint) and an opt-in
 * "Notify me" button for Web Push. Notifications only ever carry the Resident's own public highlights and daily story.
 */
const installEvent = store<any>(null);
const standalone = () => window.matchMedia?.('(display-mode: standalone)').matches || (navigator as any).standalone === true;

export function registerPWA() {
  if (typeof window === 'undefined') return;
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvent.value = e; });
  window.addEventListener('appinstalled', () => { installEvent.value = null; });
  if ('serviceWorker' in navigator && window.isSecureContext) {
    void navigator.serviceWorker.register('/sw.js').catch(() => undefined);
    navigator.serviceWorker.addEventListener('message', (m) => { if (m.data?.type === 'resubscribe') void subscribePush(true); });
  }
  openHashTarget();
  window.addEventListener('hashchange', openHashTarget);
}

/** #moment=42 (from a notification) jumps to that highlight's replay */
function openHashTarget() {
  const m = /^#moment=(\d+)$/.exec(location.hash);
  if (m) { void jumpTo(Number(m[1])); history.replaceState(null, '', location.pathname + location.search); }
}

const b64 = (s: string) => { const p = '='.repeat((4 - (s.length % 4)) % 4); const r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(r, (c) => c.charCodeAt(0)); };

export async function pushKey(): Promise<string> {
  try { const j = await (await fetch('/api/push/key')).json(); return j.enabled ? j.key : ''; } catch { return ''; }
}
export async function subscribePush(silent = false): Promise<'on' | 'denied' | 'unsupported' | 'error'> {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) return 'unsupported';
  try {
    const key = await pushKey();
    if (!key) return 'unsupported';
    const reg = await navigator.serviceWorker.ready;
    if (Notification.permission === 'default' && !silent) await Notification.requestPermission();
    if (Notification.permission !== 'granted') return 'denied';
    const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(key) }));
    const res = await fetch('/api/push/subscribe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ subscription: sub.toJSON() }) });
    if (!res.ok) return 'error';
    localStorage.setItem('pushOn', '1');
    return 'on';
  } catch { return 'error'; }
}
async function unsubscribePush() {
  try {
    const reg = await navigator.serviceWorker.ready; const sub = await reg.pushManager.getSubscription();
    if (sub) { await fetch('/api/push/unsubscribe', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ endpoint: sub.endpoint }) }); await sub.unsubscribe(); }
  } catch { /* ignore */ }
  localStorage.removeItem('pushOn');
}

export function AppLinks() {
  const [can, setCan] = useState(false); const [on, setOn] = useState(() => localStorage.getItem('pushOn') === '1'); const [note, setNote] = useState('');
  const ev = useStore(installEvent);
  useEffect(() => { void pushKey().then((k) => setCan(!!k && 'PushManager' in window)); }, []);
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) && !standalone();
  return (
    <span class="applinks">
      {ev && <> · <button class="linkish" onClick={async () => { ev.prompt(); await ev.userChoice; installEvent.value = null; }}>install app</button></>}
      {!ev && ios && <> · <button class="linkish" onClick={() => setNote('On iPhone: tap Share, then “Add to Home Screen”. Alerts work from the home-screen app.')}>install app</button></>}
      {can && <> · <button class="linkish" aria-pressed={on} onClick={async () => { if (on) { await unsubscribePush(); setOn(false); setNote('Alerts are off.'); return; } const r = await subscribePush(); setOn(r === 'on'); setNote(r === 'on' ? 'You will get a ping for big moments and the daily story. At most a few an hour.' : r === 'denied' ? 'Notifications are blocked in your browser settings.' : r === 'unsupported' ? ios ? 'On iPhone, add this page to your Home Screen first, then open it from there.' : 'This browser cannot do push alerts.' : 'Could not turn alerts on just now.'); }}>{on ? 'alerts on' : 'notify me'}</button></>}
      {note && <> · <i>{note}</i></>}
    </span>
  );
}
