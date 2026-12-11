import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { api, connect, onState, state, connected, useStore, lastEvent, jumpReq, jumpTo, shareLink, type RState } from './net';
import { Feed, Highlights, Think, Inner, WorldTab, Cheer, Recap, ThoughtBubble, NowStrip, TodayStrip } from './watch';
import { AppLinks } from './pwa';
import { Talk } from './talk';
import { ResidentScene } from './scene';
import { Computer, Journal, Changes, Growth, DayOne, Settlement, KnowHow, Gallery, Visit, Wrong, Story, Looking } from './tabs';
import { Ambient } from '../audio/ambient';
import { BottomBar, SECTIONS, slotOf } from './nav';
import { OwnerBar } from './ownerbar';

const HAS_TALK = true;
const NEEDS: Array<[string, string]> = [['hunger', 'Hunger'], ['thirst', 'Thirst'], ['energy', 'Energy'], ['warmth', 'Warmth'], ['health', 'Health']];
const INNER: Array<[string, string]> = [['curiosity', 'Curiosity'], ['social', 'Company'], ['creativity', 'Creativity'], ['comfort', 'Comfort'], ['purpose', 'Purpose']];
const TABS: Array<[string, string]> = Object.entries(SECTIONS);

function Bar({ label, v, inner }: { label: string; v: number; inner?: boolean }) {
  const cls = v < 20 ? 'crit' : v < 40 ? 'low' : '';
  return <div class={`need ${cls} ${inner ? 'inner' : ''}`}><span>{label}</span><div class="track"><div style={{ width: `${v}%` }} /></div><em>{v}</em></div>;
}

const STEPS: Array<{ h: string; body: (n: string) => ComponentChildren }> = [
  { h: 'You are watching a small world live', body: (n) => <><b>{n}</b> lives in this little world with a few neighbors who come and go, and decides for itself what to do, what to build and where to wander. Nobody tells it what to do.</> },
  { h: 'Tap the speech bubble', body: () => <>The bubble at the bottom is what it is thinking right now, with what it plans to do next. Tap it to watch it think.</> },
  { h: 'Catch up and join in', body: () => <>Open <b>Story feed</b> for what it has been up to, or <b>Cheer &amp; vote</b> to nudge it with buttons. It is always free to ignore you.</> },
];
function Tour({ name, onDone }: { name: string; onDone: () => void }) {
  const [i, setI] = useState(0); const st = STEPS[i]; const last = i === STEPS.length - 1;
  return (<div class="intro compact" role="dialog" aria-label="Quick tour"><div class="introtop"><small class="step">{i + 1} / {STEPS.length}</small><div class="tourbtns">{!last && <button class="linkish" onClick={onDone}>Skip</button>}<button class="primary" onClick={() => (last ? onDone() : setI(i + 1))}>{last ? 'Got it' : 'Next'}</button></div></div><h3>{st.h}</h3><p>{st.body(name)}</p></div>);
}

export function App() {
  const s = useStore(state); const on = useStore(connected);
  const host = useRef<HTMLDivElement>(null); const label = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<ResidentScene | null>(null);
  const ambient = useRef<Ambient | null>(null); const [sound, setSound] = useState(false);
  const [tab, setTab] = useState<string | null>(TABS.some(([k]) => k === location.hash.slice(1)) ? location.hash.slice(1) : null);
  const [hud, setHud] = useState(() => typeof window === 'undefined' || window.innerWidth > 700); const lastRev = useRef(''); const [mode, setMode] = useState<'auto' | 'follow' | 'free'>('auto'); const [toast, setToast] = useState(''); const [replayCard, setReplayCard] = useState<{ id?: number; title: string; text: string } | null>(null);
  const ev = useStore(lastEvent); const jr = useStore(jumpReq); const [pollOpen, setPollOpen] = useState(false); const [intro, setIntro] = useState(() => typeof localStorage !== 'undefined' && !localStorage.getItem('introSeen'));

  useEffect(() => {
    connect();
    const sc = new ResidentScene(host.current!, label.current!); sceneRef.current = sc; (window as any).__scene = sc; sc.onMode = setMode;
    const pollWorld = () => { api('/api/world2').then((w) => sc.setFound(w.found)).catch(() => {}); api('/api/wider').then((w) => sc.setExtras(w.scene)).catch(() => {}); }; pollWorld(); const wid = setInterval(pollWorld, 20000);
    const pollCreatures = () => { if (document.hidden) return; api('/api/creatures').then((c) => sc.setCreatures(c.scene)).catch(() => {}); api('/api/neighbors').then((n) => sc.setNeighbors(n.here)).catch(() => {}); }; pollCreatures(); const cid = setInterval(pollCreatures, 4000);
    const pollPoll = () => api('/api/poll').then((p) => setPollOpen(!!p.poll)).catch(() => {}); pollPoll(); const pid = setInterval(pollPoll, 20000);
    const refresh = async () => { try { sc.setWorld(await api('/api/world')); api('/api/wider').then((w) => sc.setExtras(w.scene)).catch(() => {}); } catch { /* retry on next state */ } };
    const off = onState((st: RState) => { sc.update(st); if (st.rev !== lastRev.current) { lastRev.current = st.rev; refresh(); } });
    api<RState>('/api/resident').then((st) => { state.value = st; sc.update(st); lastRev.current = st.rev; refresh(); }).catch(() => {});
    return () => { off(); clearInterval(wid); clearInterval(cid); clearInterval(pid); sc.dispose(); };
  }, []);
  useEffect(() => { if (s && ambient.current && sound) ambient.current.update({ daylight: s.time.daylight, weather: s.weather === 'cloudy' ? 'clear' : s.weather }); }, [s?.time.daylight, s?.weather, sound]);
  useEffect(() => {
    if (!ev) return; const d = ev.data ?? {};
    if (ev.event === 'moment' && (d.intensity ?? 0) >= 6) { sceneRef.current?.closeUp(8); if (sound) ambient.current?.chime((d.intensity ?? 0) >= 8 ? 'bell' : 'sparkle'); }
    if (ev.event === 'announce' && sound) ambient.current?.chime('bell');
    if (ev.event === 'milestone') { sceneRef.current?.celebrate(); sceneRef.current?.closeUp(8); if (sound) ambient.current?.chime('bell'); }
    const msg = ev.event === 'announce' ? d.text : ev.event === 'found' ? `Found: ${d.title}` : ev.event === 'moment' && (d.intensity ?? 0) >= 7 ? `${d.title}` : ev.event === 'poll' ? `New poll: ${d.question}` : ev.event === 'milestone' ? `Wonder ${d.n} of ${d.total}: ${d.title}` : '';
    if (msg) { setToast(msg); const id = setTimeout(() => setToast(''), 6000); return () => clearTimeout(id); }
  }, [ev?.at]);
  const chatTimer = useRef<any>(0);
  useEffect(() => { if (ev?.event !== 'chat') return; sceneRef.current?.setChatting(true); clearTimeout(chatTimer.current); chatTimer.current = setTimeout(() => sceneRef.current?.setChatting(false), 60000); }, [ev?.at]);
  const [dots, setDots] = useState<Record<string, boolean>>({});
  useEffect(() => { if (!ev) return; const g = ev.event === 'moment' || ev.event === 'found' || ev.event === 'announce' || ev.event === 'poll' || ev.event === 'adventure' || ev.event === 'venture' || ev.event === 'invention' ? 'watch' : ev.event === 'journal' ? 'mind' : ''; if (g) setDots((d) => ({ ...d, [g]: true })); }, [ev?.at]);
  useEffect(() => { const g = slotOf(tab); if (g) setDots((d) => (d[g] ? { ...d, [g]: false } : d)); }, [tab]);
  const ver = useRef<number | null>(null);
  useEffect(() => { if (!s) return; if (ver.current !== null && s.selfVersion !== ver.current) setDots((d) => ({ ...d, mind: true })); ver.current = s.selfVersion; }, [s?.selfVersion]);
  useEffect(() => { if (tab && intro) { try { localStorage.setItem('introSeen', '1'); } catch { /* private mode */ } setIntro(false); } }, [tab]);
  useEffect(() => { const id = Number(new URLSearchParams(location.search).get('moment')); if (id > 0) { setTimeout(() => jumpTo(id), 1500); history.replaceState(null, '', location.pathname + location.hash); } }, []);
  useEffect(() => { if (!jr) return; sceneRef.current?.replay({ x: jr.x, y: jr.y, trail: jr.trail }); setReplayCard({ id: jr.id, title: jr.title, text: jr.text }); if (window.innerWidth <= 900) setTab(null); }, [jr?.at]);
  useEffect(() => { if (tab) history.replaceState(null, '', '#' + tab); else history.replaceState(null, '', location.pathname); }, [tab]);

  const Panel = { feed: Feed, highlights: Highlights, think: Think, inner: Inner, cheer: Cheer, world: WorldTab, journal: Journal, changes: Changes, growth: Growth, dayone: DayOne, story: Story, wrong: Wrong, looking: Looking, settlement: Settlement, knowhow: KnowHow, gallery: Gallery, computer: Computer, visit: Visit, talk: Talk }[tab ?? ''];
  return (<div class="rapp">
    <div class="stage" ref={host}><div class="namelabel" ref={label} />
      <header class="top">
        <div class="id"><h1>{s?.name ?? 'Unnamed'}</h1><span class="sub">building a small world, with neighbors who come and go</span></div>
        <div class="clock"><b>{s?.time.label ?? '…'}</b><span>{s?.time.season} · {s?.weather}</span></div>
        <NowStrip />
        <TodayStrip onTab={(t) => setTab(t as any)} />
      </header>
      {s?.resting && <div class="banner rest" role="status">Resting: {s.restReason}. It will only do what keeps it well until this passes.</div>}
      {!on && <div class="banner off" role="status">Reconnecting…</div>}
      {s && hud && (<aside class="hud" aria-label="Status">
        <div class="mood">{s.mood}<small>{s.status}{s.plan ? ` · ${s.plan.label}` : ''}</small></div>
        {s.plan && <div class="progress"><div style={{ width: `${s.plan.progress * 100}%` }} /></div>}
        {NEEDS.map(([k, l]) => <Bar key={k} label={l} v={s.needs[k]} />)}
        <div class="sep" />
        {INNER.map(([k, l]) => <Bar key={k} label={l} v={s.needs[k]} inner />)}
        <div class="inv"><b>Carrying</b>{Object.entries(s.inventory).filter(([, n]) => n > 0).map(([k, n]) => <span key={k}>{n} {k.replace(/_/g, ' ')}</span>)}{!Object.values(s.inventory).some((n) => n > 0) && <span class="none">nothing</span>}</div>
        {s.intention && <div class="goal"><b>Today</b> {s.intention}</div>}
        {s.project && <div class="goal proj"><b>Its project (since day {s.project.since})</b> {s.project.text}{s.project.why ? <small> — {s.project.why}</small> : null}<div class="progress"><div style={{ width: `${Math.round(s.project.progress * 100)}%` }} /></div></div>}
        {!s.project && s.goal && <div class="goal"><b>Goal</b> {s.goal}</div>}
      </aside>)}
      {s?.sky && <div class={`skyfx ${s.sky.kind}`} aria-hidden="true"><i /><i /><i /></div>}
      <ThoughtBubble onOpen={() => setTab('think')} />
      <OwnerBar onCount={(n) => setDots((d) => (!!d.more === (n > 0) ? d : { ...d, more: n > 0 }))} />
      {toast && <div class="toast" role="status">{toast}</div>}
      {replayCard && <div class="rcard"><b>{replayCard.title}</b><p>{replayCard.text}</p><button onClick={() => { sceneRef.current?.stopReplay(); setReplayCard(null); sceneRef.current?.setMode('auto'); }}>Done</button>{replayCard.id != null && <button class="linkish share" onClick={async () => { const m = await shareLink(`/moment/${replayCard.id}`, replayCard.title); if (m) setToast(m); }}>↗ Share this moment</button>}</div>}
      <Recap />
      {intro && !tab && <Tour name={s?.name ?? 'The Resident'} onDone={() => { try { localStorage.setItem('introSeen', '1'); } catch { /* private mode */ } setIntro(false); }} />}
      <div class="tools"><button onClick={() => setHud(!hud)} aria-pressed={hud}>HUD</button><button onClick={() => sceneRef.current?.setMode(mode === 'auto' ? 'follow' : mode === 'follow' ? 'free' : 'auto')} aria-label={`Camera: ${mode}`}>🎥 {mode === 'auto' ? 'Auto' : mode === 'follow' ? 'Follow' : 'Free'}</button>{pollOpen && <button class="primary" onClick={() => setTab('cheer')}>🗳 Vote</button>}<button aria-pressed={sound} onClick={() => { ambient.current ??= new Ambient(); const on = !sound; ambient.current.setMuted(!on); setSound(on); }}>{sound ? 'Sound on' : 'Sound'}</button></div>
      <footer class="mode">{s?.live ? `live · ${s.provider}` : 'mock mind (no cost)'} · {s?.counts.structures ?? 0} pieces built · {s?.counts.recipes ?? 0} recipes · it is an AI · <a href="/blog" target="_blank" rel="noopener">its blog</a><AppLinks /></footer>
    </div>
    <BottomBar tab={tab} setTab={setTab} dots={dots} available={(k) => k !== 'talk' || HAS_TALK} extra={<div class="mg"><h4>Elsewhere</h4><div class="mgrid"><a class="b" href="/blog" target="_blank" rel="noopener">Its blog</a><a class="b" href="/panel" target="_blank" rel="noopener">Owner panel</a></div></div>} />
    {Panel && <section class="sheet" aria-label={tab!}><button class="close" onClick={() => setTab(null)} aria-label="Close">×</button><Panel /></section>}
  </div>);
}
