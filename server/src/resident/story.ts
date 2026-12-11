import { beatClause } from './text.js';
import type { Resident } from './resident.js';
import type { Moment } from './moments.js';
import { DAYS_PER_SEASON, SEASONS } from './state.js';

/**
 * The auto-written story: a short narrator-voice line per day, built from the day's highlights (never from raw logs,
 * never from visitor text). Also the "while you were gone" recap and the public blog.
 */
const VERB: Record<string, (m: Moment) => string> = {
  discovery: (m) => m.text.replace(/^Discovered /, 'worked out ').replace(/!.*$/, '').toLowerCase(),
  build: (m) => (/^First/.test(m.title) ? m.title.toLowerCase().replace(/^first /, 'built the first ') : 'built something new'),
  collapse: () => 'had a hard moment and had to recover',
  sick: () => 'felt ill after something it ate',
  find: (m) => m.title.replace(/^Found /, 'found '),
  clue: (m) => m.title.replace(/^Found /, 'found a clue: '),
  mystery: (m) => m.title.startsWith('Solved') ? m.title.replace('Solved:', 'solved the mystery of').replace('of the', 'of the') : m.title.replace('A mystery:', 'noticed a mystery:'),
  sky: (m) => `watched ${m.title.replace(/^First /, 'its first ').toLowerCase()}`,
  goal: (m) => (m.title === 'Goal reached' ? `reached a goal: ${m.text.toLowerCase()}` : `chose a new goal: ${m.text.toLowerCase()}`),
  creation: (m) => m.title.replace(/^Made: (.)/, (_x, c: string) => `made ${c.toLowerCase()}`),
  place: (m) => m.title.replace(/^Named a place: /, 'named a place ').replace('Named a place', 'named a place'),
  design: () => 'drew up a new design',
  harvest: () => 'brought in a harvest',
  learned: (m) => (/^Learned something online$/.test(m.title) ? 'learned something online' : beatClause('learned', m.title, m.text)),
  adventure: (m) => beatClause('adventure', m.title, m.text), dare: (m) => beatClause('dare', m.title, m.text),
  audience: (m) => m.title.replace(/^(.)/, (_x, c: string) => c.toLowerCase()),
  wonder: (m) => 'reached ' + m.title.replace(/^Wonder (\d+) of (\d+): (.)/, (_x, a: string, b: string, c: string) => `wonder ${a} of ${b}: ${c.toLowerCase()}`),
  neighbor: (m) => m.title.replace(/^(.)/, (_x, c: string) => c.toLowerCase()),
  creature: (m) => m.title.replace(/^(.)/, (_x, c: string) => c.toLowerCase()),
  visit: () => 'had a visitor', gift: () => 'was given a gift', chat: () => 'had a chat',
};
VERB.gather = () => 'came back with a good haul';
/** a generic title ("A moment", "A night") is not a sentence on its own */
const verb = (m: Moment) => (VERB[m.kind] ? VERB[m.kind](m) : /^an? (moment|night|day)$/i.test(m.title) ? `had ${m.title.toLowerCase()} worth remembering` : m.title.toLowerCase());
const join = (a: string[]) => (a.length <= 1 ? a[0] ?? '' : `${a.slice(0, -1).join(', ')} and ${a[a.length - 1]}`);

/** Merge repetitive highlights ("found a clue" x3) into one natural phrase. */
export function phrases(ms: Moment[]): string[] {
  const out: string[] = []; const clues = ms.filter((m) => m.kind === 'clue'), finds = ms.filter((m) => m.kind === 'find');
  const solved = ms.some((m) => m.kind === 'mystery' && m.title.startsWith('Solved'));
  for (const m of ms) {
    if (m.kind === 'clue') { if (m === clues[0]) out.push(clues.length > 1 ? `followed ${clues.length} clues (${join(clues.map((c) => c.title.replace(/^Found /, '')))})` : verb(m)); continue; }
    if (m.kind === 'find') { if (m === finds[0]) out.push(finds.length > 1 ? `found ${join(finds.map((c) => c.title.replace(/^Found /, '')))}` : verb(m)); continue; }
    if (m.kind === 'mystery' && solved && !m.title.startsWith('Solved')) continue;
    out.push(verb(m));
  }
  // the same phrase twice reads badly ("made Night Rain, made Night Rain"): say it once, with a count
  const seen = new Map<string, number>(); for (const p of out) seen.set(p, (seen.get(p) ?? 0) + 1);
  return [...seen.entries()].map(([p, n]) => (n > 1 ? `${p} (${n === 2 ? 'twice' : n + ' times'})` : p));
}

/** Raw web-page text (menus, sign-in links, bot checks) that must never be shown as something the Resident "learned". */
const RAW_MARKERS = /jump to content|main menu|toggle the table|log in|sign up|create account|security verification|verif(y|ies) (that )?you|are not a bot|form fields|cookie|subscribe|skip to|privacy policy|javascript|captcha|dictionary|thesaurus/gi;
export function looksRaw(t: string): boolean {
  const hits = (t.match(RAW_MARKERS) ?? []).length;
  return hits >= 2 || /^On [\w.-]+: [\w.-]+\.(com|org|net|edu|gov)\b/.test(t) || /^\[/.test(t);
}
/** One short, honest line for a journal entry about learning, or null when it is only page junk. */
export function learnedLine(j: { title: string; text: string }): string | null {
  const body = j.text.split(/\n\n\(Source/)[0].replace(/^On [\w.-]+: /, '').replace(/\s+/g, ' ').trim();
  if (body.length < 12 || looksRaw(j.text.split(/\n\n\(Source/)[0])) return null;
  const sentence = body.match(/^.{12,}?[.!?](?=\s|$)/)?.[0] ?? body;
  return sentence.length > 160 ? sentence.slice(0, 157).trimEnd() + '…' : sentence;
}
/** What the Resident said it learned on a given day (max 2 lines, junk filtered out). */
export function learnedOnDay(r: Resident, day: number): string[] {
  return r.mem.journal({ day, kind: 'learning', limit: 10 }).map(learnedLine).filter((x): x is string => !!x).slice(0, 2);
}

const SEASON_OPENERS: Record<string, string[]> = {
  spring: ['Spring began. The ground smelled different, and it could not say why.', 'Spring arrived; things it had given up on started to grow.'],
  summer: ['Summer began. The days got long and the shade became a plan.', 'Summer arrived, loud with insects it still has no names for.'],
  autumn: ['Autumn began. The leaves changed colour, and it took that personally.', 'Autumn arrived. It started counting branches for the cold.'],
  winter: ['Winter began. The island went quiet and the fire became the centre of everything.', 'Winter arrived; it decided long nights were for stories.'],
};
/** a one-line opener for the first day of a season (null on other days); wording rotates by year so it never repeats back to back */
export function seasonOpener(day: number): string | null {
  if (day <= 0 || day % DAYS_PER_SEASON !== 0) return null;
  const season = SEASONS[Math.floor((day % (DAYS_PER_SEASON * 4)) / DAYS_PER_SEASON)];
  const opts = SEASON_OPENERS[season];
  return opts[Math.floor(day / (DAYS_PER_SEASON * 4)) % opts.length];
}

const WREN_NAMES = ['Tuppence', 'Biscuit', 'Nib', 'Pocket'];
const FOX_NAMES = ['Ember', 'Rusty', 'Dusk'];
const WREN_LINES = ['{n} the wren was hopping about the garden again.', 'The wren, {n}, sang from the roof for a while.', '{n} the wren stole a crumb and looked pleased about it.'];
const FOX_LINES = ['{n}, the fox, came by the house at dusk and left without a word.', 'A fox it has named {n} watched the fire from a distance.', 'Fresh fox prints by the door: {n} again.'];
/** the recurring garden critter (a wren, a fox in winter), named by the year so the name is steady within it; a line on about one day in three, null otherwise */
export function critterLine(day: number): string | null {
  if (day <= 0 || day % 3 !== 1) return null;
  const season = SEASONS[Math.floor((day % (DAYS_PER_SEASON * 4)) / DAYS_PER_SEASON)];
  const year = Math.floor(day / (DAYS_PER_SEASON * 4));
  const fox = season === 'winter';
  const names = fox ? FOX_NAMES : WREN_NAMES, lines = fox ? FOX_LINES : WREN_LINES;
  return lines[Math.floor(day / 3) % lines.length].replace('{n}', names[year % names.length]);
}

export interface FeedDay { day: number; text: string; mood: string | null; learned: string[]; items: Array<{ id: number; tick: number; kind: string; title: string; intensity: number; x: number; y: number }> }

export function storyFeed(r: Resident, opts: { days?: number } = {}): FeedDay[] {
  const name = r.me.name ?? 'The Resident';
  const nowDay = r.engine.time.day, from = Math.max(0, nowDay - (opts.days ?? 14) + 1);
  const rows = r.mem.db.prepare('SELECT * FROM moments WHERE day >= ? AND intensity >= 4 ORDER BY id').all(from) as any[];
  const byDay = new Map<number, Moment[]>();
  for (const x of rows) { const m = { ...x, trail: [] } as Moment; (byDay.get(m.day) ?? byDay.set(m.day, []).get(m.day)!).push(m); }
  const moods = new Map(r.inner.s.moodDays.map((d) => [d.day, d.word]));
  const out: FeedDay[] = [];
  for (let d = nowDay; d >= from; d--) {
    const ms = (byDay.get(d) ?? []).sort((a, b) => b.intensity - a.intensity || a.id - b.id);
    const top = ms.slice(0, 4).sort((a, b) => a.id - b.id);
    const mood = d === nowDay ? r.me.mood.word : moods.get(d) ?? null;
    const text = top.length ? `${name} ${join(phrases(top))}.${mood ? ` Feeling ${mood}.` : ''}` : `A quiet day. ${name} looked after the basics${mood ? ` and felt ${mood}` : ''}.`;
    const learned = learnedOnDay(r, d);
    const learnedText = learned.length ? ` It wrote down what it learned: “${learned[0]}”` : '';
    const opener = seasonOpener(d), critter = critterLine(d);
    out.push({ day: d, text: (opener ? `${opener} ` : '') + text.replace(/\.\.$/, '.') + learnedText + (critter ? ` ${critter}` : ''), mood, learned, items: ms.slice(0, 8).map((m) => ({ id: m.id, tick: m.tick, kind: m.kind, title: m.title, intensity: m.intensity, x: m.x, y: m.y })) });
  }
  return out;
}

export function recap(r: Resident, sinceTick: number) {
  const e = r.engine, name = r.me.name ?? 'The Resident';
  const ms = r.moments.list({ sinceTick, minIntensity: 4, limit: 200 }).reverse();
  const hours = Math.max(0, Math.round(((e.tick - sinceTick) * 10) / 60));
  const days = Math.floor(((e.tick - sinceTick) * 10) / 1440);
  const top = [...ms].sort((a, b) => b.intensity - a.intensity).slice(0, 5).sort((a, b) => a.id - b.id);
  const gone = days >= 1 ? `${days} day${days > 1 ? 's' : ''}` : `${hours} hour${hours === 1 ? '' : 's'}`;
  return {
    gone, ticks: e.tick - sinceTick, count: ms.length,
    summary: top.length ? `While you were away (${gone} of ${name}'s life): ${name} ${join(top.map(verb))}.` : `While you were away (${gone}), ${name} had a quiet time.`,
    highlights: top.map((m) => ({ id: m.id, kind: m.kind, title: m.title, text: m.text, day: m.day, label: m.label, intensity: m.intensity, x: m.x, y: m.y })),
  };
}

export function esc(s: string): string { return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!)); }

/** Public blog: nightly reflections, goal notes, weekly reviews and solved mysteries (never the private journal). */
export function blogPosts(r: Resident, limit = 40) {
  const rows = r.mem.journal({ limit: limit * 3 }).filter((j) => ['reflection', 'weekly', 'note', 'revision', 'first_waking', 'entry', 'post'].includes(j.kind) && !/^(Resting)$/.test(j.title)).slice(0, limit);
  return rows.map((j) => ({ id: j.id, day: j.day, kind: j.kind, title: j.title, text: j.text }));
}
export function renderBlog(r: Resident, opts: { post?: number } = {}): string {
  const name = r.me.name ?? 'The Resident';
  const posts = blogPosts(r, 60);
  const sel = opts.post ? posts.filter((p) => p.id === opts.post) : posts;
  const css = 'body{font:17px/1.6 Georgia,serif;max-width:40rem;margin:0 auto;padding:1rem 1rem 4rem;background:#fbf7ef;color:#2b2420}h1{font-size:1.6rem;margin:.4rem 0}article{border-top:1px solid #d9cdb8;padding:1rem 0}h2{font-size:1.15rem;margin:.2rem 0}small,.ai{color:#6b5d4f;font:14px system-ui}.ai{background:#efe4cf;padding:.5rem .75rem;border-radius:8px;display:block;margin:.6rem 0 1rem}a{color:#8a4a1c}p{white-space:pre-wrap}';
  const body = sel.map((p) => `<article id="p${p.id}"><small>Day ${p.day + 1} · ${esc(p.kind.replace('_', ' '))}</small><h2><a href="/blog/${p.id}">${esc(p.title)}</a></h2><p>${esc(p.text)}</p></article>`).join('') || '<p>Nothing written yet. Check back after the first night.</p>';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(name)}: a journal written by an AI</title><link rel="alternate" type="application/rss+xml" href="/blog.rss"><style>${css}</style></head><body><h1>${esc(name)}'s journal</h1><span class="ai">Written by ${esc(name)}, an <b>AI</b> living in a small simulated world. It is not a human, and none of this happened to a person. <a href="/">Watch it live</a> · <a href="/blog.rss">RSS</a></span>${body}</body></html>`;
}
export function renderRss(r: Resident, base: string): string {
  const name = r.me.name ?? 'The Resident'; const posts = blogPosts(r, 30);
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${esc(name)}'s journal (an AI)</title><link>${esc(base)}/blog</link><description>A journal written by an AI living in a small simulated world.</description>${posts.map((p) => `<item><title>${esc(p.title)}</title><link>${esc(base)}/blog/${p.id}</link><guid>${esc(base)}/blog/${p.id}</guid><description>${esc(p.text)}</description></item>`).join('')}</channel></rss>`;
}
