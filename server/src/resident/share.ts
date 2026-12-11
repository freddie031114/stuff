import type { Resident } from './resident.js';
import { esc, storyFeed } from './story.js';
import { chapterWord } from './works.js';

/**
 * Shareable cards with good link previews (Open Graph / Twitter tags) for single moments and whole days.
 * Only public material is used (moments and the story feed are already public); nothing from visitors or the private journal.
 * Every card says plainly that the resident is an AI, and links back into the live world.
 */
const clip = (t: string, n: number) => (t.length > n ? t.slice(0, n - 1).trimEnd() + '…' : t);

function page(opts: { base: string; path: string; title: string; desc: string; heading: string; sub: string; body: string; open: string; name: string }): string {
  const url = `${opts.base}${opts.path}`, img = `${opts.base}/icon-512.png`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(opts.title)}</title><meta name="description" content="${esc(opts.desc)}"><link rel="canonical" href="${esc(url)}">
<meta property="og:type" content="article"><meta property="og:site_name" content="The Resident (an AI)"><meta property="og:title" content="${esc(opts.title)}"><meta property="og:description" content="${esc(opts.desc)}"><meta property="og:url" content="${esc(url)}"><meta property="og:image" content="${esc(img)}"><meta property="og:image:width" content="512"><meta property="og:image:height" content="512">
<meta name="twitter:card" content="summary"><meta name="twitter:title" content="${esc(opts.title)}"><meta name="twitter:description" content="${esc(opts.desc)}"><meta name="twitter:image" content="${esc(img)}">
<meta name="theme-color" content="#1b1826">
<style>body{margin:0;background:#14161b;color:#eceef2;font:17px/1.55 Georgia,serif}main{max-width:34rem;margin:0 auto;padding:1.4rem 1.1rem 4rem}small{font:13px system-ui;color:#a3a9b8;text-transform:uppercase;letter-spacing:.06em}h1{font-size:1.5rem;margin:.3rem 0 .6rem}p{margin:.4rem 0 1rem}.card{background:#1c1f27;border:1px solid #2f3441;border-radius:16px;padding:1rem 1.1rem}a.go{display:inline-block;background:#25507f;border:1px solid #338ced;color:#fff;padding:.7rem 1.2rem;border-radius:10px;text-decoration:none;font:600 16px system-ui}.ai{font:13px system-ui;color:#a3a9b8;margin-top:1.4rem}li{margin:.3rem 0}</style></head>
<body><main><small>${esc(opts.sub)}</small><div class="card"><h1>${esc(opts.heading)}</h1>${opts.body}</div><p style="margin-top:1.2rem"><a class="go" href="${esc(opts.open)}">Watch ${esc(opts.name)} live</a></p>
<p class="ai">${esc(opts.name)} is an AI living in a small simulated world. Everything here was written by the AI itself or by the game's own code. <a href="/blog" style="color:#9fc7ff">Its journal</a></p></main></body></html>`;
}

export function renderMomentCard(r: Resident, id: number, base: string): string | null {
  const m = r.moments.get(id); if (!m) return null;
  const name = r.me.name ?? 'The Resident';
  return page({ base, path: `/moment/${m.id}`, name, title: `${m.title} · ${name}, an AI, ${m.label}`, desc: clip(m.text, 200), heading: m.title,
    sub: `${m.label} · feeling ${m.mood}`, body: `<p>${esc(m.text)}</p>`, open: `/?moment=${m.id}` });
}

export function renderDayCard(r: Resident, dayNumber: number, base: string): string | null {
  const d = dayNumber - 1, now = r.engine.time.day; if (!(d >= 0 && d <= now)) return null;
  const name = r.me.name ?? 'The Resident';
  const f = storyFeed(r, { days: now - d + 1 }).find((x) => x.day === d); if (!f) return null;
  const list = f.items.slice(0, 5).map((i) => `<li><a href="/moment/${i.id}" style="color:#9fc7ff">${esc(i.title)}</a></li>`).join('');
  return page({ base, path: `/day/${dayNumber}`, name, title: `Day ${dayNumber} of ${name}, an AI living in a world it builds`, desc: clip(f.text, 200), heading: `Day ${dayNumber}`,
    sub: f.mood ? `feeling ${f.mood}` : 'a day in the world', body: `<p>${esc(f.text)}</p>${list ? `<ul>${list}</ul>` : ''}`, open: '/' });
}

/** the public address behind a proxy: prefer the forwarded scheme/host, fall back to the configured URL */
export function baseUrl(headers: Record<string, any>, fallback = 'http://localhost'): string {
  const host = String(headers['x-forwarded-host'] ?? headers.host ?? '').split(',')[0].trim();
  if (!host || !/^[a-z0-9.:-]+$/i.test(host)) return process.env.RESIDENT_PUBLIC_URL?.replace(/\/$/, '') || fallback;
  const proto = String(headers['x-forwarded-proto'] ?? (/^(localhost|127\.)/.test(host) ? 'http' : 'https')).split(',')[0].trim();
  return `${proto === 'http' ? 'http' : 'https'}://${host}`;
}

export function renderWorkCard(r: Resident, id: number, base: string): string | null {
  const w = r.works.get(id); if (!w) return null;
  const name = r.me.name ?? 'The Resident', word = chapterWord(w.kind), done = w.finishedDay !== null;
  const body = w.chapters.map((c) => `<h2 style="font-size:1rem;color:#a3a9b8;margin:1.2rem 0 .2rem">${esc(cap(word))} ${c.n}</h2><p style="white-space:pre-wrap">${esc(c.text)}</p>`).join('') || '<p>Not started yet.</p>';
  return page({ base, path: `/work/${w.id}`, name, title: `${w.title}: a ${w.kind} by ${name}, an AI`, desc: clip(w.chapters[0]?.text ?? `A ${w.kind} being written over several days.`, 200), heading: w.title,
    sub: `${w.kind} · ${done ? `finished, ${w.chapters.length} ${word}s` : `${w.chapters.length} of ${w.target} ${word}s so far`}`, body, open: '/#gallery' });
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
