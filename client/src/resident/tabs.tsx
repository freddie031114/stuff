import { useEffect, useRef, useState } from 'preact/hooks';
import { api, visitorId, useStore, state, lastEvent } from './net';
import { LineChart, Diff, SERIES } from './charts';
import { WorkshopCard } from './watch';

const useApi = <T,>(path: string, deps: unknown[] = [], every = 0): T | null => {
  const [v, set] = useState<T | null>(null);
  useEffect(() => { let alive = true; const go = () => api<T>(path).then((d) => alive && set(d)).catch(() => {}); go(); const t = every ? setInterval(go, every) : 0; return () => { alive = false; if (t) clearInterval(t); }; }, [path, ...deps]);
  return v;
};
const dayOf = (d: number) => `Day ${d + 1}`;

export function Journal() {
  const [kind, setKind] = useState(''); const [q, setQ] = useState('');
  const rev = useStore(state)?.selfVersion ?? 0; const tick = Math.floor((useStore(state)?.tick ?? 0) / 24);
  const rows = useApi<any[]>(`/api/journal?limit=120${kind ? '&kind=' + kind : ''}${q ? '&q=' + encodeURIComponent(q) : ''}`, [rev, tick, kind, q]);
  const kinds: Array<[string, string]> = [['', 'All'], ['first_waking', 'First waking'], ['reflection', 'Nights'], ['dream', 'Dreams'], ['weekly', 'Weeks'], ['revision', 'Self'], ['entry', 'Entries']];
  return (<div class="pane"><div class="chips">{kinds.map(([k, l]) => <button key={k} class={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{l}</button>)}</div>
    <input class="search" placeholder="Search the journal…" value={q} onInput={(e) => setQ((e.target as HTMLInputElement).value)} aria-label="Search the journal" />
    {!rows?.length && <p class="empty">Nothing written yet. The journal fills up as days pass.</p>}
    {rows?.map((j) => (<article key={j.id} class={`entry k-${j.kind}`}><header><span class="kind">{j.kind.replace('_', ' ')}</span><span>{dayOf(j.day)}</span></header><h4>{j.title}</h4><p>{j.text}</p></article>))}</div>);
}

function Evidence({ ids }: { ids: number[] }) {
  const [open, setOpen] = useState(false); const [eps, setEps] = useState<any[]>([]);
  useEffect(() => { if (open && !eps.length) Promise.all(ids.slice(0, 5).map((i) => api(`/api/episode/${i}`).catch(() => ({ id: i, text: '(forgotten; only the summary remains)' })))).then(setEps); }, [open]);
  if (!ids.length) return null;
  return (<div class="evidence"><button onClick={() => setOpen(!open)}>{open ? 'Hide' : 'Show'} what caused this ({ids.length})</button>{open && <ul>{eps.map((e) => <li key={e.id}><small>Day {e.day + 1}, {e.kind}</small> {e.text}</li>)}</ul>}</div>);
}
export function Changes() {
  const [kind, setKind] = useState('');
  const tick = Math.floor((useStore(state)?.tick ?? 0) / 24);
  const rows = useApi<any[]>(`/api/changes?limit=250${kind ? '&kind=' + kind : ''}`, [tick, kind]);
  const kinds: Array<[string, string]> = [['', 'Everything'], ['identity', 'Identity'], ['taste', 'Tastes'], ['belief', 'Beliefs'], ['skill', 'Skills'], ['temperament', 'Temperament']];
  const byDay = new Map<number, any[]>();
  for (const c of rows ?? []) (byDay.get(c.day) ?? byDay.set(c.day, []).get(c.day)!).push(c);
  return (<div class="pane"><p class="lede">Every lasting change, with what caused it. Nothing here happened without a reason you can open.</p>
    <div class="chips">{kinds.map(([k, l]) => <button key={k} class={kind === k ? 'on' : ''} onClick={() => setKind(k)}>{l}</button>)}</div>
    {!rows?.length && <p class="empty">No changes yet. Early days are mostly about staying alive.</p>}
    {[...byDay.entries()].map(([day, list]) => (<section key={day} class="day"><h3>{dayOf(day)}</h3>{list.map((c) => (<div key={c.id} class={`change k-${c.kind}`}><div class="ct"><span class="kind">{c.kind}</span><strong>{c.title}</strong></div>
      {c.before && c.after && c.before.length > 3 && c.kind !== 'skill' ? <Diff a={c.before} b={c.after} /> : c.after ? <p class="after">{c.before ? `${c.before} → ` : ''}{c.after}</p> : null}
      <p class="because">Because: {c.because}</p><Evidence ids={c.episodes} /></div>))}</section>))}</div>);
}

export function Growth() {
  const rows = useApi<any[]>('/api/growth', [], 20000) ?? [];
  const tastes = useApi<any[]>('/api/tastes', [], 20000) ?? [];
  const skills = useApi<any[]>('/api/skills', [], 20000) ?? [];
  const S = (name: string, key: (r: any) => number, color?: string) => ({ name, color, points: rows.map((r) => ({ x: r.day + 1, y: key(r) ?? 0 })) });
  const topSkills = [...skills].sort((a, b) => b.level - a.level).slice(0, 4).map((s) => s.name);
  return (<div class="pane growth"><p class="lede">How this Resident is changing, day by day. Each line is measured from what it actually did.</p>
    <LineChart title="Skill levels (top four)" series={topSkills.map((n, i) => ({ name: n, color: SERIES[i], points: rows.map((r) => ({ x: r.day + 1, y: r.skills?.[n] ?? 0 })) }))} />
    <LineChart title="Things it knows and has formed" series={[S('beliefs held', (r) => r.beliefs, SERIES[0]), S('tastes', (r) => r.tastesPresent, SERIES[1]), S('recipes known', (r) => r.recipes, SERIES[2])]} />
    <LineChart title="Words in its journal (distinct)" series={[S('vocabulary', (r) => r.vocabulary, SERIES[0])]} note="Distinct words used across all journal writing so far." />
    <LineChart title="Average sentence length" unit=" words" series={[S('sentence length', (r) => r.avgSentence, SERIES[1])]} />
    <LineChart title="Settlement built" series={[S('pieces standing', (r) => r.pieces, SERIES[0]), S('creations', (r) => r.creations, SERIES[3])]} />
    <LineChart title="Average mood of the day (−1 to +1)" series={[S('mood', (r) => r.valence, SERIES[2])]} />
    <h3>Tastes right now</h3>
    {!tastes.filter((t) => t.count >= 4 && Math.abs(t.affect) >= 0.22).length && <p class="empty">No settled likes or dislikes yet. They only appear after repeated experiences.</p>}
    <ul class="tastes">{tastes.filter((t) => t.count >= 4 && Math.abs(t.affect) >= 0.22).slice(0, 14).map((t) => (<li key={t.key}><span>{t.label}</span><div class="bar"><b style={{ width: `${Math.abs(t.affect) * 100}%`, background: t.affect > 0 ? SERIES[2] : SERIES[1], marginLeft: t.affect > 0 ? '50%' : `${50 - Math.abs(t.affect) * 50}%` }} /></div><em>{t.affect > 0 ? 'likes' : 'dislikes'} · {t.count}×{t.trend > 0.15 ? ' ↑' : t.trend < -0.15 ? ' ↓' : ''}</em></li>))}</ul></div>);
}

export function DayOne() {
  const d = useApi<any>('/api/dayone', [], 30000);
  const [a, setA] = useState(0); const [b, setB] = useState(0);
  const all = useApi<any>('/api/self', [], 30000);
  useEffect(() => { if (all?.versions?.length) { setA(0); setB(all.versions.length - 1); } }, [all?.versions?.length]);
  if (!all?.versions?.length) return <div class="pane"><p class="empty">The first self-model is written at the First Waking, after about two and a half days. Until then this Resident is still Unnamed.</p></div>;
  const vs = all.versions; const va = vs[a]; const vb = vs[b];
  const docs = async () => null; void docs;
  return (<div class="pane"><p class="lede">Day one against now.</p>
    <div class="cmp"><label>From <select value={a} onChange={(e) => setA(Number((e.target as HTMLSelectElement).value))}>{vs.map((v: any, i: number) => <option key={i} value={i}>v{v.version} · {dayOf(v.day)}</option>)}</select></label>
      <label>To <select value={b} onChange={(e) => setB(Number((e.target as HTMLSelectElement).value))}>{vs.map((v: any, i: number) => <option key={i} value={i}>v{v.version} · {dayOf(v.day)}</option>)}</select></label></div>
    <SelfDiff a={va.version} b={vb.version} sections={all.sections} />
    {d?.firstGrowth && d?.latestGrowth && (<><h3>By the numbers</h3><table class="stats"><thead><tr><th></th><th>Day {d.firstGrowth.day + 1}</th><th>Day {d.latestGrowth.day + 1}</th></tr></thead><tbody>
      {([['Skill total', 'skillTotal'], ['Beliefs held', 'beliefs'], ['Settled tastes', 'tastesPresent'], ['Recipes known', 'recipes'], ['Pieces built', 'pieces'], ['Journal words', 'journalWords'], ['Distinct words', 'vocabulary'], ['Avg sentence', 'avgSentence']] as const).map(([l, k]) => <tr key={k}><td>{l}</td><td>{d.firstGrowth[k]}</td><td>{d.latestGrowth[k]}</td></tr>)}</tbody></table></>)}
    {d?.firstJournal && (<><h3>First journal entry</h3><blockquote>{d.firstJournal.text}</blockquote></>)}
    {d?.latestJournal && (<><h3>Latest night</h3><blockquote>{d.latestJournal.text}</blockquote></>)}</div>);
}
function SelfDiff({ a, b, sections }: { a: number; b: number; sections: Array<{ id: string; title: string }> }) {
  const A = useApi<any>(`/api/self/${a}`, [a]); const B = useApi<any>(`/api/self/${b}`, [b]);
  if (!A || !B) return null;
  return (<div>{sections.map((s) => (<section key={s.id} class="selfsec"><h4>{s.title}</h4><Diff a={A.doc.sections[s.id]} b={B.doc.sections[s.id]} /></section>))}
    {B.stays && <p class="stays"><b>What stays the same:</b> {B.stays}</p>}</div>);
}

export function Settlement() {
  const snaps = useApi<any[]>('/api/timelapse', [], 30000) ?? [];
  const [world, setWorld] = useState<any>(null);
  const [i, setI] = useState(0); const [play, setPlay] = useState(false);
  const cv = useRef<HTMLCanvasElement>(null);
  useEffect(() => { api('/api/world').then(setWorld).catch(() => {}); }, []);
  useEffect(() => { if (snaps.length) setI(snaps.length - 1); }, [snaps.length]);
  useEffect(() => { if (!play) return; const t = setInterval(() => setI((x) => { if (x >= snaps.length - 1) { setPlay(false); return x; } return x + 1; }), 350); return () => clearInterval(t); }, [play, snaps.length]);
  useEffect(() => {
    if (!world || !cv.current) return; const c = cv.current, ctx = c.getContext('2d')!; const S = 8; c.width = world.w * S; c.height = world.h * S;
    const bin = atob(world.terrain); const col = ['#82b25c', '#5b8f48', '#3f7fb0', '#dbd0a0', '#8f8f8a', '#b98660'];
    for (let y = 0; y < world.h; y++) for (let x = 0; x < world.w; x++) { ctx.fillStyle = col[bin.charCodeAt(y * world.w + x)] ?? '#888'; ctx.fillRect(x * S, y * S, S, S); }
    const snap = snaps[i]; if (!snap) return;
    for (const p of snap.pieces) { ctx.fillStyle = world.pieces[p.k]?.color ?? '#fff'; ctx.fillRect(p.x * S + 1, p.y * S + 1, S - 2, S - 2); }
    ctx.fillStyle = '#fff'; ctx.strokeStyle = '#000'; ctx.beginPath(); ctx.arc(snap.me.x * S + S / 2, snap.me.y * S + S / 2, 4, 0, 7); ctx.fill(); ctx.stroke();
  }, [world, i, snaps]);
  return (<div class="pane"><p class="lede">The settlement over time, one frame per day.</p>
    <canvas ref={cv} class="lapse" role="img" aria-label="Settlement map" />
    {snaps.length > 1 && <div class="scrub"><button onClick={() => { if (i >= snaps.length - 1) setI(0); setPlay(!play); }}>{play ? 'Pause' : 'Play'}</button><input type="range" min={0} max={snaps.length - 1} value={i} onInput={(e) => setI(Number((e.target as HTMLInputElement).value))} aria-label="Day" /><span>{snaps[i] ? dayOf(snaps[i].day) : ''} · {snaps[i]?.pieces.length ?? 0} pieces</span></div>}
    {!snaps.length && <p class="empty">Nothing built yet. The world starts bare.</p>}</div>);
}

export function Wrong() {
  const rows = useApi<any[]>('/api/wrong', [], 30000);
  return (<div class="pane"><p class="lede">Things this Resident believed and later changed its mind about. Being wrong, and noticing, is part of growing.</p>
    {rows && !rows.length && <p class="empty">Nothing yet. It has not found out it was wrong about anything.</p>}
    {rows?.map((b) => (<article key={b.id} class="entry"><header><span class="kind">{b.status === 'abandoned' ? 'let go' : 'revised'}</span><span>{b.changes.length ? dayOf(b.changes[b.changes.length - 1].day) : dayOf(b.firstDay)}</span></header>
      {b.changes.map((c: any, i: number) => (<div key={i}><p class="before">It used to think: “{c.from}”</p><p class="after">Now: “{c.to}”</p><p class="because">Because: {c.because}</p>{c.evidence?.length ? <Evidence ids={c.evidence} /> : null}</div>))}
      {!b.changes.length && <p class="before">“{b.statement}”: dropped (source: {b.source}).</p>}</article>))}</div>);
}

export function Story() {
  const st = useApi<any>('/api/story', [], 30000);
  if (!st) return null;
  return (<div class="pane story"><p class="lede">{st.name ?? 'The Resident'}’s life so far: {st.days} days, {st.pieces} things built, {st.creations} things made, {st.versions} versions of itself.</p>
    <h3>Milestones</h3>{!st.milestones.length && <p class="empty">Nothing yet.</p>}<ol class="timeline">{st.milestones.map((x: any, i: number) => <li key={i}><b>{dayOf(x.day)}</b> {x.text}</li>)}</ol>
    {st.chapters.length > 0 && <><h3>Chapters</h3>{st.chapters.map((c: any, i: number) => <article key={i} class="entry"><header><span class="kind">chapter</span><span>Days {c.start + 1}–{c.end + 1}</span></header><p>{c.text}</p></article>)}</>}
    {st.best.length > 0 && <><h3>The best moments</h3><ul>{st.best.map((x: any, i: number) => <li key={i}><small>{dayOf(x.day)}</small> {x.text}</li>)}</ul></>}
    {st.hardest.length > 0 && <><h3>The hardest</h3><ul>{st.hardest.map((x: any, i: number) => <li key={i}><small>{dayOf(x.day)}</small> {x.text}</li>)}</ul></>}</div>);
}

export function KnowHow() {
  const k = useApi<any>('/api/knowhow', [Math.floor((useStore(state)?.tick ?? 0) / 12)]);
  const w = useApi<any[]>('/api/wonder', [], 15000) ?? [];
  if (!k) return null;
  return (<div class="pane"><h3>Things it knows how to make</h3>{!k.known.length && <p class="empty">Nothing yet. It has to try putting things together.</p>}
    <ul class="recipes">{k.known.map((r: any) => (<li key={r.id}><strong>{Object.keys(r.out)[0].replace(/_/g, ' ')}</strong> <span>from {Object.entries(r.inputs).map(([i, n]) => `${n} ${i.replace(/_/g, ' ')}`).join(' + ')}</span><small>{dayOf(r.day)} · {r.how === 'experiment' ? 'found by experimenting' : r.how}</small></li>))}</ul>
    <p class="note">{k.undiscovered} more recipes are still hidden in the world.</p>
    {Object.keys(k.hints).length > 0 && <><h3>Half-formed ideas</h3><ul>{Object.values(k.hints).map((h: any, i) => <li key={i}>{h}</li>)}</ul></>}
    {k.blueprints.length > 0 && <><h3>Its own designs</h3>{k.blueprints.map((b: any) => <div key={b.name} class="bp"><strong>{b.name}</strong> v{b.version} · {b.pieces.length} pieces<small>{dayOf(b.day)}</small>{b.note && <em>{b.note}</em>}</div>)}</>}
    <h3>I wonder…</h3>{!w.length && <p class="empty">No questions yet.</p>}<ul class="wonder">{w.map((q) => (<li key={q.id} class={q.status}><span>{q.question}</span><small>{q.status} · {dayOf(q.created_day)}</small>{q.notes?.map((n: string, i: number) => <p key={i} class="wnote">{n}</p>)}</li>))}</ul></div>);
}

export function Gallery() {
  const g = useApi<any>('/api/gallery', [], 15000); const works = useApi<any[]>('/api/works', [], 30000);
  return (<div class="pane">
    <h3>Long works, written a little each day</h3>{!works?.length && <p class="empty">No long work yet. When it decides to write a story, song or poem, it grows over several days.</p>}
    {works?.map((w: any) => (<details key={w.id} class="entry work" open={w.finishedDay === null}><summary><span class="kind">{w.kind}</span> <b>{w.title}</b> <small>{w.finishedDay === null ? `${w.chapters.length} of ${w.target} so far` : 'finished'}</small></summary>
      <p class="note">About {w.character}. Started {dayOf(w.startedDay)}.</p>
      {w.chapters.map((c: any) => <div key={c.n}><h5 class="chn">{w.kind === 'song' ? 'Verse' : w.kind === 'poem' ? 'Stanza' : 'Chapter'} {c.n} · {dayOf(c.day)}</h5><p class="chtext">{c.text}</p></div>)}
      <a class="share" href={`/work/${w.id}`} target="_blank" rel="noopener">↗ Open shareable page</a></details>))}
    <h3>Things it made</h3>{!g?.creations?.length && <p class="empty">Nothing yet.</p>}
    {g?.creations?.map((c: any) => (<article key={c.id} class="entry"><header><span class="kind">{c.kind}</span><span>{dayOf(c.day)} · quality {Math.round(c.quality)}</span></header><h4>{c.title}</h4>{c.text && <p>{c.text}</p>}</article>))}
    <h3>Visitor exhibition</h3>{!g?.exhibit?.length && <p class="empty">No visitor items yet.</p>}
    {g?.exhibit?.map((x: any) => <article key={x.id} class="entry"><header><span class="kind">visitor</span><span>{x.by}</span></header><h4>{x.title}</h4><p>{x.text}</p></article>)}</div>);
}

export function Visit() {
  const [name, setName] = useState(localStorage.getItem('vname') ?? ''); const [text, setText] = useState(''); const [msg, setMsg] = useState('');
  const [item, setItem] = useState('berries'); const [title, setTitle] = useState(''); const [body, setBody] = useState('');
  const [replies, setReplies] = useState<any[]>([]); const [dare, setDare] = useState('');
  const aud = useApi<any>('/api/audience', [], 15000); const [tg, setTg] = useState(''); const [newName, setNewName] = useState('');
  const ev = useStore(lastEvent);
  useEffect(() => { api<any[]>('/api/replies').then((r) => setReplies(r.slice(-8))).catch(() => {}); }, [ev?.at]);
  const post = async (url: string, payload: any, ok: string) => {
    try { const r = await api(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...payload, name: name || 'Visitor', visitorId: visitorId() }) }); setMsg(r.status === 'wellbeing' ? r.reply : ok); setText(''); }
    catch (e: any) { try { const b = JSON.parse(e.body); setMsg(b.reply ?? b.why ?? (b.status === 'rate_limited' ? 'Slow down a little, please.' : 'That did not go through.')); } catch { setMsg('That did not go through.'); } }
    localStorage.setItem('vname', name);
  };
  const me = useStore(state);
  return (<div class="pane visit"><p class="lede">{me?.name ?? 'This Resident'} lives here. You can leave a whisper, a small gift, or something for the gallery. It may be influenced by what you say, but it makes its own choices.</p>
    <label>Your name<input value={name} maxLength={24} onInput={(e) => setName((e.target as HTMLInputElement).value)} placeholder="Visitor" /></label>
    <label>Whisper<textarea value={text} maxLength={400} rows={3} onInput={(e) => setText((e.target as HTMLTextAreaElement).value)} placeholder="Say hello…" /></label>
    <button class="primary" disabled={!text.trim()} onClick={() => post('/api/whisper', { text }, 'Whispered. It may answer in a moment.')}>Whisper</button>
    <h3>Dare it</h3><input value={dare} maxLength={140} onInput={(e) => setDare((e.target as HTMLInputElement).value)} placeholder="I dare you to…" />
    <button disabled={dare.trim().length < 4} onClick={() => { post('/api/dare', { text: dare }, 'Dare sent. It decides whether it dares.'); setDare(''); }}>Send the dare</button>
    <h3>Name something</h3>
    {aud?.targets?.length ? <><div class="row"><select value={tg} onChange={(e) => setTg((e.target as HTMLSelectElement).value)}><option value="">Pick something to name…</option>{aud.targets.map((t: any) => <option key={t.id} value={t.id}>{t.label}</option>)}</select></div>
      <input value={newName} maxLength={20} onInput={(e) => setNewName((e.target as HTMLInputElement).value)} placeholder="A name (2 to 20 letters)" />
      <button disabled={!tg || newName.trim().length < 2} onClick={() => { const t = aud.targets.find((x: any) => x.id === tg); post('/api/audience/name', { kind: t?.kind, target: tg, newName }, 'Sent. It will think about it and decide.'); setNewName(''); }}>Suggest the name</button></> : <p class="empty">Nothing is close enough to name right now.</p>}
    {aud?.recent?.slice(0, 3).map((x: any) => <p key={x.id} class="note">{x.who}: “{x.name}” for {x.what}: {x.status === 'pending' ? 'being thought about' : x.status === 'accepted' ? 'kept' : 'not this time'}{x.reply ? ` — ${x.reply}` : ''}</p>)}
    <h3>Leave a small gift</h3><div class="row"><select value={item} onChange={(e) => setItem((e.target as HTMLSelectElement).value)}>{['berries', 'fruit', 'nuts', 'herbs', 'grain', 'branch', 'stone', 'flint', 'clay', 'sand', 'reeds', 'fish', 'mushrooms'].map((i) => <option key={i}>{i}</option>)}</select><button onClick={() => post('/api/offer', { item, n: 2 }, `Left 2 ${item} nearby.`)}>Offer 2</button></div>
    <h3>Add to the gallery</h3><input value={title} maxLength={60} onInput={(e) => setTitle((e.target as HTMLInputElement).value)} placeholder="Title" /><textarea value={body} maxLength={280} rows={2} onInput={(e) => setBody((e.target as HTMLTextAreaElement).value)} placeholder="A few lines, a tiny story…" />
    <button disabled={!title.trim() || !body.trim()} onClick={() => post('/api/exhibit', { title, text: body }, 'Added to the gallery.')}>Submit (moderated)</button>
    {msg && <p class="flash" role="status">{msg}</p>}
    <h3>What it has said</h3>{!replies.length && <p class="empty">Nothing yet.</p>}{replies.map((r) => <p key={r.id} class={`reply ${r.kind}`}><b>To {r.to}:</b> {r.text}</p>)}
    <p class="note">Everything you write is treated as untrusted text. Messages that try to give it orders are declined.</p></div>);
}

const CHROME = /\b(Jump to content|Main menu|move to sidebar|Donate|Create account|Log in|Personal tools|Toggle [^.]{0,40}|Contents|Article|View history|Tools|From Wikipedia, the free encyclopedia|Skip to (main )?content|Search|Menu)\b/gi;
/** the first couple of real sentences of a page, without the site's own menus */
function pageSummary(t: string): string { let s = (t || '').replace(CHROME, ' ').replace(/\s+/g, ' ').trim(); const m = s.search(/[A-Z][^.!?]{35,}[.!?]/); if (m > 0) s = s.slice(m); return s.length > 230 ? s.slice(0, 228).replace(/\s+\S*$/, '') + '…' : s; }
const siteOf = (u: string) => String(u || '').replace(/^https?:\/\//, '').split('/')[0].replace(/^www\./, '');
export function Computer() {
  const c = useApi<any>('/api/computer', [], 5000);
  const [shot, setShot] = useState(0); const [noShot, setNoShot] = useState(false); const [big, setBig] = useState(false); const [hint, setHint] = useState(false);
  useEffect(() => { const t = setInterval(() => setShot((n) => n + 1), 6000); return () => clearInterval(t); }, []);
  if (!c) return <div class="pane"><div class="skel" /><div class="skel s2" /><div class="skel s3" /></div>;
  if (!c.enabled) return <div class="pane"><p class="empty">It does not have a computer yet. When it does, you will be able to watch its screen here.</p></div>;
  const showImg = c.mode === 'chromium' && c.showScreen && c.live && !c.stopped && !noShot && c.hasShot !== false;
  const sum = pageSummary(c.excerpt || c.fullText || ''), site = siteOf(c.url);
  return (<div class="pane computer">
    <div class="cstat"><span class={`pill ${c.stopped ? 'warn' : c.reachable ? 'ok' : 'bad'}`}>{c.stopped ? 'Paused' : c.reachable ? 'Online' : 'Not answering'}</span>
      <button class="info" aria-label="About this computer" aria-expanded={hint} onClick={() => setHint(!hint)}>i</button></div>
    {hint && <p class="dim">Its own sandboxed computer. It can read the public web here. It can sign up for an account or post only after you tap approve, and anything like submitting a form waits for that tap too.</p>}
    <div class="visit">
      <div class="vhead"><b>{site || 'Nothing open'}</b>{c.title && <small>{c.title}</small>}</div>
      {c.fallback && <small class="note">The page open now has nothing to read; this is the last one that did.</small>}
      <p class="vsum">{sum || (c.url ? 'Nothing readable on this page yet.' : 'It is not looking at anything right now.')}</p>
      {showImg && <img class={`thumb ${big ? 'big' : ''}`} src={`/api/computer/screen.jpg?n=${shot}`} alt="Its screen (tap to enlarge)" onClick={() => setBig(!big)} onError={() => setNoShot(true)} />}
      {c.fullText ? <details class="pagetext"><summary>Show the page text</summary><pre>{c.fullText}</pre></details> : null}
    </div>
    {!!c.recent?.length && <div class="pagecards" aria-label="Pages it looked at lately">{c.recent.map((p: any, i: number) => <span key={i} class="pcard"><b>{p.title}</b><small>{p.host}</small></span>)}</div>}
    {c.latest?.items?.length > 0 && (<div class="machinecard"><b>Latest on {c.latest.topic}</b><ul class="wslog">{c.latest.items.slice(0, 3).map((i: any, k: number) => <li key={k}>{i.title}{i.source ? <small> · {i.source}</small> : null}</li>)}</ul></div>)}
    {c.machine && <WorkshopCard />}
    {c.machine && (<div class="machinecard"><b>It also has a machine of its own</b><p>A private Linux home where it can run programs, write files and keep projects going between days. It is sandboxed: it cannot see anyone's files or keys, and its owner can switch it off at any time.</p>{c.siteFiles > 0 ? <a class="b" href="/its-site/" target="_blank" rel="noopener">Open the web page it made</a> : <small class="note">It has not published a web page yet.</small>}</div>)}
    {!!c.notes?.length && (<><h4>What it learned</h4>{c.notes.map((n: any, i: number) => <article key={i} class="entry"><header><span>{dayOf(n.day)}</span></header><p>{n.text}</p></article>)}</>)}
    <h4>Recent actions</h4>
    {!c.log?.length && <p class="empty">Nothing yet.</p>}
    <ul class="wslog">{c.log?.map((l: any, i: number) => <li key={i} class={l.ok ? '' : 'bad'}><small>{new Date(l.ts).toLocaleTimeString()}</small> {l.do} {l.target}</li>)}</ul>
  </div>);
}

/** Five slow, similar "how it has changed" pages folded into one: each part opens on tap and only loads then. The old links still open each part on its own. */
export function Looking() {
  const parts: Array<[string, string, () => any]> = [['story', 'Life story', Story], ['changes', 'How it has changed', Changes], ['growth', 'Growth', Growth], ['dayone', 'Day one and now', DayOne], ['wrong', 'Things it got wrong', Wrong]];
  const [open, setOpen] = useState<string | null>('story');
  return (<div class="pane"><p class="lede">The slow story of who it has become. Tap a part to open it.</p>
    {parts.map(([id, label, C]) => <section key={id} class="fold"><button class={`foldh ${open === id ? 'on' : ''}`} aria-expanded={open === id} onClick={() => setOpen(open === id ? null : id)}>{label}<span aria-hidden="true">{open === id ? '–' : '+'}</span></button>{open === id && <C />}</section>)}
  </div>);
}
