import { useEffect, useRef, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import { api, connect, onState, state, connected, useStore, lastEvent, jumpReq, jumpTo, shareLink, type RState } from './net';
import { Feed, Highlights, Think, Inner, WorldTab, Cheer, Recap, ThoughtBubble, NowStrip, TodayStrip } from './watch';
import { AppLinks } from './pwa';
import { Talk } from './talk';
import { ResidentScene } from './scene';
import { Settings } from './settings';
import { applyPrefs, prefs, quietNow, buzz } from './prefs';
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

const STEPS: Array<{ line: (n: string) => ComponentChildren }> = [
  { line: (n) => <><b>{n}</b> lives here and decides for itself what to do.</> },
  { line: () => <>Tap the speech bubble to see what it is thinking and what it plans next.</> },
  { line: () => <>Everything else is under <b>More</b>: the story feed, cheering and voting.</> },
];
/** a single slim row: one sentence, Next and Skip. Gone for good after Skip or the third Next. */
function Tour({ name, onDone }: { name: string; onDone: () => void }) {
  const [i, setI] = useState(0); const st = STEPS[i]; const last = i === STEPS.length - 1;
  return (<div class="intro compact slim" role="dialog" aria-label="Quick tour"><p>{st.line(name)}</p><div class="tourbtns"><button class="linkish" onClick={onDone}>Skip</button><button class="primary" onClick={() => (last ? onDone() : setI(i + 1))}>{last ? 'Got it' : 'Next'}</button></div></div>);
}

const TIcon = ({ d }: { d: string }) => <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={d} /></svg>;
/** a small handle at the top of a sheet: drag it down (or tap) to close */
function Grab({ onClose }: { onClose: () => void }) {
  const y0 = useRef<number | null>(null); const [dy, setDy] = useState(0);
  return <div class="grab" style={{ touchAction: 'none' }} onPointerDown={(e) => { y0.current = e.clientY; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); }}
    onPointerMove={(e) => { if (y0.current != null) setDy(Math.max(0, e.clientY - y0.current)); }}
    onPointerUp={() => { const d = dy; y0.current = null; setDy(0); if (d > 60 || d === 0) onClose(); }} onPointerCancel={() => { y0.current = null; setDy(0); }} role="button" aria-label="Close panel"><i /></div>;
}

const CREATURE_WORDS: Record<string, string> = { sleep: 'asleep', wander: 'wandering about', graze: 'grazing', flee: 'running from something', follow: 'following something', flock: 'with its flock', perch: 'perched', forage: 'foraging', idle: 'resting' };
function InfoCard({ card, s, sc, onClose }: { card: { kind: string; id?: string | number }; s: RState | null; sc: ResidentScene | null; onClose: () => void }) {
  let title = '', lines: string[] = [];
  if (card.kind === 'kami' && s) { title = s.name ?? 'Kami'; lines = [`${s.mood}${s.plan ? ` · ${s.plan.label}` : s.status ? ` · ${s.status}` : ''}`, s.thought ? `“${s.thought}”` : '', s.intention ? `Today: ${s.intention}` : ''].filter(Boolean); }
  else if (card.kind === 'neighbor') { const n = sc?.nLast.find((x) => x.id === card.id); if (!n) return null; title = n.name; lines = [n.mode ? `Right now: ${n.mode}` : '', n.say ? `“${n.say}”` : ''].filter(Boolean); }
  else if (card.kind === 'creature') { const c = sc?.cLast.find((x) => x.id === card.id); if (!c) return null; title = (c.n ? `${c.n}, a ` : 'A ') + c.k.replace(/_/g, ' '); lines = [CREATURE_WORDS[c.s] ? `It is ${CREATURE_WORDS[c.s]}.` : `It is ${c.s}.`, 'It cannot talk, but it notices you.']; }
  else return null;
  return <div class="ccard" role="dialog" aria-label={title}><button class="x" onClick={onClose} aria-label="Close">×</button><b>{title}</b>{lines.map((l, i) => <p key={i}>{l}</p>)}</div>;
}

export function App() {
  const s = useStore(state); const on = useStore(connected);
  const host = useRef<HTMLDivElement>(null); const label = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<ResidentScene | null>(null);
  const ambient = useRef<Ambient | null>(null); const [sound, setSound] = useState(false);
  const [tab, setTabRaw] = useState<string | null>(TABS.some(([k]) => k === location.hash.slice(1)) ? location.hash.slice(1) : null);
  // one sheet at a time; opening one adds a history entry, so the phone's Back gesture closes it (not the whole app)
  const pushed = useRef(false);
  const setTab = (t: string | null) => {
    if (t && !tab && !pushed.current) { try { history.pushState({ sheet: 1 }, '', '#' + t); pushed.current = true; } catch { /* ignore */ } }
    if (!t && pushed.current) { pushed.current = false; try { history.back(); } catch { /* ignore */ } }
    setTabRaw(t);
  };
  useEffect(() => { const pop = () => { pushed.current = false; setTabRaw(null); }; addEventListener('popstate', pop); return () => removeEventListener('popstate', pop); }, []);
  const [hud, setHud] = useState(() => typeof window === 'undefined' || window.innerWidth > 700); const lastRev = useRef(''); const [mode, setMode] = useState<'auto' | 'follow' | 'free'>('auto'); const [toast, setToast] = useState(''); const [replayCard, setReplayCard] = useState<{ id?: number; title: string; text: string } | null>(null);
  const ev = useStore(lastEvent); const jr = useStore(jumpReq); const [pollOpen, setPollOpen] = useState(false); const [intro, setIntro] = useState(() => typeof localStorage !== 'undefined' && !localStorage.getItem('introSeen'));

  useEffect(() => {
    applyPrefs();
    connect();
    const sc = new ResidentScene(host.current!, label.current!); sceneRef.current = sc; (window as any).__scene = sc; sc.onMode = setMode;
    const pollWorld = () => { api('/api/world2').then((w) => sc.setFound(w.found)).catch(() => {}); api('/api/wider').then((w) => sc.setExtras(w.scene)).catch(() => {}); }; pollWorld(); const wid = setInterval(pollWorld, 20000);
    const pollCreatures = () => { if (document.hidden) return; api('/api/creatures').then((c) => sc.setCreatures(c.scene)).catch(() => {}); api('/api/neighbors').then((n) => sc.setNeighbors(n.here)).catch(() => {}); api('/api/islands').then((d) => sc.setIslands(d)).catch(() => {}); }; pollCreatures(); const cid = setInterval(pollCreatures, 4000);
    const pollPoll = () => api('/api/poll').then((p) => setPollOpen(!!p.poll)).catch(() => {}); pollPoll(); const pid = setInterval(pollPoll, 20000);
    const refresh = async () => { try { sc.setWorld(await api('/api/world')); api('/api/wider').then((w) => sc.setExtras(w.scene)).catch(() => {}); } catch { /* retry on next state */ } };
    const off = onState((st: RState) => { sc.update(st); if (st.rev !== lastRev.current) { lastRev.current = st.rev; refresh(); } });
    api<RState>('/api/resident').then((st) => { state.value = st; sc.update(st); lastRev.current = st.rev; refresh(); }).catch(() => {});
    return () => { off(); clearInterval(wid); clearInterval(cid); clearInterval(pid); sc.dispose(); };
  }, []);
  useEffect(() => { if (s && ambient.current && sound) ambient.current.update({ daylight: s.time.daylight, weather: s.weather === 'cloudy' ? 'clear' : s.weather }); }, [s?.time.daylight, s?.weather, sound]);
  useEffect(() => {
    if (!ev) return; const d = ev.data ?? {};
    if (ev.event === 'moment' && (d.intensity ?? 0) >= 6) { sceneRef.current?.closeUp(8); if (sound && !quietNow()) ambient.current?.chime((d.intensity ?? 0) >= 8 ? 'bell' : 'sparkle'); }
    if (ev.event === 'announce' && sound) ambient.current?.chime('bell');
    if (ev.event === 'milestone') { sceneRef.current?.celebrate(); sceneRef.current?.closeUp(8); if (sound && !quietNow()) ambient.current?.chime('bell'); }
    const msg = ev.event === 'announce' ? d.text : ev.event === 'found' ? `Found: ${d.title}` : ev.event === 'moment' && (d.intensity ?? 0) >= 7 ? `${d.title}` : ev.event === 'poll' ? `New poll: ${d.question}` : ev.event === 'milestone' ? `Wonder ${d.n} of ${d.total}: ${d.title}` : '';
    const pp = prefs.value.pop, kind = ev.event;
    const allowed = kind === 'found' ? pp.finds : kind === 'moment' ? pp.moments : kind === 'poll' ? pp.polls : pp.news;
    if (kind === 'milestone') buzz([60, 40, 90]);
    if (msg && allowed && !quietNow()) { setToast(msg); const id = setTimeout(() => setToast(''), 6000); return () => clearTimeout(id); }
  }, [ev?.at]);
  const [card, setCard] = useState<null | { kind: string; id?: string | number }>(null);
  const [lost, setLost] = useState(false);
  useEffect(() => {
    const el = host.current; if (!el) return; let d: { x: number; y: number; t: number } | null = null;
    const down = (e: PointerEvent) => { d = { x: e.clientX, y: e.clientY, t: Date.now() }; };
    const up = (e: PointerEvent) => { if (!d) return; const moved = Math.hypot(e.clientX - d.x, e.clientY - d.y), quick = Date.now() - d.t < 450; d = null; if (moved > 8 || !quick) return; if ((e.target as HTMLElement).closest('button, a, .hud, .banner, .ownerbar, .toast, .rcard, .ccard')) return; const pk = sceneRef.current?.pick(e.clientX, e.clientY); setCard(pk ? { kind: pk.kind, id: (pk as any).id } : null); };
    el.addEventListener('pointerdown', down); el.addEventListener('pointerup', up);
    const lostT = setInterval(() => setLost(!!sceneRef.current && !sceneRef.current.kamiOnScreen()), 1500);
    return () => { el.removeEventListener('pointerdown', down); el.removeEventListener('pointerup', up); clearInterval(lostT); };
  }, []);
  const chatTimer = useRef<any>(0);
  useEffect(() => { if (ev?.event !== 'chat') return; sceneRef.current?.setChatting(true); clearTimeout(chatTimer.current); chatTimer.current = setTimeout(() => sceneRef.current?.setChatting(false), 60000); }, [ev?.at]);
  const tabRef = useRef<string | null>(null);
  const [dots, setDots] = useState<Record<string, boolean | number>>({});
  // a blue dot sits on the exact section that has something new (and the slot that holds it); opening that section clears it
  const SECT: Record<string, string[]> = { moment: ['feed', 'highlights'], adventure: ['feed'], venture: ['feed'], invention: ['feed'], found: ['feed'], announce: ['feed'], episode: ['feed'], milestone: ['world', 'feed'], poll: ['cheer'], journal: ['journal'], browse: ['computer'], work_done: ['computer'] };
  useEffect(() => { if (!ev) return; const g = (SECT[ev.event] ?? []).filter((k) => k !== tabRef.current); if (g.length) setDots((d) => { const n = { ...d }; for (const k of g) n[k] = true; return n; }); }, [ev?.at]);
  useEffect(() => { tabRef.current = tab; if (tab) setDots((d) => (d[tab] && typeof d[tab] !== 'number' ? { ...d, [tab]: false } : d)); }, [tab]);
  const ver = useRef<number | null>(null);
  useEffect(() => { if (!s) return; if (ver.current !== null && s.selfVersion !== ver.current) setDots((d) => (tabRef.current === 'inner' ? d : { ...d, inner: true })); ver.current = s.selfVersion; }, [s?.selfVersion]);
  useEffect(() => { if (tab && intro) { try { localStorage.setItem('introSeen', '1'); } catch { /* private mode */ } setIntro(false); } }, [tab]);
  useEffect(() => { const id = Number(new URLSearchParams(location.search).get('moment')); if (id > 0) { setTimeout(() => jumpTo(id), 1500); history.replaceState(null, '', location.pathname + location.hash); } }, []);
  useEffect(() => { if (!jr) return; sceneRef.current?.replay({ x: jr.x, y: jr.y, trail: jr.trail }); setReplayCard({ id: jr.id, title: jr.title, text: jr.text }); if (window.innerWidth <= 900) setTab(null); }, [jr?.at]);
  useEffect(() => { if (tab) history.replaceState(history.state, '', '#' + tab); else if (!pushed.current) history.replaceState(null, '', location.pathname); }, [tab]);

  const Panel = { feed: Feed, highlights: Highlights, think: Think, inner: Inner, cheer: Cheer, world: WorldTab, journal: Journal, changes: Changes, growth: Growth, dayone: DayOne, story: Story, wrong: Wrong, looking: Looking, settlement: Settlement, knowhow: KnowHow, gallery: Gallery, computer: Computer, visit: Visit, settings: Settings, talk: Talk }[tab ?? ''];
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
      <OwnerBar hidden={!!tab} onCount={(n) => setDots((d) => (d.more === (n || false) ? d : { ...d, more: n || false }))} />
      {toast && <div class="toast" role="status">{toast}</div>}
      {replayCard && <div class="rcard"><b>{replayCard.title}</b><p>{replayCard.text}</p><button onClick={() => { sceneRef.current?.stopReplay(); setReplayCard(null); sceneRef.current?.setMode('auto'); }}>Done</button>{replayCard.id != null && <button class="linkish share" onClick={async () => { const m = await shareLink(`/moment/${replayCard.id}`, replayCard.title); if (m) setToast(m); }}>↗ Share this moment</button>}</div>}
      <Recap />
      {intro && !tab && <Tour name={s?.name ?? 'The Resident'} onDone={() => { try { localStorage.setItem('introSeen', '1'); } catch { /* private mode */ } setIntro(false); }} />}
      {card && <InfoCard card={card} s={s} sc={sceneRef.current} onClose={() => setCard(null)} />}
      <div class="tools" role="toolbar" aria-label="View controls">
        <button class={lost ? 'find lost' : 'find'} onClick={() => { sceneRef.current?.findKami(); setCard(null); }} aria-label="Find Kami" title="Find Kami"><TIcon d="M12 3v4m0 10v4M3 12h4m10 0h4M12 8.5a3.5 3.5 0 100 7 3.5 3.5 0 000-7z" /><span>{lost ? 'Find Kami' : ''}</span></button>
        {pollOpen && <button class="primary" onClick={() => setTab('cheer')} aria-label="Vote"><TIcon d="M5 13l4 4L19 7M4 20h16" /></button>}
        <button onClick={() => setHud(!hud)} aria-pressed={hud} aria-label="Show or hide status bars"><TIcon d="M5 20V11m7 9V4m7 16v-6" /></button>
        <button aria-pressed={sound} aria-label={sound ? 'Sound on' : 'Sound off'} onClick={() => { ambient.current ??= new Ambient(); const on = !sound; ambient.current.setMuted(!on); setSound(on); }}><TIcon d={sound ? 'M4 9v6h4l5 4V5L8 9H4zm12 0a4 4 0 010 6m2-9a8 8 0 010 12' : 'M4 9v6h4l5 4V5L8 9H4zm13 1l5 5m0-5l-5 5'} /></button>
      </div>
      <footer class="mode">{s?.live ? `live · ${s.provider}` : 'mock mind (no cost)'} · {s?.counts.structures ?? 0} pieces built · {s?.counts.recipes ?? 0} recipes · it is an AI · <a href="/blog" target="_blank" rel="noopener">its blog</a><AppLinks /></footer>
    </div>
    <BottomBar tab={tab} setTab={setTab} dots={dots} available={(k) => k !== 'talk' || HAS_TALK} extra={<div class="mg"><h4>Elsewhere</h4><div class="mgrid"><a class="b" href="/blog" target="_blank" rel="noopener">Its blog</a><a class="b" href="/panel" target="_blank" rel="noopener">Owner panel</a></div></div>} />
    {Panel && <><div class="sheetscrim" onClick={() => setTab(null)} /><section class="sheet" aria-label={tab!}><Grab onClose={() => setTab(null)} /><button class="close" onClick={() => setTab(null)} aria-label="Close">×</button><Panel /></section></>}
  </div>);
}
