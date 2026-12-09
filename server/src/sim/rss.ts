import type { World } from './world.js';
import { sanitizeVisitorText } from '../safety/sanitize.js';

/**
 * Optional "wider world" headlines. With RSS_URL set, the town hears a few real headlines now and then.
 * They are untrusted text: stripped of markup, length-limited, run through the visitor sanitiser (anything
 * instruction-like or rude is dropped) and only ever shown to villagers as quoted hearsay.
 */
export const MAX_HEADLINES = 5;
export const HEADLINE_MAX = 110;
const MAX_BYTES = 256 * 1024;

export interface Headlines { fetchedAt: number; items: string[] }

function decode(s: string): string {
  return s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;|&#39;|&#x27;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Math.min(0x10ffff, Number(n))))
    .replace(/&amp;/g, '&');
}

/** Pull item/entry titles out of an RSS or Atom document (deliberately tiny: no XML dependency). */
export function parseHeadlines(xml: string): string[] {
  const out: string[] = [];
  const blocks = xml.match(/<(item|entry)[\s>][\s\S]*?<\/\1>/gi) ?? [];
  for (const b of blocks) {
    const m = b.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    if (!m) continue;
    let t = decode(m[1]).replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    if (t.length > HEADLINE_MAX) t = t.slice(0, HEADLINE_MAX - 1).replace(/\s+\S*$/, '') + '…';
    const s = sanitizeVisitorText(t, { maxLen: HEADLINE_MAX + 2, minLen: 12 });
    if (!s.ok || s.stripped) continue;
    if (!out.includes(s.text)) out.push(s.text);
    if (out.length >= MAX_HEADLINES) break;
  }
  return out;
}

export function setHeadlines(w: World, items: string[]) {
  w.state.flags.headlines = { fetchedAt: w.state.tick, items: items.slice(0, MAX_HEADLINES) } satisfies Headlines;
}

export function currentHeadlines(w: World): string[] {
  return ((w.state.flags.headlines as Headlines | undefined)?.items) ?? [];
}

/** Fetch the feed (5 s timeout, 256 KB cap, http/https only). Never throws: the town simply hears nothing. */
export async function refreshHeadlines(w: World, url: string, fetchImpl: typeof fetch = fetch): Promise<number> {
  try {
    if (!/^https?:\/\//i.test(url)) return 0;
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 5000);
    try {
      const res = await fetchImpl(url, { signal: ctl.signal, headers: { accept: 'application/rss+xml, application/atom+xml, text/xml, */*', 'user-agent': 'tiny-town/1.0' } });
      if (!res.ok) return 0;
      const buf = new Uint8Array(await res.arrayBuffer());
      const items = parseHeadlines(new TextDecoder().decode(buf.slice(0, MAX_BYTES)));
      if (items.length) {
        setHeadlines(w, items);
        w.log('world', `A traveller leaves a newspaper in the cafe. Headlines from beyond the hills: “${items[0]}”`, { place: 'cafe', importance: 4 });
      }
      return items.length;
    } finally {
      clearTimeout(timer);
    }
  } catch {
    return 0;
  }
}
