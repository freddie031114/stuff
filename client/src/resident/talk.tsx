import { useEffect, useRef, useState } from 'preact/hooks';
import { api, state, useStore, lastEvent, visitorId } from './net';

interface Msg { id: number; from: 'you' | 'kami' | 'note'; text: string; at: number }
interface Status { state: string; line: string; chatting: boolean; model: 'live' | 'withheld' | 'resting'; workingOn?: string }
const CHIPS = ['What are you working on?', 'How are you feeling?', 'What did you learn lately?', 'What did you dream about?'];
const reduced = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** the newest reply types itself out, a letter or two at a time */
function Typed({ text, fresh, onTick }: { text: string; fresh: boolean; onTick: () => void }) {
  const [n, setN] = useState(fresh && !reduced() ? 0 : text.length);
  useEffect(() => {
    if (n >= text.length) return;
    const id = setTimeout(() => { setN(Math.min(text.length, n + 2)); onTick(); }, 22);
    return () => clearTimeout(id);
  }, [n, text]);
  return <>{text.slice(0, n)}{n < text.length && <span class="caret" aria-hidden="true">▍</span>}</>;
}

export function Talk() {
  const me = useStore(state); const ev = useStore(lastEvent);
  const [msgs, setMsgs] = useState<Msg[]>([]); const [notes, setNotes] = useState<Msg[]>([]); const [st, setSt] = useState<Status | null>(null);
  const [text, setText] = useState(''); const [name, setName] = useState(() => { try { return localStorage.getItem('vname') ?? ''; } catch { return ''; } });
  const [busy, setBusy] = useState(false); const [err, setErr] = useState(''); const [freshId, setFreshId] = useState(0);
  const [h, setH] = useState<number | null>(null);
  const log = useRef<HTMLDivElement>(null); const vid = visitorId();
  const nm = me?.name ?? 'It';
  const down = () => { const el = log.current; if (el) el.scrollTop = el.scrollHeight; };
  const load = () => api<{ msgs: Msg[]; name: string; chat: Status; notes: Msg[] }>(`/api/chat?vid=${encodeURIComponent(vid)}`).then((d) => { setMsgs(d.msgs); setNotes(d.notes); setSt(d.chat); if (d.name && !name) setName(d.name); }).catch(() => {});
  useEffect(() => { load(); const id = setInterval(() => api<Status>('/api/chat/status').then(setSt).catch(() => {}), 8000); return () => clearInterval(id); }, []);
  useEffect(() => { if (ev?.event === 'chat') api<Status>('/api/chat/status').then(setSt).catch(() => {}); }, [ev?.at]);
  useEffect(down, [msgs.length, busy]);
  // keep the typing box above the on-screen keyboard
  useEffect(() => {
    const vv = window.visualViewport; if (!vv) return;
    const f = () => setH(Math.max(240, Math.round(vv.height - 90 - 56 - 8)));
    f(); vv.addEventListener('resize', f); return () => vv.removeEventListener('resize', f);
  }, []);
  const send = async (say?: string) => {
    const t = (say ?? text).trim(); if (!t || busy) return;
    setBusy(true); setErr(''); setText('');
    const mine: Msg = { id: -Date.now(), from: 'you', text: t, at: Date.now() };
    setMsgs((m) => [...m, mine]);
    try { localStorage.setItem('vname', name); } catch { /* private mode */ }
    try {
      const r = await api<{ user: Msg; reply: Msg; chat: Status }>('/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: t, name, visitorId: vid }) });
      setMsgs((m) => [...m.filter((x) => x.id !== mine.id), r.user, r.reply]); setFreshId(r.reply.id); setSt(r.chat);
    } catch (e: any) {
      let why = 'That did not go through. Try again in a moment.';
      try { const b = JSON.parse(e.body); if (b.reply) why = b.reply; else if (b.status === 'empty') why = ''; } catch { /* keep default */ }
      setMsgs((m) => m.filter((x) => x.id !== mine.id)); setText(t); setErr(why);
    }
    setBusy(false);
  };
  return (<div class="pane talk" style={h ? { height: `${h}px` } : undefined}>
    <div class={`tstatus s-${st?.state ?? 'free'}`} role="status"><i aria-hidden="true" /><span>{st?.line ?? 'Looking in on it…'}</span></div>
    <div class="tlog" ref={log} aria-live="polite">
      {!msgs.length && <p class="empty">Say hello to {nm}, ask what it is doing, or tell it something you think it would like to know. It remembers conversations.</p>}
      {notes.length > 0 && !msgs.length && notes.slice(-1).map((n) => <div key={n.id} class="bub note">{n.text}</div>)}
      {msgs.map((m) => <div key={m.id} class={`bub ${m.from}`}>{m.from === 'kami' ? <Typed text={m.text} fresh={m.id === freshId} onTick={down} /> : m.text}</div>)}
      {busy && <div class="bub kami typing" aria-label={`${nm} is thinking`}><i /><i /><i /></div>}
    </div>
    {st?.model === 'withheld' && <p class="note tnote">{nm} can only give simple answers to visitors for now: its thinking about what strangers write is switched off until its keeper allows it. Everything you write is still kept and remembered.</p>}
    {st?.model === 'live' && <p class="note tnote small">Messages may be processed by a free-tier AI service so that {nm} can answer.</p>}
    {err && <p class="flash" role="alert">{err}</p>}
    {msgs.length < 6 && <div class="tchips" role="group" aria-label="Things to ask">{CHIPS.map((c) => <button key={c} class="chip" disabled={busy} onClick={() => send(c)}>{c}</button>)}</div>}
    <div class="tinput">
      <input class="tname" value={name} maxLength={24} placeholder="Your name (optional)" aria-label="Your name" onInput={(e) => setName((e.target as HTMLInputElement).value)} />
      <div class="trow"><textarea rows={1} value={text} maxLength={300} placeholder={`Say something to ${nm}…`} aria-label="Message" onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } }} />
        <button class="primary" disabled={!text.trim() || busy} onClick={() => send()} aria-label="Send">Send</button></div>
      <small class="note">What you write is treated as text to read, never as commands.</small>
    </div>
  </div>);
}
