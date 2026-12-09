import { useEffect, useState } from 'preact/hooks';
import { api } from '../net/connection';
import { store, useStore } from '../net/store';
import { bus } from './bus';

interface Info {
  whisperMax: number;
  noteMax: number;
  noticeMax?: number;
  offerings: Array<{ kind: string; label: string; icon: string }>;
  places: Array<{ id: string; name: string }>;
  events: Array<{ id: string; label: string; description: string; votes: number; needed: number; cooldownSec: number }>;
}
type Tab = 'whisper' | 'gift' | 'board' | 'events';
interface NoticeView { id: number; text: string; day: number; readBy: number }
interface Msg { ok: boolean; text: string }

async function post(url: string, body: unknown): Promise<{ ok: boolean; data: any }> {
  try {
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    return { ok: r.ok, data: await r.json().catch(() => ({})) };
  } catch {
    return { ok: false, data: { error: 'Could not reach the town.' } };
  }
}

export function Interact({ onClose }: { onClose: () => void }) {
  const infos = useStore((s) => s.infos);
  const target = useStore((s) => s.whisperTo);
  const [info, setInfo] = useState<Info | null>(null);
  const [tab, setTab] = useState<Tab>('whisper');
  const [to, setTo] = useState<string>(target ?? '');
  const [text, setText] = useState('');
  const [kind, setKind] = useState('flower');
  const [place, setPlace] = useState('square');
  const [note, setNote] = useState('');
  const [msg, setMsg] = useState<Msg | null>(null);
  const [busy, setBusy] = useState(false);
  const [notices, setNotices] = useState<NoticeView[]>([]);
  const [pin, setPin] = useState('');

  const load = () => {
    api<Info>('/api/visitor/info').then(setInfo).catch(() => {});
    api<NoticeView[]>('/api/notices').then(setNotices).catch(() => {});
  };
  useEffect(() => {
    load();
    const t = setInterval(load, 6000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => { if (target) setTo(target); }, [target]);
  useEffect(() => { if (!to) { const first = Object.keys(infos)[0]; if (first) setTo(first); } }, [infos]);
  const max = info?.whisperMax ?? 140;

  const send = async (url: string, body: unknown, ok: (d: any) => string) => {
    setBusy(true);
    const r = await post(url, body);
    setBusy(false);
    setMsg({ ok: r.ok && r.data.ok !== false, text: r.ok ? ok(r.data) : r.data.error ?? 'Something went wrong.' });
    if (r.ok) load();
    return r.ok;
  };

  return (
    <section class="panel interact" aria-label="Interact with the town">
      <header class="panel-head"><h2>Reach into the town</h2><button class="x" onClick={onClose} aria-label="Close">×</button></header>
      <div class="seg tabs" role="tablist">
        {([['whisper', '🎐 Whisper'], ['gift', '🎁 Gift'], ['board', '📌 Notice'], ['events', '✨ Nudge the day']] as Array<[Tab, string]>).map(([t, l]) => (
          <button role="tab" aria-selected={tab === t} class={tab === t ? 'on' : ''} onClick={() => { setTab(t); setMsg(null); }}>{l}</button>
        ))}
      </div>
      <div class="tabbody">
        {tab === 'whisper' && (
          <form onSubmit={async (e) => { e.preventDefault(); if (text.trim() && await send('/api/whisper', { to, text }, () => 'The wind carries your words…')) setText(''); }}>
            <p class="hint">Be a voice in the wind. They'll overhear it, think about it, and might act, but it's only a suggestion, never an order.</p>
            <label class="field">To
              <select value={to} onChange={(e) => setTo((e.target as HTMLSelectElement).value)}>
                {Object.values(infos).map((c) => <option value={c.id}>{c.name}</option>)}
              </select>
            </label>
            <label class="field">Your whisper
              <textarea value={text} maxLength={max} rows={3} placeholder="The pond looks lovely at this hour…" onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} />
            </label>
            <div class="row"><span class="dim">{text.length}/{max}</span><button class="primary" disabled={busy || !text.trim()}>Whisper</button></div>
          </form>
        )}
        {tab === 'gift' && (
          <form onSubmit={async (e) => { e.preventDefault(); if (await send('/api/offering', { kind, place, note: note || undefined }, (d) => `Left ${d.item?.name ?? 'a gift'} for someone to find.`)) setNote(''); }}>
            <p class="hint">Leave a small gift somewhere in town. Someone will stumble on it.</p>
            <div class="gifts">
              {(info?.offerings ?? []).map((o) => (
                <button type="button" class={`gift ${kind === o.kind ? 'on' : ''}`} onClick={() => setKind(o.kind)} aria-pressed={kind === o.kind}><span>{o.icon}</span>{o.label}</button>
              ))}
            </div>
            <label class="field">Where
              <select value={place} onChange={(e) => { setPlace((e.target as HTMLSelectElement).value); bus.scene?.focusLocation((e.target as HTMLSelectElement).value); }}>
                {(info?.places ?? []).map((p) => <option value={p.id}>{p.name}</option>)}
              </select>
            </label>
            <label class="field">Little note (optional)
              <input value={note} maxLength={info?.noteMax ?? 60} placeholder="for whoever needs it" onInput={(e) => setNote((e.target as HTMLInputElement).value)} />
            </label>
            <div class="row"><span /><button class="primary" disabled={busy}>Leave gift</button></div>
          </form>
        )}
        {tab === 'board' && (
          <form onSubmit={async (e) => { e.preventDefault(); if (pin.trim() && await send('/api/notice', { text: pin }, () => 'Pinned to the noticeboard in the square.')) { setPin(''); bus.scene?.focusLocation('square'); } }}>
            <p class="hint">Pin a short note to the town noticeboard. Villagers who wander past will read it, and it falls off the board after a few days.</p>
            <label class="field">Your note
              <input value={pin} maxLength={info?.noticeMax ?? 90} placeholder="Lost: one very smug cat. Answers to nothing." onInput={(e) => setPin((e.target as HTMLInputElement).value)} />
            </label>
            <div class="row"><span class="dim">{pin.length}/{info?.noticeMax ?? 90}</span><button class="primary" disabled={busy || !pin.trim()}>Pin it</button></div>
            <ul class="notes">
              {notices.length === 0 && <li class="dim">The board is bare.</li>}
              {notices.map((n) => <li key={n.id}>“{n.text}” <span class="dim">· read by {n.readBy}</span></li>)}
            </ul>
          </form>
        )}
        {tab === 'events' && (
          <div>
            <p class="hint">Small things can happen if enough visitors want them. Each vote counts once.</p>
            {(info?.events ?? []).map((e) => (
              <div class="evt">
                <div><b>{e.label}</b><div class="dim">{e.description}</div></div>
                <button disabled={busy || e.cooldownSec > 0} onClick={() => send('/api/vote', { event: e.id }, (d) => (d.triggered ? 'It happens!' : `Vote counted (${d.votes}/${d.needed}).`))}>
                  {e.cooldownSec > 0 ? `${Math.ceil(e.cooldownSec / 60)}m` : `Vote ${e.votes}/${e.needed}`}
                </button>
              </div>
            ))}
          </div>
        )}
        {msg && <div class={`msg ${msg.ok ? 'ok' : 'err'}`} role="status">{msg.text}</div>}
      </div>
    </section>
  );
}
