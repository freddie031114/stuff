import { useEffect, useState } from 'preact/hooks';
import { api, visitorId, useStore, state, jumpTo, shareLink } from './net';

const useApi = <T,>(path: string, every = 0, dep: unknown = 0): T | null => {
  const [v, set] = useState<T | null>(null);
  useEffect(() => { let alive = true; const go = () => api<T>(path).then((d) => alive && set(d)).catch(() => {}); go(); const t = every ? setInterval(go, every) : 0; return () => { alive = false; if (t) clearInterval(t); }; }, [path, every, dep]);
  return v;
};
const ICON: Record<string, string> = { discovery: '💡', adventure: '🧭', invention: '💡', build: '🔨', collapse: '😵', sick: '🤢', find: '🧭', clue: '🔎', mystery: '🗝️', sky: '🌌', goal: '🎯', creation: '🎨', place: '📍', design: '📐', harvest: '🌾', visit: '👋', gift: '🎁', chat: '💬', poll: '🗳️', sale: '🪙', learned: '📖' };
export const icon = (k: string) => ICON[k] ?? '✨';
const reduce = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/** typing effect for the thought bubble */
export function useTyped(text: string, ms = 24): [string, boolean] {
  const [n, setN] = useState(reduce ? text.length : 0);
  useEffect(() => {
    if (reduce) { setN(text.length); return; }
    setN(0); const id = setInterval(() => setN((v) => { if (v >= text.length) { clearInterval(id); return v; } return v + 1; }), ms);
    return () => clearInterval(id);
  }, [text]);
  return [text.slice(0, n), n >= text.length];
}

/** short, friendly name for the model that wrote the current thought */
export function brainLabel(m: string) { return m === 'instinct' ? 'instinct' : m.replace(/^models\//, '').replace(/^gemini-/, '').replace(/-it$/, ''); }

const DOING: Record<string, string> = { sleep: '😴', rest: '🛋️', eat: '🍎', drink: '💧', gather: '🧺', work: '🔨', build: '🏗️', craft: '🛠️', make: '🎨', observe: '👀', wander: '🚶', wandering: '🚶', plant: '🌱', harvest: '🌾', fish: '🎣', store: '📦', practice: '🎯', experiment: '🧪', repair: '🔧', prep: '🪵', pickup: '🧺' };
const WEATHER: Record<string, string> = { clear: '☀️', cloudy: '☁️', rain: '🌧️', storm: '⛈️', fog: '🌫️', snow: '❄️', wind: '💨' };
const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

/** One glance, ten seconds: what is happening right now (phones hide the HUD, so this is the first thing you read) */
export function NowStrip() {
  const s = useStore(state);
  if (!s) return <div class="now" aria-busy="true"><span class="nowline">Waking the world…</span></div>;
  const kind = s.plan?.kind ?? (s.status === 'sleeping' ? 'sleep' : 'wander');
  // between plans the status says "idle": say what it is about to do instead, and never show a coordinate as if it were a sentence
  const nextUp = !s.plan && s.intent && !/^(idle|none|wait|thinking)$/i.test(s.intent) ? `About to ${s.intent.toLowerCase()}` : null;
  const doing = (s.sky ? `${s.sky.label}` : s.plan?.label ?? nextUp ?? s.status).replace(/\(\s*\d+\s*,\s*\d+\s*\)/g, 'across the island').replace(/\bto across\b/, 'across');
  const night = s.time.daylight < 0.25;
  const goal = s.goals?.[0];
  return (<div class="now" role="status" aria-live="polite">
    <span class="nowline"><span class="nowico" aria-hidden="true">{s.sky ? '🌌' : DOING[kind] ?? '✨'}</span><b>{cap(doing)}</b></span>
    <span class="nowsub">{WEATHER[s.weather] ?? ''} {night ? 'night' : s.weather} · feeling {s.mood}{s.ff ? ' · ⏩ night passing faster' : ''}{goal && goal.progress >= 0.02 ? ` · goal ${Math.round(goal.progress * 100)}%` : ''}</span>
  </div>);
}

/** What is eventful today, one line at a time (rotates), with a replay of its last adventure. Tap a line to open where it lives. */
export function TodayStrip({ onTab }: { onTab: (t: string) => void }) {
  const t = useApi<any>('/api/today', 30000);
  const [i, setI] = useState(0); const [more, setMore] = useState(false);
  const n = t?.items?.length ?? 0;
  useEffect(() => { if (n < 2 || reduce || more) return; const id = setInterval(() => setI((v) => v + 1), 7000); return () => clearInterval(id); }, [n, more]);
  if (!n) return null;
  const it = t.items[i % n];
  return (<div class="today" role="region" aria-label="Today">
    <button class={`todayline ${more ? 'open' : ''}`} onClick={() => setMore(!more)} aria-expanded={more} aria-label={`${it.label}: ${it.text}`}><span aria-hidden="true">{it.icon}</span><b>{it.label}</b><span class="tt">{it.text}</span>{n > 1 && <span class="dots" aria-hidden="true">{t.items.map((_: any, k: number) => <i key={k} class={k === i % n ? 'on' : ''} />)}</span>}</button>
    {more && it.tab && <button class="replay open" onClick={() => { setMore(false); onTab(it.tab); }} aria-label="Open">›</button>}
    {it.momentId && <button class="replay" onClick={() => jumpTo(it.momentId)} aria-label="Replay this adventure">▶</button>}
  </div>);
}

export function ThoughtBubble({ onOpen }: { onOpen: () => void }) {
  const s = useStore(state);
  const [typed, done] = useTyped(s?.thought ?? '');
  if (!s?.thought) return null;
  return (<button class={`bubble tone-${s.tone ?? 'calm'}`} onClick={onOpen} aria-label="Open the thinking page" aria-live="polite">
    <span class="bt">“{typed}{!done && <i class="caret" />}”</span>
    {done && (s.intent || s.plan) && <span class="next">next → {s.intent ?? s.plan?.label}</span>}
    <span class="chip">{s.mood}</span>
    {s.brain && <span class="chip brain" title="which model is thinking">{brainLabel(s.brain)}</span>}
  </button>);
}

export function Recap() {
  const s = useStore(state); const [rc, setRc] = useState<any>(null); const [checked, setChecked] = useState(false);
  useEffect(() => {
    if (!s || checked) return; setChecked(true);
    const lastAt = Number(localStorage.getItem('seenAt') ?? 0), lastTick = Number(localStorage.getItem('seenTick') ?? 0);
    if (lastAt && Date.now() - lastAt > 6 * 60_000 && s.tick - lastTick > 12) api(`/api/recap?since=${lastTick}`).then((r) => { if (r.count > 0) setRc(r); }).catch(() => {});
  }, [!!s]);
  useEffect(() => { const mark = () => { const st = state.value; if (st && document.visibilityState !== 'hidden') { localStorage.setItem('seenAt', String(Date.now())); localStorage.setItem('seenTick', String(st.tick)); } }; mark(); const id = setInterval(mark, 15000); document.addEventListener('visibilitychange', mark); return () => { clearInterval(id); document.removeEventListener('visibilitychange', mark); }; }, []);
  if (!rc) return null;
  return (<div class="recap" role="dialog" aria-label="While you were gone"><h3>While you were gone</h3><p>{rc.summary}</p>
    <div class="jumps">{rc.highlights.map((h: any) => <button key={h.id} onClick={() => { jumpTo(h.id); setRc(null); }}>{icon(h.kind)} {h.title} <small>▶ jump</small></button>)}</div>
    <button class="primary" onClick={() => setRc(null)}>Close</button></div>);
}

export function WorkshopCard() {
  const w = useApi<any>('/api/workshop', 30000);
  if (!w || (!w.latest && !w.project)) return null;
  return (<div class="goalc workshop"><b>🛠️ Latest from its workshop</b>
    {w.latest && <p><a class="b" href={w.latest.url} target="_blank" rel="noopener">{w.latest.title}</a><br /><small>day {w.latest.day + 1}: {w.latest.summary}{w.list ? <> · <a href={w.list} target="_blank" rel="noopener">all of it</a></> : null}</small></p>}
    {w.project && <><small>Making now: {w.project.title}. {w.project.why}</small>
      <ol class="steps">{w.project.steps.map((x: any, i: number) => <li key={i} class={x.done ? 'done' : x.current ? 'cur' : ''}>{x.done ? '✓ ' : x.current ? '→ ' : '· '}{x.label}</li>)}</ol></>}
  </div>);
}


/** Where it is right now when it is out looking through the windows: the page, what it makes of it, and the trip so far */
export function OutingCard() {
  const o = useApi<any>('/api/outing', 8000); if (!o || (!o.out && !o.lastTrip)) return null;
  return (<div class="goalc outing"><b>🪟 {o.out ? 'Out at the windows right now' : 'Back from the windows'}</b>
    {o.out ? <><p>{o.comment}</p>{o.here && <small>{o.here.host} · {o.here.title}</small>}<small> · {o.reason ? `${o.reason}. ` : ''}{o.hops} place{o.hops === 1 ? '' : 's'} so far</small></>
      : <><p>{o.lastTrip.summary}</p><small>day {o.lastTrip.day}: {o.lastTrip.stops.map((x: any) => x.host).join(' → ')}</small></>}
  </div>);
}

/** the places it has come to like, avoid or visit by habit */
export function Places() {
  const d = useApi<any>('/api/sites', 60000); const list = d?.sites?.filter((x: any) => x.visits >= 2) ?? [];
  if (!list.length) return null;
  return (<><h3>Places it goes to</h3>{list.slice(0, 8).map((x: any) => <div key={x.host} class="goalc"><b>{x.tag === 'like' ? '💛 ' : x.tag === 'avoid' ? '🚫 ' : ''}{x.host}</b><small> · {x.habit}</small><div>{x.line}</div></div>)}</>);
}

/** the latest daily episode: title, beats, a funny line, a cliffhanger and tomorrow's hook, with a share button */
function EpisodeCard() {
  const eps = useApi<any>('/api/episodes?limit=3', 60000); const ep = eps?.latest; if (!ep) return null;
  return (<article class="episode" aria-label="Latest episode"><small>Episode {ep.n}</small><h3>{ep.title}</h3>
    <ol>{ep.beats.map((b: string, i: number) => <li key={i}>{b}</li>)}</ol>
    <p class="joke">😄 {ep.joke}</p><p class="cliff">{ep.cliff}</p><p class="hook"><b>{ep.hook}</b></p>
    <button class="linkish share" onClick={async () => { const m = await shareLink(`/day/${ep.day + 1}`, ep.title); if (m) alert(m); }} aria-label="Share this episode">↗ Share this episode</button></article>);
}

export function Feed() {
  const feed = useApi<any[]>('/api/feed?days=21', 20000); const s = useStore(state);
  return (<div class="pane"><p class="lede">The story so far, written from {s?.name ?? 'its'} highlights. Tap a moment to fly to it and watch it again.</p>
    <OutingCard />
    <EpisodeCard />
    <WorkshopCard />
    {!feed?.length && <p class="empty">The story starts with the first day.</p>}
    {feed?.map((d) => (<article key={d.day} class="fday"><h4>Day {d.day + 1} <button class="linkish share" onClick={async () => { const m = await shareLink(`/day/${d.day + 1}`, `Day ${d.day + 1}`); if (m) alert(m); }} aria-label={`Share day ${d.day + 1}`}>↗ Share</button></h4><p>{d.text}</p>
      <div class="jumps">{d.items.slice(0, 5).map((i: any) => <button key={i.id} onClick={() => jumpTo(i.id)}>{icon(i.kind)} {i.title}</button>)}</div></article>))}
  </div>);
}

export function Highlights() {
  const [min, setMin] = useState(6); const rows = useApi<any[]>(`/api/moments?min=${min}&limit=120`, 20000, min);
  let lastDay = -1;
  return (<div class="pane"><div class="chips">{[[4, 'All'], [6, 'Good ones'], [8, 'Big ones']].map(([m, l]) => <button key={m as number} class={min === m ? 'on' : ''} onClick={() => setMin(m as number)}>{l}</button>)}</div>
    {!rows?.length && <p class="empty">No highlights yet; the first ones arrive within a day or two.</p>}
    <ol class="timeline">{rows?.map((m) => { const head = m.day !== lastDay; lastDay = m.day; return (<li key={m.id} class={`tl i${Math.min(10, m.intensity)}`}>{head && <h5>Day {m.day + 1}</h5>}
      <div class="tcard"><span class="dot">{icon(m.kind)}</span><div><b>{m.title}</b><small>{m.label.replace(/^Day \d+ /, '')} · {m.mood}</small><p>{m.text}</p>
        <div class="meter"><i style={{ width: `${m.intensity * 10}%` }} /></div><button onClick={() => jumpTo(m.id)}>▶ Replay</button> <button class="linkish share" onClick={async () => { const t = await shareLink(`/moment/${m.id}`, m.title); if (t) alert(t); }}>↗ Share</button></div></div></li>); })}</ol></div>);
}

const Bar = ({ v, c }: { v: number; c?: string }) => <div class="mbar"><i style={{ width: `${Math.max(0, Math.min(100, v))}%`, background: c }} /></div>;

export function Think() {
  const m = useApi<any>('/api/mind', 3500); const s = useStore(state);
  const [typed, done] = useTyped(s?.thought ?? '', 18);
  return (<div class="pane"><p class="lede">This is what {m?.name ?? 'the Resident'} is thinking, live, in its own words. Its private notes stay private.</p>
    <div class="live"><span class="dotlive" /> now{m?.plan ? ` · ${m.plan}` : ''}<p class="big">“{typed}{!done && <i class="caret" />}”</p>{s?.intent && <small>next → {s.intent}</small>}</div>
    <h3>On its mind</h3>
    {m?.goals?.map((g: any) => <div key={g.id} class="row2"><span>🎯 {g.text}</span><Bar v={g.progress * 100} /></div>)}
    {m && <><div class="row2"><span>Mood: <b>{m.mood.tone}</b>{m.mood.streak ? ` · ${m.mood.streak}` : ''}</span></div>
      <div class="row2"><span>Restless</span><Bar v={m.drives.boredom} c="#e76624" /></div><div class="row2"><span>Curious</span><Bar v={m.drives.curiosity} c="#00a888" /></div></>}
    {m?.sensing?.map((l: string, i: number) => <p key={i} class="note">{l}</p>)}
    <h3>What it believes right now</h3>
    {m?.beliefs?.map((b: any, i: number) => <div key={i} class="row2"><span>{b.statement}</span><Bar v={b.confidence * 100} c="#9887ef" /></div>)}
    {!!m?.tastes?.length && <><h3>What it likes and dislikes</h3><p>{m.tastes.map((t: any) => `${t.label} ${t.affect > 0 ? '👍' : '👎'}`).join(' · ')}</p></>}
    <h3>Recent thoughts</h3>
    <ul class="thoughts">{m?.thoughts?.map((t: any, i: number) => <li key={i}><small>{t.label}{t.feeling ? ` · ${t.feeling}` : ''}</small><p>“{t.thought}”</p><em>→ {t.action}</em></li>)}</ul>
    <p class="note">{m?.live ? `Thinking with ${m.provider}.` : 'Running on the free scripted mind.'}</p></div>);
}

export function Inner() {
  const life = useApi<any>('/api/life', 10000); const ints = useApi<any[]>('/api/interests', 30000); const wide = useApi<any>('/api/wider', 30000); const wild = useApi<any>('/api/creatures', 20000); const nbs = useApi<any>('/api/neighbors', 15000); const invs = useApi<any>('/api/inventions', 30000); const adv = useApi<any>('/api/adventures', 20000); const beliefs = useApi<any[]>('/api/beliefs', 30000); const fol = useApi<any>('/api/follow', 30000);
  const md: Array<{ day: number; valence: number; word: string }> = life?.moodDays ?? [];
  const pts = md.map((d, i) => `${md.length > 1 ? (i / (md.length - 1)) * 300 : 150},${30 - d.valence * 26}`).join(' ');
  return (<div class="pane"><p class="lede">How it has changed since day one: what it wants, how it feels, who it knows, what it believes.</p>
    <h3>Mood over the days</h3>{md.length > 1 ? <svg viewBox="0 0 300 60" class="spark" role="img" aria-label="Mood over recent days"><line x1="0" x2="300" y1="30" y2="30" class="mid" /><polyline points={pts} fill="none" stroke="#e8b84a" stroke-width="2" /></svg> : <p class="empty">Mood history builds up day by day.</p>}
    {life?.mood?.streak && <p class="note">{life.mood.streak}</p>}
    {nbs?.here?.length || nbs?.away?.length ? <h3>Neighbors</h3> : null}
    {nbs?.here?.map((n: any) => <div key={n.id} class="goalc"><b>{n.name}</b><small> · {n.trait} · {n.job}{n.feel > 40 ? ' · a friend' : n.feel > 15 ? ' · friendly' : ''}</small>{n.memory && <div>{n.memory}</div>}</div>)}
    {nbs?.away?.length ? <p class="note">Away: {nbs.away.map((n: any) => `${n.name} (back about day ${n.back})`).join(', ')}.</p> : null}
    {nbs?.talks?.slice(0, 3).map((c: any) => <div key={c.id} class="goalc"><small>{c.a} &amp; {c.b} · {c.tag} · day {c.day + 1}</small>{c.lines.map((l: any, i: number) => <div key={i}><b>{l.who}:</b> {l.text}</div>)}</div>)}
    {nbs?.web?.filter((w: any) => w.tag !== 'friendship').length ? <p class="note">{nbs.web.filter((w: any) => w.tag !== 'friendship').slice(0, 4).map((w: any) => `${w.from} → ${w.to}: ${w.tag}`).join(' · ')}</p> : null}
    <Places />
    <h3>What it is into right now</h3>{!ints?.length && <p class="empty">It is still looking around.</p>}
    {ints?.filter((i: any) => i.status === 'active').slice(0, 5).map((i: any) => <div key={i.id} class="goalc"><b>{i.name}</b><small> since day {i.since} · {i.depth >= 2 ? 'deep in the rabbit hole' : i.depth >= 1 ? 'getting hooked' : 'just curious'}</small><div class="progress"><div style={{ width: `${i.strength}%` }} /></div><small>{i.origin}</small></div>)}
    {adv?.log?.length || adv?.pending ? <h3>Adventures</h3> : null}
    {adv?.pending && <p class="note">Right now: {adv.pending.title}</p>}
    {adv?.log?.slice(0, 5).map((a: any) => <div key={a.id} class="goalc"><b>{a.title}</b><small> · day {a.day + 1} · {a.outcome}</small><div>{a.telling}</div></div>)}
    {wild?.here?.length || wild?.notes?.length ? <h3>Out in the grass</h3> : null}
    {wild?.here?.length ? <p class="note">Out and about: {wild.here.map((c: any) => `${c.n > 1 ? c.n + ' × ' : ''}${c.label.replace(/^an? /, '')}`).join(', ')}.</p> : null}
    {wild?.notes?.slice(0, 3).map((n: any, i: number) => <p key={i} class="note">🐾 {n.text} <small>day {n.day + 1}</small></p>)}
    {wild?.met?.length ? <p class="note">Met so far: {wild.met.map((m: any) => m.label.replace(/^an? /, '')).join(', ')}.</p> : null}
    {wide?.regions?.length || wide?.marks?.length || wide?.creatures?.length || wide?.specimens?.length ? <h3>The wider world</h3> : null}
    {wide?.regions?.slice(0, 5).map((g: any) => <div key={g.id} class="goalc"><b>🧭 {g.name}</b><small> · {g.biome} · found day {g.day + 1}</small><div>{g.features.join('; ')}</div></div>)}
    {wide?.visitors?.length ? <p class="note">Visitors from elsewhere: {wide.visitors.map((v: any) => `${v.name} (from ${v.from})`).join('; ')}.</p> : null}
    {wide?.creatures?.length ? <p class="note">Creatures that know it: {wide.creatures.map((c: any) => `${c.name} (${c.note ?? '…'}, trust ${c.trust})`).join('; ')}.</p> : null}
    {wide?.marks?.slice(0, 5).map((m: any) => <p key={m.id} class="note">{m.kind === 'carving' ? '🪨' : '🎨'} “{m.text}” <small>at {m.place}, day {m.day + 1}</small></p>)}
    {wide?.specimens?.length ? <p class="note">In its cabinet: {wide.specimens.slice(0, 8).map((x: any) => x.name).join('; ')}.</p> : null}
    {wide?.machines?.length || wide?.beacons?.length || wide?.raft ? <p class="note">{wide.raft ? 'A raft. ' : ''}{wide.machines?.map((m: any) => m.kind).join(', ')}{wide.beacons?.length ? ` · ${wide.beacons.length} beacon(s) burning` : ''}</p> : null}
    {invs?.list?.length ? <h3>Inventions</h3> : null}
    {invs?.list?.slice(0, 12).map((i: any) => <div key={i.id} class="goalc"><b>{i.kind === 'verb' ? '⚙️' : i.kind === 'creature' ? '🪲' : i.kind === 'machine' ? '🛠️' : '✨'} {i.name}</b><small> · {i.kind} · day {i.day + 1} · {i.status === 'trial' ? 'being tried carefully' : i.status === 'disabled' ? 'switched off' : 'kept'}</small><div>{i.text}</div>{i.because ? <small>Invented because {i.because}. </small> : null}<small>Used {i.uses ?? 0} time{i.uses === 1 ? '' : 's'}{i.senseCalls ? `, looked at the world ${i.senseCalls} times` : ''}. </small>{i.verdict ? <small>{i.verdict[0].toUpperCase() + i.verdict.slice(1)}. </small> : null}{i.found ? <small>Found out: {Object.entries(i.found).filter(([, v]: any) => v > 0).map(([k, v]: any) => `${k} ${v}/5`).join(', ') || 'not much, but proudly'}</small> : null}</div>)}
    <h3>Goals it chose</h3>{!life?.goals?.length && <p class="empty">It hasn't chosen a long-term goal yet.</p>}
    {life?.goals?.map((g: any) => <div key={g.id} class={`goalc ${g.status}`}><b>{g.status === 'achieved' ? '✅' : g.status === 'dropped' ? '🍂' : '🎯'} {g.text}</b><small>chosen day {g.born + 1}{g.endedDay != null ? ` · ${g.status} day ${g.endedDay + 1}` : ''}</small>{g.why && <p class="note">{g.why}</p>}<Bar v={g.progress * 100} c={g.status === 'achieved' ? '#00a888' : '#338ced'} /></div>)}
    <h3>What it is following this week</h3>{!fol?.topic && <p class="empty">It has not picked a topic yet.</p>}
    {fol?.topic && <div class="goalc"><b>📰 {fol.topic}</b><small>since day {(fol.since ?? 0) + 1}. It reads about it once a day and writes a note at the end of the week.</small>
      {fol.items?.length ? <ul class="thoughts">{fol.items.slice(0, 4).map((i: any, k: number) => <li key={k}><small>day {i.day + 1}{i.source ? ` · ${i.source}` : ''}</small><p>{i.title}</p></li>)}</ul> : <p class="note">Nothing read yet.</p>}</div>}
    {fol?.notes?.map((n: any) => <div key={n.week} class="goalc"><b>🗒️ Week note: {n.topic}</b><small>day {n.day + 1}</small><p class="note">{n.text}</p></div>)}
    {fol?.returning?.length ? <p class="note">It keeps coming back to: {fol.returning.map((t: any) => `${t.topic} (${t.days} days)`).join(', ')}.</p> : null}
    <h3>People it knows</h3>{!life?.relationships?.length && <p class="empty">Nobody yet. Say hello from the Visit tab.</p>}
    {life?.relationships?.map((p: any) => <div key={p.id} class="row2"><span><b>{p.name}</b> · {p.stage}<small> met day {p.firstDay + 1}</small></span><Bar v={p.warmth * 2} c="#e24d8b" /></div>)}
    <h3>Beliefs, and changes of mind</h3>{beliefs?.filter((b) => b.status !== 'abandoned').slice(0, 14).map((b) => <div key={b.id} class="row2"><span>{b.statement}{b.history?.length ? <small> · changed its mind {b.history.length}×</small> : ''}</span><Bar v={b.confidence * 100} c="#9887ef" /></div>)}
    {!beliefs?.length && <p class="empty">No beliefs yet.</p>}
    <p class="note">Open “Day one vs now” for the word-by-word comparison.</p></div>);
}

export function WorldTab() {
  const w = useApi<any>('/api/world2', 15000); const lad = useApi<any>('/api/ladder', 30000);
  return (<div class="pane"><p class="lede">Strange and lovely things in this world: rare skies, hidden places and small mysteries.</p>
    {lad && <><h3>Wonders {lad.done} of {lad.total}{lad.act2 ? <small class="dim"> · Act two, {lad.act2.done} of {lad.act2.total}</small> : null}</h3><div class="ladder" role="img" aria-label={`${lad.done} of ${lad.total} wonders reached`}>{lad.rungs.map((x: any) => <i key={x.id} class={x.done ? 'on' : ''} title={x.done ? `${x.title} (day ${x.day + 1})` : '???'} />)}</div>
      {lad.recent.slice(0, 3).map((x: any) => <p key={x.id} class="note">🪜 <b>{x.title}</b> <small>day {x.day + 1}</small><br />{x.line}</p>)}
      {lad.next.length ? <p class="note">Next, maybe: {lad.next.map((x: any) => x.title).join(' · ')}</p> : null}</>}
    <h3>Mysteries</h3>{!w?.mysteries?.length && <p class="empty">Nothing mysterious has appeared yet.</p>}
    {w?.mysteries?.map((m: any) => <div key={m.id} class="mystery"><b>{m.status === 'solved' ? '🗝️ Solved: ' : '❓ '}{m.title}</b><p class="note">{m.intro}</p>
      <ol>{m.clues.map((c: any, i: number) => <li key={i}>{c ? <><b>{c.title}.</b> {c.text}</> : <i>an undiscovered clue…</i>}</li>)}</ol>{m.reveal && <p class="reveal">{m.reveal}</p>}</div>)}
    <h3>Things it has found ({w?.found?.length ?? 0}, more still hidden)</h3>
    {w?.found?.map((f: any) => <div key={f.id} class="row2"><span>🧭 {f.title}<small> · day {(f.day ?? 0) + 1}</small></span></div>)}
    <h3>Skies it has seen</h3><p>{w && Object.entries(w.skySeen).filter(([k]) => !k.endsWith('_y')).map(([k, n]) => `${k} ×${n}`).join(' · ') || 'No rare skies yet.'}</p>
    {w?.sky && <p class="note">Right now: {w.sky.label}.</p>}</div>);
}

const NLABEL: Record<string, string> = { cheer: 'Cheer it on', explore: 'Suggest exploring', rest: 'Suggest a break', create: 'Suggest making something', eat: 'Remind it to eat', look_up: 'Suggest looking something up' };
export function Cheer() {
  const p = useApi<any>('/api/poll', 5000); const [msg, setMsg] = useState(''); const [voted, setVoted] = useState<number | null>(Number(localStorage.getItem('votedPoll')) || null); const [rev, setRev] = useState(0);
  const send = async (kind: string) => { try { const r = await api('/api/nudge', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ kind, visitorId: visitorId() }) }); setMsg(r.msg); } catch (e: any) { try { setMsg(JSON.parse(e.body).msg); } catch { setMsg('Not right now.'); } } };
  const vote = async (option: string) => { try { const r = await api('/api/poll/vote', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ option, visitorId: visitorId() }) }); setMsg(r.msg); if (p?.poll) { localStorage.setItem('votedPoll', String(p.poll.id)); setVoted(p.poll.id); } setRev(rev + 1); } catch (e: any) { try { setMsg(JSON.parse(e.body).msg); } catch { setMsg('Could not vote.'); } } };
  const total = p?.poll ? p.poll.options.reduce((a: number, o: any) => a + o.votes, 0) : 0;
  return (<div class="pane"><p class="lede">Buttons only: nothing you press here is ever sent to it as text, and it is always free to ignore you.</p>
    <h3>Poll</h3>{p?.poll ? <div class="poll"><b>{p.poll.question}</b><div class="opts">{p.poll.options.map((o: any) => <button key={o.id} disabled={voted === p.poll.id} onClick={() => vote(o.id)}>{o.label}{voted === p.poll.id || total ? <small> {o.votes}</small> : ''}</button>)}</div><small>closes in about {Math.max(1, Math.round(p.poll.closesInSec / 60))} min</small></div> : <p class="empty">No poll right now. One opens every day or two.{p?.decided ? ` Last result: “${p.decided.question}” → ${p.decided.winner}.` : ''}</p>}
    <h3>Nudges</h3><div class="nudges">{p?.nudges?.map((n: any) => <button key={n.id} class="big" onClick={() => send(n.id)}>{({ cheer: '👏', explore: '🧭', rest: '🛌', create: '🎨', eat: '🍎', look_up: '📖' } as any)[n.id]} {NLABEL[n.id] ?? n.label}</button>)}</div>
    {msg && <p class="flash" role="status">{msg}</p>}<p class="note">{p?.kudos ?? 0} nudges so far.</p></div>);
}
