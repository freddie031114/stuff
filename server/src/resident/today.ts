import { cutWords, plainGoal } from './text.js';
import type { Resident } from './resident.js';

/**
 * "Today": the short list a watcher reads first. What it is in the middle of (an adventure or a dare), what it last made up, what it
 * is into, and the last adventure with a replay. Built only from its own state, in its own words.
 */
export interface TodayItem { kind: 'outing' | 'adventure' | 'dare' | 'invention' | 'interest' | 'project' | 'neighbors' | 'wonder' | 'postcard' | 'voyage'; icon: string; label: string; text: string; tab?: string; momentId?: number }

export function todayView(r: Resident) {
  const e = r.engine, day = e.time.day, items: TodayItem[] = [];
  try { const o = r.sitelife.outingView(); if (o.out) items.push({ kind: 'outing', icon: '🪟', label: 'At a window', text: `${o.comment ?? 'Looking out at far-off places'}${o.here?.host && /\./.test(o.here.host) ? ` (${o.here.host})` : ''}`.slice(0, 150), tab: 'computer' }); } catch { /* never breaks the strip */ }
  try { const c = r.sitelife.cardsToday().slice(-1)[0]; if (c) items.push({ kind: 'postcard', icon: '💌', label: 'Postcard', text: c.text.slice(0, 150), tab: 'computer' }); } catch { /* a postcard is a nicety */ }
  try { const v = r.voyage.view(); if (v.stage === 'gather') items.push({ kind: 'voyage', icon: '🛶', label: 'Building', text: 'a raft to cross the water: logs, cordage and patience', tab: 'world' }); else if (v.stage === 'sail' || v.stage === 'build') items.push({ kind: 'voyage', icon: '🛶', label: 'Raft ready', text: 'it will cross the water when the light is good', tab: 'world' }); else if (v.stage === 'done' && v.island && r.engine.time.day - (r.voyage.s.doneDay) <= 3) items.push({ kind: 'voyage', icon: '🏝️', label: 'New island', text: `${v.island}, across the water`, tab: 'world' }); } catch { /* a project line is a nicety */ }
  try { const pl = r.projects.line(); if (pl) items.push({ kind: 'voyage', icon: '🔨', label: 'Building', text: pl, tab: 'world' }); } catch { /* a nicety */ }
  const adv = r.adventures.s, last = adv.log[adv.log.length - 1];
  if (adv.pending) items.push({ kind: 'adventure', icon: '🧭', label: 'Right now', text: adv.pending.title, tab: 'world' });
  else if (last && day - last.day <= 2) items.push({ kind: 'adventure', icon: '🧭', label: day === last.day ? 'Today' : 'Yesterday', text: cutWords(`${last.title}: ${last.telling}`, 160), tab: 'world', momentId: last.momentId });
  const lu = r.inventions.s.lastUse; if (lu && lu.day === day) items.push({ kind: 'invention', icon: '💡', label: 'Used today', text: lu.text.slice(0, 140), tab: 'world' });
  const nb = r.neighbors.here(); const talk = r.neighbors.s.log[r.neighbors.s.log.length - 1];
  if (nb.length) items.push({ kind: 'neighbors', icon: '👥', label: 'Neighbors', text: `${nb.map((n) => n.id[0].toUpperCase() + n.id.slice(1)).join(' and ')} ${nb.length > 1 ? 'are' : 'is'} here${talk && day - talk.day <= 1 ? `. ${talk.lines[0].who}: “${talk.lines[0].text}”`.slice(0, 120) : ''}`, tab: 'inner' });
  const accepted = adv.dares.find((d) => d.status === 'accepted');
  const queued = adv.dares.filter((d) => d.status === 'queued');
  if (accepted) items.push({ kind: 'dare', icon: '🎲', label: 'Dare', text: `${accepted.from} dared it: ${accepted.text}`, tab: 'cheer' });
  else if (queued.length) items.push({ kind: 'dare', icon: '🎲', label: 'Dare waiting', text: `${queued[0].from} dared it: ${queued[0].text}`, tab: 'cheer' });
  const inv = r.inventions.s.list.filter((i) => i.status !== 'discarded' && i.status !== 'disabled').slice(-1)[0];
  if (inv && day - inv.day <= 6) items.push({ kind: 'invention', icon: '💡', label: inv.status === 'trial' ? 'Trying' : 'Made up', text: `${inv.name}: ${inv.text}`.slice(0, 140), tab: 'world' });
  const wish = r.inventions.s.wishes.filter((w) => w.from === 'it' && w.status === 'open' && w.kind === 'have' && day - w.day <= 6).slice(-1)[0];
  if (wish && !(lu && lu.day === day)) items.push({ kind: 'invention', icon: '🙏', label: 'I wish', text: `I wish I had ${wish.text}`.slice(0, 140), tab: 'world' });
  try { const g = r.inner.active[0]; if (g) { const st = r.inner.status(g); items.splice(Math.min(2, items.length), 0, { kind: 'project', icon: '🎯', label: 'Goal', text: cutWords(`${cutWords(plainGoal(g.text), 60)}: ${st.line.replace(/\.$/, '')}. Next: ${st.step.text}.`, 230), tab: 'inner' }); } } catch { /* a goal line is a nicety */ }
  const top = r.interests.top();
  if (top) items.push({ kind: 'interest', icon: '🔍', label: 'Into', text: `${top.name}${top.depth >= 2 ? ' (deep down the rabbit hole)' : ''}: ${top.blurb}`, tab: 'inner' });
  if (items.length < 4) { const w = r.workshop.publicView().project; if (w) items.push({ kind: 'project', icon: '🛠️', label: 'Making', text: w.title, tab: 'world' }); }
  const lad = r.ladder.publicView(); const nx = lad.next[0];
  if (items.length < 3 && nx) items.push({ kind: 'wonder', icon: '🪜', label: `Wonders ${lad.done}/${lad.total}`, text: `Next, maybe: ${nx.title}`, tab: 'world' });
  const poll = r.interact.view().poll;
  const can: TodayItem = { kind: 'wonder', icon: '👆', label: 'You can', text: poll ? `vote: ${poll.question}` : 'send a dare, name a creature, cheer it on', tab: poll ? 'cheer' : 'visit' };
  return { day: day + 1, items: [...items.slice(0, 3), can], lastAdventure: last ? { title: last.title, momentId: last.momentId ?? null } : null };
}
