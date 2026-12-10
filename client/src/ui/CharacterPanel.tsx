import { useEffect, useState } from 'preact/hooks';
import type { CharacterDetail } from '@town/shared';
import { api } from '../net/connection';
import { store, useStore } from '../net/store';
import { Portrait } from './Portrait';
import { bus } from './bus';

const NEEDS: Array<[keyof CharacterDetail['state']['needs'], string, string]> = [
  ['energy', 'Energy', '#f2cf6e'],
  ['hunger', 'Fed', '#e8a36a'],
  ['social', 'Social', '#f28cb1'],
  ['fun', 'Fun', '#7fb6e8'],
  ['purpose', 'Purpose', '#8fd19e'],
];

function Bar({ v, color, label }: { v: number; color: string; label: string }) {
  return (
    <div class="need" title={`${label}: ${Math.round(v)}`}>
      <span>{label}</span>
      <div class="track"><i style={{ width: `${Math.max(2, Math.min(100, v))}%`, background: color }} /></div>
    </div>
  );
}

function AffBar({ v }: { v: number }) {
  const pct = Math.min(100, Math.abs(v));
  return (
    <div class="aff" aria-label={`affinity ${Math.round(v)}`}>
      <i class="mid" />
      <i class="fill" style={{ [v >= 0 ? 'left' : 'right']: '50%', width: `${pct / 2}%`, background: v >= 0 ? '#8fd19e' : '#e8826a' }} />
    </div>
  );
}

type Tab = 'overview' | 'bonds' | 'mind' | 'diary';

export function CharacterPanel({ id, onClose }: { id: string; onClose: () => void }) {
  const info = useStore((s) => s.infos[id]);
  const live = useStore((s) => s.chars.find((c) => c.id === id));
  const [d, setD] = useState<CharacterDetail | null>(null);
  const [tab, setTab] = useState<Tab>('overview');
  useEffect(() => {
    let dead = false;
    setD(null);
    const load = () => api<CharacterDetail>(`/api/characters/${id}`).then((x) => !dead && setD(x)).catch(() => {});
    load();
    const t = setInterval(load, 2500);
    return () => {
      dead = true;
      clearInterval(t);
    };
  }, [id]);
  if (!info) return null;
  const p = d?.profile;
  const hour = store.state.time ? store.state.time.hour : 0;
  const curStep = d?.plan.filter((s) => s.hour <= hour).pop();
  const likes = d ? [...d.prefs.places.slice(0, 2), ...d.prefs.objects.slice(0, 1), ...d.prefs.topics.slice(0, 2)].filter((x) => x[1] > 0.5) : [];
  const dislikes = d ? [...d.prefs.places.slice(-2), ...d.prefs.objects.slice(-1), ...d.prefs.topics.slice(-2)].filter((x) => x[1] < -0.5) : [];
  return (
    <section class="panel char" aria-label={`${info.name} details`}>
      <header class="char-head">
        <Portrait ap={info.appearance} size={58} mood={live?.mood.valence ?? 0} ring={info.appearance.outfit} />
        <div class="char-title">
          <h2>{info.name}</h2>
          <div class="sub">{p ? `${p.age} · ${p.pronouns}${p.birthday ? ` · 🎂 ${p.birthday}` : ''}` : ''}{info.job ? ` · ${info.job}` : ' · no fixed job'}</div>
          <div class="mood">{live?.mood.emoji} {live?.mood.word} <span class="where">· {d?.state.locationName ?? '…'}</span></div>
        </div>
        <button class="x" onClick={onClose} aria-label="Close">×</button>
      </header>
      <div class="doing">
        <b>{live?.status ?? ''}</b> {d?.state.action || live?.action}
      </div>
      <div class="whisperbar"><button onClick={() => store.set({ panel: 'interact', whisperTo: id })}>🎐 Whisper to {info.name.split(' ')[0]}</button></div>
      <div class="seg tabs" role="tablist">
        {(['overview', 'bonds', 'mind', 'diary'] as Tab[]).map((t) => (
          <button role="tab" aria-selected={tab === t} class={tab === t ? 'on' : ''} onClick={() => setTab(t)}>{{ overview: 'About', bonds: 'Bonds', mind: 'Mind', diary: 'Diary' }[t]}</button>
        ))}
      </div>
      {!d && <div class="empty">Loading…</div>}
      {d && tab === 'overview' && (
        <div class="tabbody">
          <div class="needs">{NEEDS.map(([k, l, c]) => <Bar v={d.state.needs[k]} color={c} label={l} />)}</div>
          <div class="coins">🪙 {d.state.coins} coins{Object.entries(d.state.inventory).filter(([, n]) => n > 0).map(([k, n]) => <span class="pill">{k} ×{n}</span>)}</div>
          <p class="bio">{p!.backstory}</p>
          <div class="chips">{p!.traits.map((t) => <span class="pill">{t}</span>)}</div>
          {d.goalStates.length > 0 && (
            <>
              <h3>Goals</h3>
              <ul class="goals">
                {[...d.goalStates].sort((a, b) => Number(a.status === 'achieved') - Number(b.status === 'achieved') || (a.term === 'short' ? -1 : 1)).map((g) => (
                  <li class={g.status}>
                    <span class="gt">{g.status === 'achieved' ? '🏅' : g.term === 'long' ? '🌅' : '🎯'} {g.text}{g.status === 'achieved' && g.achievedDay !== null ? <em> · day {g.achievedDay + 1}</em> : null}</span>
                    {g.status === 'active' && <div class="track" title={`${Math.round(g.progress * 100)}%`}><i style={{ width: `${Math.max(2, g.progress * 100)}%`, background: g.term === 'long' ? '#b794f4' : '#f2cf6e' }} /></div>}
                  </li>
                ))}
              </ul>
            </>
          )}
          {d.projects.length > 0 && (
            <>
              <h3>Projects</h3>
              {d.projects.map((pr) => (
                <div class="proj"><div class="pt"><b>{pr.title}</b></div><div class="track"><i style={{ width: `${Math.round(pr.progress * 100)}%`, background: pr.status === 'done' ? '#8fd19e' : '#f2cf6e' }} /></div></div>
              ))}
            </>
          )}
          {d.creations.length > 0 && (
            <>
              <h3>Made</h3>
              <div class="chips">{d.creations.slice(-6).map((c) => <span class="pill" title={c.desc}>{c.name}</span>)}</div>
            </>
          )}
          <h3>Today's plan</h3>
          <ul class="plan">
            {d.plan.map((s) => (
              <li class={s === curStep ? 'now' : ''}><time>{String(Math.floor(s.hour)).padStart(2, '0')}:00</time> {s.activity} <em>@ {s.placeName}</em></li>
            ))}
            {d.plan.length === 0 && <li class="empty">Still deciding.</li>}
          </ul>
          {(likes.length > 0 || dislikes.length > 0) && (
            <>
              <h3>Likes &amp; dislikes</h3>
              <div class="chips">
                {likes.map(([n]) => <span class="pill good">♥ {n}</span>)}
                {dislikes.map(([n]) => <span class="pill bad">✕ {n}</span>)}
              </div>
            </>
          )}
          {p!.secret && (<><h3>Secret (out in the open)</h3><p class="secret">{p!.secret}</p></>)}
        </div>
      )}
      {d && tab === 'bonds' && (
        <div class="tabbody">
          {d.relationships.map((r) => (
            <div class="rel" onClick={() => { bus.scene?.focusChar(r.id); store.set({ selected: r.id }); }}>
              <Portrait ap={store.state.infos[r.id]?.appearance ?? info.appearance} size={32} />
              <div class="rel-main">
                <div class="rel-top"><b>{r.name}</b><span class="rel-label">{r.label}</span></div>
                <AffBar v={r.affinity} />
                {r.note && <div class="rel-note">“{r.note}”</div>}
              </div>
            </div>
          ))}
        </div>
      )}
      {d && tab === 'mind' && (
        <div class="tabbody">
          {d.reflections.length > 0 && <h3>Reflections</h3>}
          {d.reflections.map((m) => <div class="mem refl"><time>{m.time}</time>{m.text}</div>)}
          <h3>Recent memories</h3>
          {d.memories.map((m) => (
            <div class="mem"><time>{m.time}</time><span class="dots" title={`importance ${m.importance}`}>{'●'.repeat(Math.max(1, Math.round(m.importance / 3)))}</span> {m.text}</div>
          ))}
          {d.knows.length > 0 && <h3>Has heard</h3>}
          {d.knows.map((k) => <div class="mem gossip"><time>{k.from ? `via ${k.from}` : 'saw'}</time>{k.text}</div>)}
        </div>
      )}
      {d && tab === 'diary' && (
        <div class="tabbody">
          {d.diary.length === 0 && <div class="empty">No diary entries yet. They're written at midnight.</div>}
          {d.diary.map((e) => <div class="diary"><h4>Day {e.day + 1}</h4><p>{e.text}</p></div>)}
        </div>
      )}
    </section>
  );
}
