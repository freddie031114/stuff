import { useEffect, useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';

/** Every section keeps its old id (so old #links still work); they are just grouped behind five calm slots. */
export const SECTIONS: Record<string, string> = {
  feed: 'Story feed', highlights: 'Highlights', cheer: 'Cheer & vote', world: 'Wonders', looking: 'Looking back',
  talk: 'Talk',
  think: 'Watch it think', inner: 'Inner life', journal: 'Journal', changes: 'How I’ve changed', growth: 'Growth', dayone: 'Day one vs now', story: 'Life story', wrong: 'Things I got wrong',
  computer: 'Its computer',
  settlement: 'Settlement', knowhow: 'Know-how', gallery: 'Gallery', visit: 'Visit', settings: 'Settings',
};
export interface Slot { id: string; icon: string; label: string; direct?: string; groups?: Array<{ title: string; items: string[] }> }
export const SLOTS: Slot[] = [
  { id: 'watch', icon: 'eye', label: 'Watch', groups: [{ title: 'What is happening', items: ['feed', 'highlights', 'world'] }, { title: 'Join in', items: ['cheer'] }] },
  { id: 'talk', icon: 'chat', label: 'Talk', direct: 'talk' },
  { id: 'mind', icon: 'mind', label: 'Mind', groups: [{ title: 'Right now', items: ['think', 'inner'] }, { title: 'Looking back', items: ['journal', 'looking'] }] },
  { id: 'computer', icon: 'screen', label: 'Computer', direct: 'computer' },
  { id: 'more', icon: 'more', label: 'More', groups: [{ title: 'Its world', items: ['settlement', 'knowhow', 'gallery'] }, { title: 'You', items: ['visit', 'settings'] }] },
];
const PATHS: Record<string, string> = {
  eye: 'M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12zm11-3.2a3.2 3.2 0 100 6.4 3.2 3.2 0 000-6.4z',
  chat: 'M4 4h16a2 2 0 012 2v9a2 2 0 01-2 2H10l-5 4v-4H4a2 2 0 01-2-2V6a2 2 0 012-2z',
  mind: 'M12 3a6 6 0 00-6 6c0 2 1 3 1 5h10c0-2 1-3 1-5a6 6 0 00-6-6zm-3 14h6m-5 3h4',
  screen: 'M3 4h18a1 1 0 011 1v11a1 1 0 01-1 1H3a1 1 0 01-1-1V5a1 1 0 011-1zm5 16h8m-4-3v3',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
};
const Icon = ({ k }: { k: string }) => <svg class="ic" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d={PATHS[k]} /></svg>;
export const slotOf = (tab: string | null) => SLOTS.find((s) => s.direct === tab || s.groups?.some((g) => g.items.includes(tab ?? '')))?.id ?? null;

export function BottomBar({ tab, setTab, dots, available, extra }: { tab: string | null; setTab: (t: string | null) => void; dots: Record<string, boolean | number>; available: (id: string) => boolean; extra?: ComponentChildren }) {
  const [menu, setMenu] = useState<string | null>(null);
  const [last, setLast] = useState(() => { try { return localStorage.getItem('lastTab') ?? ''; } catch { return ''; } });
  useEffect(() => { if (tab) { setLast(tab); try { localStorage.setItem('lastTab', tab); } catch { /* private mode */ } } }, [tab]);
  useEffect(() => { if (!menu) return; const k = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(null); }; addEventListener('keydown', k); return () => removeEventListener('keydown', k); }, [menu]);
  const slots = SLOTS.filter((s) => s.direct ? available(s.direct) : true);
  const open = slots.find((s) => s.id === menu);
  const pick = (id: string) => { setMenu(null); setTab(tab === id ? null : id); };
  const openMenu = (id: string) => { if (menu === id) { setMenu(null); return; } if (tab) setTab(null); setMenu(id); }; // one thing open at a time
  return (<>
    {open?.groups && (<><div class="scrim" onClick={() => setMenu(null)} /><div class="more" role="menu" aria-label={open.label}>
      {open.groups.map((g) => <div class="mg" key={g.title}><h4>{g.title}</h4><div class="mgrid">{g.items.filter(available).map((k) => <button key={k} role="menuitem" class={(tab === k ? 'on ' : '') + (last === k && tab !== k ? 'last' : '')} onClick={() => pick(k)}>{SECTIONS[k]}{dots[k] === true && <i class="sdot" aria-label="new" />}</button>)}</div></div>)}
      {open.id === 'more' && extra}
      <div class="legend"><span><i />new since you last looked</span>{open.id === 'more' && <span><i class="r" />needs the owner</span>}</div>
    </div></>)}
    <nav class="tabs" aria-label="Sections">
      {slots.map((s) => { const here = slotOf(tab) === s.id || menu === s.id; return (<button key={s.id} class={`slot ${here ? 'on' : ''}`} aria-current={here ? 'page' : undefined} aria-haspopup={s.groups ? 'menu' : undefined} aria-expanded={s.groups ? menu === s.id : undefined}
        onClick={() => (s.direct ? pick(s.direct) : openMenu(s.id))}>
        <Icon k={s.icon} /><span class="lb">{s.label}</span>{typeof dots[s.id] === 'number' && dots[s.id] ? <i class="dot num" aria-label={`${dots[s.id]} waiting for you`}>{dots[s.id]}</i> : !here && [...(s.direct ? [s.direct] : []), ...(s.groups?.flatMap((g) => g.items) ?? [])].some((k) => dots[k] === true) && <i class="dot" aria-label="something new since you last looked" />}</button>); })}
    </nav>
  </>);
}
