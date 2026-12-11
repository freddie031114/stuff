import { htmlToText } from '../outside/web.js';
import { checkUrl } from '../outside/hardno.js';
import type { SafeResponse } from './net.js';
import type { WsLink } from './types.js';

/**
 * Read-only "information tools" for the workstation: search, feeds (RSS/Atom), Wikipedia and a few public JSON APIs.
 * Each returns a pretend page (title, text, numbered links) so the Resident reads it exactly like any other page, and
 * following a link opens the real page through the normal policy-checked reader. Everything here is GET only and goes
 * through the same egress policy as any page (the `get` passed in is safeGet). Results are untrusted text like any page.
 */
export type Get = (url: string, o?: { json?: boolean }) => Promise<SafeResponse>;
export interface Synth { url: string; title: string; text: string; links: WsLink[] }
export class ToolRefused extends Error {}

const ent = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Math.min(0x10ffff, Number(n)))).replace(/&amp;/g, '&');
const plain = (s: string, n = 300) => htmlToText(ent(htmlToText(ent(s)))).slice(0, n);
const tag = (x: string, t: string) => { const m = new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`, 'i').exec(x); return m ? m[1] : ''; };
const text = (r: SafeResponse) => r.body.toString('utf8');
const J = { json: true } as const;
const json = (r: SafeResponse): any => { try { return JSON.parse(text(r)); } catch { throw new ToolRefused('that service did not answer in a way I could read'); } };
const ok = (r: SafeResponse, what: string) => { if (r.status >= 400) throw new ToolRefused(`${what} answered ${r.status}`); return r; };

function build(url: string, title: string, items: Array<{ title: string; href?: string; line?: string }>, head = ''): Synth {
  const links: WsLink[] = []; const lines: string[] = [];
  for (const it of items) {
    const okLink = it.href && /^https?:/.test(it.href) && checkUrl(it.href).ok;
    if (okLink && links.length < 40) { links.push({ n: links.length + 1, text: it.title.slice(0, 80), href: it.href! }); lines.push(`[${links.length}] ${it.title}${it.line ? ' — ' + it.line : ''}`); }
    else lines.push(`${it.title}${it.line ? ' — ' + it.line : ''}`);
  }
  return { url, title, text: (head ? head + '\n' : '') + lines.join('\n'), links };
}

export function checkQuery(q: string): string {
  const s = q.replace(/\s+/g, ' ').trim().slice(0, 160);
  if (s.length < 2) throw new ToolRefused('there is nothing to search for');
  // the hard-no rules look at addresses, so the query is checked as one (words become a host name)
  const v = checkUrl(`https://${s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'x'}.example/`);
  if (!v.ok) throw new ToolRefused(`I will not search for that (${v.reason})`);
  return s;
}

export interface FeedItem { title: string; link: string; summary: string; date: string }
export function parseFeed(xml: string): FeedItem[] {
  const out: FeedItem[] = [];
  const blocks = [...xml.matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)].map((m) => m[0]);
  for (const b of blocks.slice(0, 30)) {
    const title = plain(tag(b, 'title'), 160);
    let link = plain(tag(b, 'link'), 400);
    if (!link) link = /<link[^>]*href=["']([^"']+)["']/i.exec(b)?.[1] ?? '';
    link = ent(link).trim();
    const summary = plain(tag(b, 'description') || tag(b, 'summary') || tag(b, 'content'), 240);
    const date = plain(tag(b, 'pubDate') || tag(b, 'updated') || tag(b, 'published') || tag(b, 'dc:date'), 40);
    if (title) out.push({ title, link, summary, date });
  }
  return out;
}

const QSTOP = new Set('a an the do does did how what why who when where which is are was were can could should would of in on at to for and or with about me my you your it its this that there'.split(' '));
const words = (q: string) => (q.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []).filter((w) => !QSTOP.has(w));
/** keep only results that mention at least one real word of the question: the free search feed is noisy for chatty questions */
const relevant = (q: string, i: { title: string; summary: string }) => { const w = words(q); if (!w.length) return true; const t = (i.title + ' ' + i.summary).toLowerCase(); return w.some((x) => t.includes(x)); };

/**
 * Search with no key and no sign-in: Bing's RSS output (keywords work best; chatty questions are trimmed to their keywords),
 * merged with Wikipedia's own search when the engine gives little. DuckDuckGo, Brave and the others answer bots with a CAPTCHA
 * or a block, which is never worked around.
 */
export async function webSearch(query: string, get: Get): Promise<Synth> {
  const q = checkQuery(query);
  const kw = words(q).join(' ') || q;
  let good: Array<{ title: string; href: string; line: string }> = [];
  try {
    const r = ok(await get(`https://www.bing.com/search?format=rss&count=10&q=${encodeURIComponent(kw)}`), 'the search engine');
    good = parseFeed(text(r)).filter((i) => /^https?:/.test(i.link) && relevant(q, i)).slice(0, 7).map((i) => ({ title: i.title, href: i.link, line: i.summary }));
  } catch { /* fall through to Wikipedia */ }
  if (good.length < 3) {
    try {
      const w = json(ok(await get(`https://en.wikipedia.org/w/rest.php/v1/search/page?limit=5&q=${encodeURIComponent(kw)}`, J), 'Wikipedia'));
      for (const p of (w.pages ?? []) as any[]) good.push({ title: `${p.title} (Wikipedia)`, href: `https://en.wikipedia.org/wiki/${encodeURIComponent(String(p.key ?? p.title))}`, line: plain(String(p.excerpt ?? ''), 200) });
    } catch { /* nothing more to try */ }
  }
  if (!good.length) throw new ToolRefused('the search found nothing');
  return build(`search: ${q}`, `Search: ${q}`, good.slice(0, 9), `Results for "${q}" (open one with its number):`);
}

export async function readFeed(url: string, get: Get): Promise<Synth> {
  const r = ok(await get(url), 'that feed');
  const items = parseFeed(text(r));
  if (!items.length) throw new ToolRefused('that does not look like an RSS or Atom feed');
  const host = new URL(r.url).hostname;
  return build(`feed: ${host}`, `Feed: ${plain(tag(text(r).replace(/<(item|entry)\b[\s\S]*$/i, ''), 'title'), 80) || host}`, items.slice(0, 15).map((i) => ({ title: i.title, href: i.link, line: [i.date, i.summary].filter(Boolean).join(' · ') })), `Latest from ${host}:`);
}

export async function wikiPage(title: string, get: Get): Promise<Synth> {
  const t = checkQuery(title);
  const sum = async (k: string) => json(ok(await get(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(k.replace(/ /g, '_'))}?redirect=true`, J), 'Wikipedia'));
  let s: any;
  try { s = await sum(t); } catch {
    const w = json(ok(await get(`https://en.wikipedia.org/w/rest.php/v1/search/page?limit=1&q=${encodeURIComponent(t)}`, J), 'Wikipedia'));
    const k = w.pages?.[0]?.key; if (!k) throw new ToolRefused('Wikipedia has no page like that'); s = await sum(String(k));
  }
  if (s.type === 'disambiguation') return build(`wikipedia: ${s.title}`, `Wikipedia: ${s.title} (many meanings)`, [{ title: `${s.title} on Wikipedia`, href: s.content_urls?.desktop?.page }], plain(String(s.extract ?? ''), 600));
  const full = s.content_urls?.desktop?.page as string | undefined;
  return build(`wikipedia: ${s.title}`, `Wikipedia: ${plain(String(s.title), 100)}`, full ? [{ title: 'Read the whole article', href: full }] : [], `${plain(String(s.description ?? ''), 120)}\n${plain(String(s.extract ?? ''), 1500)}`);
}

const NEWS: Record<string, string> = { world: 'world', technology: 'technology', science: 'science_and_environment', health: 'health', business: 'business', politics: 'politics' };
export const API_NAMES = ['weather', 'iss', 'space', 'news', 'hn', 'quake', 'nature', 'archive'] as const;
const WMO: Record<number, string> = { 0: 'clear', 1: 'mostly clear', 2: 'partly cloudy', 3: 'overcast', 45: 'fog', 48: 'fog', 51: 'light drizzle', 53: 'drizzle', 55: 'heavy drizzle', 61: 'light rain', 63: 'rain', 65: 'heavy rain', 71: 'light snow', 73: 'snow', 75: 'heavy snow', 80: 'showers', 81: 'showers', 82: 'heavy showers', 95: 'thunderstorm', 96: 'thunderstorm with hail', 99: 'thunderstorm with hail' };

export async function apiTool(name: string, arg: string, get: Get): Promise<Synth> {
  switch (name) {
    case 'weather': {
      const place = checkQuery(arg || 'Sydney');
      const g = json(ok(await get(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&name=${encodeURIComponent(place)}`, J), 'the weather service'));
      const loc = g.results?.[0]; if (!loc) throw new ToolRefused(`I could not find a place called ${place}`);
      const w = json(ok(await get(`https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,weather_code,wind_speed_10m,precipitation&daily=temperature_2m_max,temperature_2m_min,weather_code&forecast_days=3&timezone=auto`, J), 'the weather service'));
      const c = w.current ?? {}, d = w.daily ?? {};
      const days = (d.time ?? []).map((t: string, i: number) => `${t}: ${WMO[d.weather_code?.[i]] ?? 'weather'}, ${Math.round(d.temperature_2m_min?.[i])}–${Math.round(d.temperature_2m_max?.[i])}°C`);
      return build(`weather: ${loc.name}`, `Weather in ${loc.name}, ${loc.country ?? ''}`.trim(), [], `Right now: ${WMO[c.weather_code] ?? 'weather'}, ${c.temperature_2m}°C, wind ${c.wind_speed_10m} km/h, rain ${c.precipitation} mm.\nNext days:\n${days.join('\n')}`);
    }
    case 'iss': {
      const j = json(ok(await get('http://api.open-notify.org/iss-now.json', J), 'the ISS tracker'));
      return build('iss: now', 'Where the International Space Station is', [], `The ISS is over latitude ${j.iss_position?.latitude}, longitude ${j.iss_position?.longitude} right now. It circles the Earth about every 90 minutes.`);
    }
    case 'space': {
      const j = json(ok(await get('https://api.spaceflightnewsapi.net/v4/articles/?limit=8', J), 'the space news service'));
      return build('space: news', 'Space news', (j.results ?? []).map((a: any) => ({ title: plain(String(a.title), 140), href: String(a.url), line: plain(String(a.summary ?? ''), 160) })), 'Latest space stories:');
    }
    case 'news': {
      const k = NEWS[arg.toLowerCase().trim()] ?? 'world';
      return readFeed(`https://feeds.bbci.co.uk/news/${k === 'world' ? 'world' : k}/rss.xml`, get).then((s) => ({ ...s, title: `News: ${k.replace(/_/g, ' ')}` }));
    }
    case 'hn': return readFeed('https://hnrss.org/frontpage?count=15', get).then((s) => ({ ...s, title: 'Hacker News front page' }));
    case 'quake': {
      const j = json(ok(await get('https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson', J), 'the earthquake listeners'));
      const items = ((j.features ?? []) as any[]).slice(0, 10).map((f) => ({ title: plain(String(f.properties?.title ?? 'a tremor'), 120), href: String(f.properties?.url ?? ''), line: `felt ${f.properties?.felt ?? 0} times` }));
      if (!items.length) throw new ToolRefused('the ground was quiet today');
      return build('quake: today', 'Where the ground moved today', items, 'The ground, listened to all over the world:');
    }
    case 'nature': {
      const j = json(ok(await get('https://api.inaturalist.org/v1/observations?per_page=12&order_by=created_at&quality_grade=research&photos=true&locale=en', J), 'the nature notebook'));
      const items = ((j.results ?? []) as any[]).map((o) => ({ title: plain(String(o.taxon?.preferred_common_name ?? o.taxon?.name ?? ''), 80), href: String(o.uri ?? ''), line: `seen near ${plain(String(o.place_guess ?? 'somewhere'), 80)}` })).filter((i) => i.title);
      if (!items.length) throw new ToolRefused('the nature notebook was empty');
      return build('nature: lately', 'Creatures and plants people noticed lately', items, 'Noticed this hour by strangers:');
    }
    case 'archive': {
      const q = checkQuery(arg || 'curiosities');
      const j = json(ok(await get(`https://archive.org/advancedsearch.php?q=${encodeURIComponent(`${q} AND mediatype:texts`)}&fl%5B%5D=identifier&fl%5B%5D=title&fl%5B%5D=description&rows=10&sort%5B%5D=downloads+desc&output=json`, J), 'the great attic'));
      const items = ((j.response?.docs ?? []) as any[]).map((d) => ({ title: plain(String(d.title ?? ''), 100), href: `https://archive.org/details/${encodeURIComponent(String(d.identifier))}`, line: plain(String(Array.isArray(d.description) ? d.description[0] : (d.description ?? '')), 140) })).filter((i) => i.title);
      if (!items.length) throw new ToolRefused('the great attic had nothing on that');
      return build(`archive: ${q}`, `The great attic: ${q}`, items, 'Old things kept in the attic:');
    }
    default: throw new ToolRefused(`there is no tool called ${name} (try ${API_NAMES.join(', ')})`);
  }
}
