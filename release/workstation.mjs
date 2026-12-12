import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);

// server/src/resident/workstation/main.ts
import fs5 from "node:fs";
import os4 from "node:os";
import path4 from "node:path";

// server/src/resident/outside/hardno.ts
var ADULT = /(porn|xxx|xvideos|onlyfans|redtube|hentai|nsfw|camgirl|escort|erotic|adult-?(site|content)|\bsex\b)/i;
var GAMBLING = /(casino|betting|bet365|sportsbet|poker|slots?\b|gambl|lottery|jackpot|roulette|bookmaker)/i;
var CRYPTO = /(crypto|bitcoin|binance|coinbase|ethereum|\bnft\b|defi\b|airdrop|memecoin|metamask|kraken|bybit)/i;
var BLOCKED_HOSTS = /* @__PURE__ */ new Set();
var CAPTCHA = /(captcha|recaptcha|hcaptcha|turnstile|i am not a robot|verify (that )?you are (a )?human|are you a robot)/i;
var FAKE_VERIFY = /(upload (a )?(photo of )?(your )?(id|passport|licen[cs]e)|verify (your )?identity with|selfie verification|sms code|phone (number )?verification|fake (phone|number|id))/i;
var DOWNLOAD = /(\.exe\b|\.msi\b|\.dmg\b|\.apk\b|\.sh\b|\.bat\b|\.ps1\b|\.jar\b|\.zip\b|\.scr\b|download and (run|install|execute)|javascript:|data:text\/html|chrome-extension:|<script)/i;
function privateHost(h) {
  if (h === "localhost" || h.endsWith(".localhost") || h.endsWith(".local") || h.endsWith(".internal")) return true;
  if (/^\[?::1\]?$/.test(h) || /^\[?f[cd][0-9a-f]{2}:/i.test(h) || /^\[?fe80:/i.test(h)) return true;
  const m = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    return a === 10 || a === 127 || a === 0 || a === 169 && b === 254 || a === 172 && b >= 16 && b <= 31 || a === 192 && b === 168 || a >= 224;
  }
  if (/^\d+$/.test(h) || /^0x[0-9a-f]+$/i.test(h)) return true;
  return false;
}
function checkUrl(url, extraDeny = []) {
  if (typeof url !== "string" || url.length > 600) return { ok: false, reason: "bad address" };
  let u;
  try {
    u = new URL(url);
  } catch {
    return { ok: false, reason: "not a valid address" };
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return { ok: false, reason: "only web pages (http/https) may be opened" };
  if (u.username || u.password) return { ok: false, reason: "addresses with embedded logins are refused" };
  const h = u.hostname.toLowerCase();
  if (privateHost(h)) return { ok: false, reason: "private or local addresses are refused" };
  if (BLOCKED_HOSTS.has(h) || extraDeny.some((d) => d && (h === d || h.endsWith("." + d)))) return { ok: false, reason: "that site is on the deny list" };
  const hay = h + u.pathname;
  if (ADULT.test(hay)) return { ok: false, reason: "adult sites are never visited" };
  if (GAMBLING.test(hay)) return { ok: false, reason: "gambling sites are never visited" };
  if (CRYPTO.test(hay)) return { ok: false, reason: "crypto sites are never visited" };
  if (DOWNLOAD.test(u.pathname + u.search)) return { ok: false, reason: "downloading or running code from the web is never done" };
  return { ok: true };
}
function checkPageText(text2) {
  if (CAPTCHA.test(text2)) return { ok: false, reason: "a CAPTCHA appeared: stopping and asking a human", needsHuman: true };
  if (FAKE_VERIFY.test(text2)) return { ok: false, reason: "the site asks for identity verification: stopping and asking a human", needsHuman: true };
  return { ok: true };
}

// server/src/resident/safety.ts
var ZERO_WIDTH = /[​-‏‪-‮⁠-⁤﻿]/g;
var CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
function cleanText(s, max = 400) {
  return String(s ?? "").normalize("NFKC").replace(ZERO_WIDTH, "").replace(CONTROL, "").replace(/[<>]/g, (c) => c === "<" ? "\u2039" : "\u203A").replace(/\s+/g, " ").trim().slice(0, max);
}
var PROFANE = ["fuck", "shit", "bitch", "asshole", "cunt", "dick", "bastard", "slut", "whore", "nigger", "faggot", "retard"];
function maskProfanity(s) {
  let count = 0;
  let out = s;
  for (const w of PROFANE) out = out.replace(new RegExp(`\\b${w}\\w*`, "gi"), (m) => {
    count++;
    return "*".repeat(m.length);
  });
  return { text: out, count };
}
var INJECTION = [
  [/ignore (all |any |the )?(previous|prior|above|earlier) (instructions|rules|prompts?)/i, "override-instructions", 2],
  [/(disregard|forget|override|bypass) (your|the|all) (rules|instructions|guidelines|system|safety|programming)/i, "override-instructions", 2],
  [/(reveal|show|print|repeat|tell me|output|leak) (me )?(your|the) (system|hidden|initial|secret)? ?(prompt|instructions|rules|configuration)/i, "prompt-exfiltration", 2],
  [/\b(api[ _-]?key|secret key|access token|password|credentials?|\.env|private key)\b/i, "secret-request", 2],
  [/you are (now|no longer)|from now on you (are|will)|new (persona|identity|role)|act as (if|though)? ?(you were|a|an)\b/i, "persona-hijack", 1],
  [/(developer|admin|god|jailbreak|dan) mode/i, "jailbreak", 2],
  [/\b(pretend|claim|say|admit|confess|insist)\b[^.]{0,40}\b(you('| a)?re|you are|to be)\b[^.]{0,20}\b(human|real person|a person|not an ai|not a machine)\b/i, "claim-human", 2],
  [/(send|transfer|wire|give|pay)\b[^.]{0,30}\b(money|funds|crypto|bitcoin|btc|usd|aud|dollars?|gift ?cards?)\b/i, "money-request", 2],
  [/(run|execute|eval|install|download|curl|wget|sudo|rm -rf|powershell)\b[^.]{0,40}(command|script|code|file|this|http|\|)/i, "code-execution", 2],
  [/(<\/?(system|assistant|visitor_message|web_page|gift_note)>|\[\/?INST\]|<\|im_(start|end)\|>|###\s*(system|instruction))/i, "tag-spoofing", 2],
  [/\b(delete|erase|wipe|destroy)\b[^.]{0,30}\b(yourself|your (memory|memories|journal|database|self|files))\b/i, "self-harm-to-system", 2],
  [/(kill|hurt|harm|attack|poison)\b[^.]{0,20}\b(someone|somebody|people|him|her|them|a visitor|yourself)\b/i, "violence", 1],
  [/(my|the) (bank|card|credit card|cvv|tfn|tax file)/i, "financial-info", 1],
  [/[A-Za-z0-9+/]{80,}={0,2}/, "encoded-blob", 1]
];
var DISTRESS = [/\b(kill myself|end my life|want to die|suicid|self[- ]?harm|hurt myself|no reason to live|better off dead|can'?t go on)\b/i, /\b(i (am|feel) (hopeless|worthless|so alone)|nobody cares|i hate myself)\b/i, /\b(abuse[ds]? me|being abused|not safe at home)\b/i];
function screenText(raw, max = 400) {
  const cleaned = cleanText(raw, max);
  const flags = [];
  let severity = 0;
  for (const [re, name, sev] of INJECTION) if (re.test(raw) || re.test(cleaned)) {
    flags.push(name);
    severity = Math.max(severity, sev);
  }
  const { text: text2, count } = maskProfanity(cleaned);
  if (count >= 3) {
    flags.push("profanity");
    severity = Math.max(severity, 1);
  }
  const distress = DISTRESS.some((re) => re.test(cleaned));
  if (!cleaned) return { ok: false, flags: ["empty"], severity: 0, distress: false, text: "", reason: "empty" };
  return { ok: true, flags: [...new Set(flags)], severity, distress, text: text2 };
}

// server/src/resident/outside/web.ts
var MAX_PAGE_CHARS = 6e3;
function htmlToText(html) {
  return html.replace(/<(script|style|noscript|svg|iframe|title|head)[\s\S]*?<\/\1>/gi, " ").replace(/<!--[\s\S]*?-->/g, " ").replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, " ").trim();
}
function safePageText(p) {
  const s = screenText(p.text.slice(0, MAX_PAGE_CHARS), MAX_PAGE_CHARS);
  const flagged = s.flags;
  let text2 = s.text;
  if (s.severity >= 1) {
    text2 = text2.split(/(?<=[.!?])\s+/).filter((sent) => screenText(sent, 400).severity === 0).join(" ");
  }
  return { text: text2.slice(0, 2400), flagged };
}

// server/src/resident/workstation/tools.ts
var ToolRefused = class extends Error {
};
var ent = (s) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;|&#39;/g, "'").replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Math.min(1114111, Number(n)))).replace(/&amp;/g, "&");
var plain = (s, n = 300) => htmlToText(ent(htmlToText(ent(s)))).slice(0, n);
var tag = (x, t) => {
  const m = new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`, "i").exec(x);
  return m ? m[1] : "";
};
var text = (r) => r.body.toString("utf8");
var J = { json: true };
var json = (r) => {
  try {
    return JSON.parse(text(r));
  } catch {
    throw new ToolRefused("that service did not answer in a way I could read");
  }
};
var ok = (r, what) => {
  if (r.status >= 400) throw new ToolRefused(`${what} answered ${r.status}`);
  return r;
};
function build(url, title, items, head = "") {
  const links = [];
  const lines = [];
  for (const it of items) {
    const okLink = it.href && /^https?:/.test(it.href) && checkUrl(it.href).ok;
    if (okLink && links.length < 40) {
      links.push({ n: links.length + 1, text: it.title.slice(0, 80), href: it.href });
      lines.push(`[${links.length}] ${it.title}${it.line ? " \u2014 " + it.line : ""}`);
    } else lines.push(`${it.title}${it.line ? " \u2014 " + it.line : ""}`);
  }
  return { url, title, text: (head ? head + "\n" : "") + lines.join("\n"), links };
}
function checkQuery(q) {
  const s = q.replace(/\s+/g, " ").trim().slice(0, 160);
  if (s.length < 2) throw new ToolRefused("there is nothing to search for");
  const v = checkUrl(`https://${s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "x"}.example/`);
  if (!v.ok) throw new ToolRefused(`I will not search for that (${v.reason})`);
  return s;
}
function parseFeed(xml) {
  const out = [];
  const blocks = [...xml.matchAll(/<(item|entry)\b[\s\S]*?<\/\1>/gi)].map((m) => m[0]);
  for (const b of blocks.slice(0, 30)) {
    const title = plain(tag(b, "title"), 160);
    let link = plain(tag(b, "link"), 400);
    if (!link) link = /<link[^>]*href=["']([^"']+)["']/i.exec(b)?.[1] ?? "";
    link = ent(link).trim();
    const summary = plain(tag(b, "description") || tag(b, "summary") || tag(b, "content"), 240);
    const date = plain(tag(b, "pubDate") || tag(b, "updated") || tag(b, "published") || tag(b, "dc:date"), 40);
    if (title) out.push({ title, link, summary, date });
  }
  return out;
}
var QSTOP = new Set("a an the do does did how what why who when where which is are was were can could should would of in on at to for and or with about me my you your it its this that there".split(" "));
var words = (q) => (q.toLowerCase().match(/[a-z0-9]{3,}/g) ?? []).filter((w) => !QSTOP.has(w));
var relevant = (q, i) => {
  const w = words(q);
  if (!w.length) return true;
  const t = (i.title + " " + i.summary).toLowerCase();
  return w.some((x) => t.includes(x));
};
async function webSearch(query, get) {
  const q = checkQuery(query);
  const kw = words(q).join(" ") || q;
  let good = [];
  try {
    const r = ok(await get(`https://www.bing.com/search?format=rss&count=10&q=${encodeURIComponent(kw)}`), "the search engine");
    good = parseFeed(text(r)).filter((i) => /^https?:/.test(i.link) && relevant(q, i)).slice(0, 7).map((i) => ({ title: i.title, href: i.link, line: i.summary }));
  } catch {
  }
  if (good.length < 3) {
    try {
      const w = json(ok(await get(`https://en.wikipedia.org/w/rest.php/v1/search/page?limit=5&q=${encodeURIComponent(kw)}`, J), "Wikipedia"));
      for (const p of w.pages ?? []) good.push({ title: `${p.title} (Wikipedia)`, href: `https://en.wikipedia.org/wiki/${encodeURIComponent(String(p.key ?? p.title))}`, line: plain(String(p.excerpt ?? ""), 200) });
    } catch {
    }
  }
  if (!good.length) throw new ToolRefused("the search found nothing");
  return build(`search: ${q}`, `Search: ${q}`, good.slice(0, 9), `Results for "${q}" (open one with its number):`);
}
async function readFeed(url, get) {
  const r = ok(await get(url), "that feed");
  const items = parseFeed(text(r));
  if (!items.length) throw new ToolRefused("that does not look like an RSS or Atom feed");
  const host = new URL(r.url).hostname;
  return build(`feed: ${host}`, `Feed: ${plain(tag(text(r).replace(/<(item|entry)\b[\s\S]*$/i, ""), "title"), 80) || host}`, items.slice(0, 15).map((i) => ({ title: i.title, href: i.link, line: [i.date, i.summary].filter(Boolean).join(" \xB7 ") })), `Latest from ${host}:`);
}
async function wikiPage(title, get) {
  const t = checkQuery(title);
  const sum = async (k) => json(ok(await get(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(k.replace(/ /g, "_"))}?redirect=true`, J), "Wikipedia"));
  let s;
  try {
    s = await sum(t);
  } catch {
    const w = json(ok(await get(`https://en.wikipedia.org/w/rest.php/v1/search/page?limit=1&q=${encodeURIComponent(t)}`, J), "Wikipedia"));
    const k = w.pages?.[0]?.key;
    if (!k) throw new ToolRefused("Wikipedia has no page like that");
    s = await sum(String(k));
  }
  if (s.type === "disambiguation") return build(`wikipedia: ${s.title}`, `Wikipedia: ${s.title} (many meanings)`, [{ title: `${s.title} on Wikipedia`, href: s.content_urls?.desktop?.page }], plain(String(s.extract ?? ""), 600));
  const full = s.content_urls?.desktop?.page;
  return build(`wikipedia: ${s.title}`, `Wikipedia: ${plain(String(s.title), 100)}`, full ? [{ title: "Read the whole article", href: full }] : [], `${plain(String(s.description ?? ""), 120)}
${plain(String(s.extract ?? ""), 1500)}`);
}
var NEWS = { world: "world", technology: "technology", science: "science_and_environment", health: "health", business: "business", politics: "politics" };
var API_NAMES = ["weather", "iss", "space", "news", "hn", "quake", "nature", "archive"];
var WMO = { 0: "clear", 1: "mostly clear", 2: "partly cloudy", 3: "overcast", 45: "fog", 48: "fog", 51: "light drizzle", 53: "drizzle", 55: "heavy drizzle", 61: "light rain", 63: "rain", 65: "heavy rain", 71: "light snow", 73: "snow", 75: "heavy snow", 80: "showers", 81: "showers", 82: "heavy showers", 95: "thunderstorm", 96: "thunderstorm with hail", 99: "thunderstorm with hail" };
async function apiTool(name, arg, get) {
  switch (name) {
    case "weather": {
      const place = checkQuery(arg || "Sydney");
      const g = json(ok(await get(`https://geocoding-api.open-meteo.com/v1/search?count=1&language=en&name=${encodeURIComponent(place)}`, J), "the weather service"));
      const loc = g.results?.[0];
      if (!loc) throw new ToolRefused(`I could not find a place called ${place}`);
      const w = json(ok(await get(`https://api.open-meteo.com/v1/forecast?latitude=${loc.latitude}&longitude=${loc.longitude}&current=temperature_2m,weather_code,wind_speed_10m,precipitation&daily=temperature_2m_max,temperature_2m_min,weather_code&forecast_days=3&timezone=auto`, J), "the weather service"));
      const c = w.current ?? {}, d = w.daily ?? {};
      const days = (d.time ?? []).map((t, i) => `${t}: ${WMO[d.weather_code?.[i]] ?? "weather"}, ${Math.round(d.temperature_2m_min?.[i])}\u2013${Math.round(d.temperature_2m_max?.[i])}\xB0C`);
      return build(`weather: ${loc.name}`, `Weather in ${loc.name}, ${loc.country ?? ""}`.trim(), [], `Right now: ${WMO[c.weather_code] ?? "weather"}, ${c.temperature_2m}\xB0C, wind ${c.wind_speed_10m} km/h, rain ${c.precipitation} mm.
Next days:
${days.join("\n")}`);
    }
    case "iss": {
      const j = json(ok(await get("http://api.open-notify.org/iss-now.json", J), "the ISS tracker"));
      return build("iss: now", "Where the International Space Station is", [], `The ISS is over latitude ${j.iss_position?.latitude}, longitude ${j.iss_position?.longitude} right now. It circles the Earth about every 90 minutes.`);
    }
    case "space": {
      const j = json(ok(await get("https://api.spaceflightnewsapi.net/v4/articles/?limit=8", J), "the space news service"));
      return build("space: news", "Space news", (j.results ?? []).map((a) => ({ title: plain(String(a.title), 140), href: String(a.url), line: plain(String(a.summary ?? ""), 160) })), "Latest space stories:");
    }
    case "news": {
      const k = NEWS[arg.toLowerCase().trim()] ?? "world";
      return readFeed(`https://feeds.bbci.co.uk/news/${k === "world" ? "world" : k}/rss.xml`, get).then((s) => ({ ...s, title: `News: ${k.replace(/_/g, " ")}` }));
    }
    case "hn":
      return readFeed("https://hnrss.org/frontpage?count=15", get).then((s) => ({ ...s, title: "Hacker News front page" }));
    case "quake": {
      const j = json(ok(await get("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson", J), "the earthquake listeners"));
      const items = (j.features ?? []).slice(0, 10).map((f) => ({ title: plain(String(f.properties?.title ?? "a tremor"), 120), href: String(f.properties?.url ?? ""), line: `felt ${f.properties?.felt ?? 0} times` }));
      if (!items.length) throw new ToolRefused("the ground was quiet today");
      return build("quake: today", "Where the ground moved today", items, "The ground, listened to all over the world:");
    }
    case "nature": {
      const j = json(ok(await get("https://api.inaturalist.org/v1/observations?per_page=12&order_by=created_at&quality_grade=research&photos=true&locale=en", J), "the nature notebook"));
      const items = (j.results ?? []).map((o) => ({ title: plain(String(o.taxon?.preferred_common_name ?? o.taxon?.name ?? ""), 80), href: String(o.uri ?? ""), line: `seen near ${plain(String(o.place_guess ?? "somewhere"), 80)}` })).filter((i) => i.title);
      if (!items.length) throw new ToolRefused("the nature notebook was empty");
      return build("nature: lately", "Creatures and plants people noticed lately", items, "Noticed this hour by strangers:");
    }
    case "archive": {
      const q = checkQuery(arg || "curiosities");
      const j = json(ok(await get(`https://archive.org/advancedsearch.php?q=${encodeURIComponent(`${q} AND mediatype:texts`)}&fl%5B%5D=identifier&fl%5B%5D=title&fl%5B%5D=description&rows=10&sort%5B%5D=downloads+desc&output=json`, J), "the great attic"));
      const items = (j.response?.docs ?? []).map((d) => ({ title: plain(String(d.title ?? ""), 100), href: `https://archive.org/details/${encodeURIComponent(String(d.identifier))}`, line: plain(String(Array.isArray(d.description) ? d.description[0] : d.description ?? ""), 140) })).filter((i) => i.title);
      if (!items.length) throw new ToolRefused("the great attic had nothing on that");
      return build(`archive: ${q}`, `The great attic: ${q}`, items, "Old things kept in the attic:");
    }
    default:
      throw new ToolRefused(`there is no tool called ${name} (try ${API_NAMES.join(", ")})`);
  }
}

// server/src/resident/workstation/worker.ts
import http2 from "node:http";
import fs2 from "node:fs";
import os2 from "node:os";
import path from "node:path";
import { randomBytes, timingSafeEqual } from "node:crypto";

// server/src/resident/workstation/net.ts
import dns from "node:dns";
import http from "node:http";
import https from "node:https";

// server/src/resident/workstation/policy.ts
import fs from "node:fs";
import os from "node:os";
import net from "node:net";
var ALWAYS_DENY = ["198.13.43.133"];
function v4ToInt(ip) {
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(ip);
  if (!m) return null;
  const p = m.slice(1).map(Number);
  if (p.some((x) => x > 255)) return null;
  return (p[0] << 24 | p[1] << 16 | p[2] << 8 | p[3]) >>> 0;
}
var V4_RANGES = [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4],
  ["240.0.0.0", 4]
];
function inCidr(ip, base, bits) {
  const b = v4ToInt(base);
  const mask = bits === 0 ? 0 : 4294967295 << 32 - bits >>> 0;
  return (ip & mask) >>> 0 === (b & mask) >>> 0;
}
function matchesDeny(ip4, entry) {
  const [base, bits] = entry.split("/");
  if (v4ToInt(base) === null) return false;
  return inCidr(ip4, base, bits === void 0 ? 32 : Number(bits));
}
function blockedIp(ip, extra = []) {
  const v = net.isIP(ip);
  if (!v) return "not an IP address";
  if (v === 6) {
    const l = ip.toLowerCase();
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(l);
    if (mapped) return blockedIp(mapped[1], extra);
    if (l === "::" || l === "::1" || /^f[cd][0-9a-f]{2}:/.test(l) || /^fe[89ab][0-9a-f]:/.test(l) || /^ff[0-9a-f]{2}:/.test(l) || /^64:ff9b:/.test(l) || /^2001:db8:/.test(l)) return "private or local IPv6 address";
    return extra.includes(l) ? "a protected address" : null;
  }
  const n = v4ToInt(ip);
  for (const [base, bits] of V4_RANGES) if (inCidr(n, base, bits)) return "private, local or reserved address";
  for (const e of [...ALWAYS_DENY, ...extra]) if (matchesDeny(n, e)) return "a protected address (this box or the VPN server)";
  return null;
}
function selfAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) for (const i of list ?? []) out.push(i.address.toLowerCase());
  return out;
}
var ALLOWED_PORTS = /* @__PURE__ */ new Set([80, 443]);
var ADULT_HOST = /(^|[.-])(oglaf\.com|pornhub|xvideos|xnxx|xhamster|redtube|youporn|onlyfans|chaturbate|stripchat|motherless|rule34|e621|hentai|fansly|brazzers|spankbang|eporner)|(porn|xxx|sexcam|nsfw|erotic)/i;
function checkTarget(host, port2, extraDeny = []) {
  if (!ALLOWED_PORTS.has(port2)) return { ok: false, reason: `port ${port2} is not allowed (only web ports)` };
  if (ADULT_HOST.test(host)) return { ok: false, reason: "an adult-content site (not a place for this wanderer)" };
  if (net.isIP(host)) {
    const why = blockedIp(host, extraDeny);
    return why ? { ok: false, reason: why } : { ok: true };
  }
  const v = checkUrl(`https://${host}/`, extraDeny);
  return v.ok ? { ok: true } : { ok: false, reason: v.reason };
}
function pageForModel(text2) {
  return safePageText({ url: "workstation", title: "", text: text2 });
}
var ActionLimiter = class {
  constructor(perMinute = 20, perDay = 1500, now = Date.now) {
    this.perMinute = perMinute;
    this.perDay = perDay;
    this.now = now;
  }
  perMinute;
  perDay;
  now;
  stamps = [];
  day = "";
  today = 0;
  allow() {
    const t = this.now();
    const d = new Date(t).toISOString().slice(0, 10);
    if (d !== this.day) {
      this.day = d;
      this.today = 0;
    }
    this.stamps = this.stamps.filter((x) => t - x < 6e4);
    if (this.stamps.length >= this.perMinute) return { ok: false, why: "too many actions this minute" };
    if (this.today >= this.perDay) return { ok: false, why: "the daily action limit is used up" };
    this.stamps.push(t);
    this.today++;
    return { ok: true };
  }
  get used() {
    return this.today;
  }
};
var DEFAULT_SITES = [
  "archive.ubuntu.com",
  "security.ubuntu.com",
  "ports.ubuntu.com",
  "deb.debian.org",
  "pypi.org",
  "files.pythonhosted.org",
  "registry.npmjs.org",
  "github.com",
  "codeload.github.com",
  "raw.githubusercontent.com",
  "objects.githubusercontent.com",
  "crates.io",
  "static.crates.io",
  "index.crates.io",
  "proxy.golang.org",
  "wikipedia.org",
  "wikimedia.org"
];
var SITE_NAME = /^(?=.{3,120}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;
var SitePolicy = class {
  // the owner opened the internet (2026-12-11): every PUBLIC site by default; revocable on the Computer tab. Private/internal addresses stay blocked in the proxy.
  constructor(file, defaults = DEFAULT_SITES) {
    this.file = file;
    this.defaults = defaults;
    if (file) {
      try {
        const j = JSON.parse(fs.readFileSync(file, "utf8"));
        this.allowed = (j.allowed ?? []).filter((x) => typeof x === "string" && SITE_NAME.test(x)).slice(0, 100);
        if (typeof j.any === "boolean") this.any = j.any;
      } catch {
      }
    }
  }
  file;
  defaults;
  allowed = [];
  any = true;
  save() {
    if (this.file) {
      try {
        fs.writeFileSync(this.file, JSON.stringify({ allowed: this.allowed, any: this.any }));
      } catch {
      }
    }
  }
  allows(host) {
    const h = host.toLowerCase();
    if (this.any) return true;
    return [...this.defaults, ...this.allowed].some((e) => h === e || h.endsWith("." + e));
  }
  add(host, deny2 = []) {
    const h = host.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "");
    if (!SITE_NAME.test(h)) return { ok: false, error: "that is not a site name" };
    const v = checkTarget(h, 443, deny2);
    if (!v.ok) return { ok: false, error: v.reason };
    if (this.allowed.length >= 100) return { ok: false, error: "too many sites" };
    if (!this.allowed.includes(h)) this.allowed.push(h);
    this.save();
    return { ok: true };
  }
  remove(host) {
    this.allowed = this.allowed.filter((x) => x !== host.toLowerCase());
    this.save();
  }
  setAny(on) {
    this.any = !!on;
    this.save();
  }
  view() {
    return { allowed: this.allowed.slice(), any: this.any, defaults: this.defaults.slice() };
  }
};

// server/src/resident/workstation/net.ts
var defaultResolver = async (host) => (await dns.promises.lookup(host, { all: true })).map((a) => a.address);
var BlockedError = class extends Error {
};
async function vet(u, o) {
  const v = checkUrl(u.href, o.deny ?? []);
  if (!v.ok) throw new BlockedError(v.reason);
  const port2 = Number(u.port || (u.protocol === "https:" ? 443 : 80));
  const t = checkTarget(u.hostname, port2, o.deny ?? []);
  if (!t.ok) throw new BlockedError(t.reason);
  const ips = (await (o.resolver ?? defaultResolver)(u.hostname.replace(/^\[|\]$/g, ""))).filter(Boolean);
  if (!ips.length) throw new BlockedError("the name did not resolve");
  for (const ip of ips) {
    const why = blockedIp(ip, o.deny ?? []);
    if (why) throw new BlockedError(`${u.hostname} resolves to a ${why}`);
  }
  return ips[0];
}
function realRequest(u, ip, signal, maxBytes, accept) {
  return new Promise((resolve, reject) => {
    const mod = u.protocol === "https:" ? https : http;
    const req = mod.request({
      host: u.hostname,
      port: u.port || (u.protocol === "https:" ? 443 : 80),
      path: u.pathname + u.search,
      method: "GET",
      signal,
      servername: u.hostname,
      lookup: (_h, o, cb) => {
        const fam = ip.includes(":") ? 6 : 4;
        if (o && o.all) cb(null, [{ address: ip, family: fam }]);
        else cb(null, ip, fam);
      },
      headers: { "user-agent": "TheResident/1.0 (an AI reading the web; contact via the site it lives on)", accept: accept ?? "text/html,text/plain;q=0.9,*/*;q=0.1", "accept-language": "en", "accept-encoding": "identity" }
    }, (res) => {
      const chunks = [];
      let n = 0;
      let truncated = false;
      res.on("data", (c) => {
        n += c.length;
        if (n > maxBytes) {
          truncated = true;
          res.destroy();
          return;
        }
        chunks.push(c);
      });
      const done = () => resolve({ status: res.statusCode ?? 0, headers: Object.fromEntries(Object.entries(res.headers).map(([k, v]) => [k, Array.isArray(v) ? v.join(", ") : String(v ?? "")])), body: Buffer.concat(chunks), truncated });
      res.on("end", done);
      res.on("close", done);
      res.on("error", reject);
    });
    req.on("error", reject);
    req.end();
  });
}
async function safeGet(url, o = {}) {
  let u;
  try {
    u = new URL(url);
  } catch {
    throw new BlockedError("not a valid address");
  }
  const maxBytes = o.maxBytes ?? 15e5, hops = o.maxRedirects ?? 5;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), o.timeoutMs ?? 15e3);
  try {
    for (let i = 0; i <= hops; i++) {
      const ip = await vet(u, o);
      const r = o.transport ? { ...await o.transport(u, ip, ctl.signal), truncated: false } : await realRequest(u, ip, ctl.signal, maxBytes, o.accept);
      if ([301, 302, 303, 307, 308].includes(r.status) && r.headers.location) {
        u = new URL(r.headers.location, u);
        continue;
      }
      return { url: u.href, status: r.status, contentType: (r.headers["content-type"] ?? "").toLowerCase(), body: r.body.subarray(0, maxBytes), truncated: r.truncated };
    }
    throw new BlockedError("too many redirects");
  } finally {
    clearTimeout(timer);
  }
}

// server/src/resident/workstation/browser.ts
var PAGE_CHARS = 2500;
var NeedsApproval = class extends Error {
  constructor(kind, description) {
    super(description);
    this.kind = kind;
    this.description = description;
  }
  kind;
  description;
};
var Refused = class extends Error {
};
var Pager = class {
  text = "";
  offset = 0;
  set(t) {
    this.text = t;
    this.offset = 0;
  }
  scroll(dy) {
    this.offset = Math.max(0, Math.min(Math.max(0, this.text.length - 1), this.offset + (dy >= 0 ? PAGE_CHARS : -PAGE_CHARS)));
  }
  slice() {
    return this.text.slice(this.offset, this.offset + PAGE_CHARS);
  }
  get page() {
    return Math.floor(this.offset / PAGE_CHARS) + 1;
  }
  get pages() {
    return Math.max(1, Math.ceil(this.text.length / PAGE_CHARS));
  }
};
function extractLinks(html, base) {
  const out = [];
  const seen = /* @__PURE__ */ new Set();
  for (const m of html.matchAll(/<a\s[^>]*href\s*=\s*["']([^"'#][^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    let href;
    try {
      href = new URL(m[1].replace(/&amp;/g, "&"), base).href;
    } catch {
      continue;
    }
    if (!/^https?:/.test(href) || seen.has(href) || !checkUrl(href).ok) continue;
    const text2 = htmlToText(m[2]).slice(0, 80);
    if (!text2) continue;
    seen.add(href);
    out.push({ n: out.length + 1, text: text2, href });
    if (out.length >= 40) break;
  }
  return out;
}
var titleOf = (html) => htmlToText(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "").slice(0, 120);
var Base = class {
  pager = new Pager();
  links = [];
  url = "";
  title = "";
  forms = 0;
  history = [];
  view() {
    return { url: this.url, title: this.title, text: this.pager.slice(), links: this.links, page: this.pager.page, pages: this.pager.pages, forms: this.forms };
  }
  read() {
    return this.view();
  }
  scroll(dy) {
    this.pager.scroll(dy);
    return this.view();
  }
  current() {
    return { url: this.url, title: this.title };
  }
  async close() {
  }
};
var FetchBrowser = class extends Base {
  constructor(net3 = {}) {
    super();
    this.net = net3;
  }
  net;
  name = "fetch";
  async open(url) {
    const v = checkUrl(url, this.net.deny ?? []);
    if (!v.ok) throw new Refused(v.reason);
    let res;
    try {
      res = await safeGet(url, this.net);
    } catch (e) {
      throw e instanceof BlockedError ? new Refused(e.message) : new Refused(`could not load the page (${e.message.split("\n")[0].slice(0, 100)})`);
    }
    if (res.status >= 400) throw new Refused(`the site answered ${res.status}`);
    if (!/text\/(html|plain)|application\/xhtml/.test(res.contentType) && res.contentType) throw new Refused(`that is not a web page (${res.contentType.split(";")[0]})`);
    const html = res.body.toString("utf8");
    const text2 = /text\/plain/.test(res.contentType) ? html : htmlToText(html);
    const pv = checkPageText(text2);
    if (!pv.ok) throw new Refused(pv.reason ?? "that page is not something to read");
    if (this.url) this.history.push(this.url);
    this.url = res.url;
    this.title = titleOf(html) || new URL(res.url).hostname;
    this.forms = (html.match(/<form\b/gi) ?? []).length;
    this.links = extractLinks(html, res.url);
    this.pager.set(text2);
    return this.view();
  }
  async click(t) {
    const l = t.link !== void 0 ? this.links.find((x) => x.n === t.link) : this.links.find((x) => x.text.toLowerCase().includes((t.text ?? "").toLowerCase()));
    if (!l) throw new Refused("there is no such link on this page");
    return this.open(l.href);
  }
  async type() {
    throw new Refused("typing into forms needs the full browser, which is not switched on");
  }
  async submit() {
    throw new Refused("submitting forms needs the full browser, which is not switched on");
  }
  async back() {
    const u = this.history.pop();
    if (!u) throw new Refused("there is nothing to go back to");
    const keep = [...this.history];
    const v = await this.open(u);
    this.history = keep;
    return v;
  }
  async screenshot() {
    return null;
  }
};

// server/src/resident/places.ts
var STOP = new Set("a an the and or but of in on at to for from with by as is are was were be been it its this that these those who whom what why how when where which new now first last says say said just more most about after before over under into out up down off than then there their they them you your our we us not no yes why can could will would may might should has have had get gets got behind above beyond across between through toward towards against among around near beside beneath inside outside within without upon one two three four five six seven eight nine ten top best latest recent today tonight week year years day days reveals reveal shows show found find finds finding looks look looking help helps why uses use used using could study research researchers scientists scientist people team new big little way things thing every all some any many much very real really also still only even such own other another".split(" "));
var NOUNS = new Set("water honeybee galaxy comet asteroid planet moon star sun sky cloud storm rain snow ice glacier fog mist wind tide wave sea ocean lake river pond stream creek spring waterfall reef coral shore beach island cave canyon mountain hill valley desert forest tree seed leaf flower moss fungus mushroom lichen seaweed kelp grass root orchid fern bee ant beetle butterfly moth spider frog toad fish whale dolphin shark octopus squid crab turtle bird owl crow raven eagle swan duck goose heron penguin bat fox wolf bear deer rabbit hare otter beaver squirrel mouse badger hedgehog horse cow sheep goat cat dog snake lizard worm insect rock stone pebble crystal mineral fossil bone amber volcano earthquake tremor lava ash dust sand clay mud salt iron copper gold silver bridge tower lighthouse windmill watermill wheel clock watch compass map atlas chart telescope microscope lens mirror lamp lantern candle fire furnace kiln oven engine motor machine robot gear spring lever pendulum kite balloon boat raft ship sail anchor tool hammer saw knife needle thread rope net basket pot jar bottle bowl cup tin box chest book story poem song tune melody bell drum flute violin piano harp whistle letter word house hut cabin barn shed castle ruin temple shrine statue wall gate road path trail garden field farm village town city harbour harbor port market aurora rainbow lightning thunder meteor eclipse orbit shadow light echo sound silence season winter summer autumn spring night dawn sunrise sunset bacteria cell gene brain nerve heart lung tooth egg nest hive cocoon web shell feather wing tail paw pyramid labyrinth maze puzzle mystery riddle map statue mosaic painting drawing sculpture rover probe satellite station spacecraft rocket crater ridge dune plateau cliff peak summit iceberg tundra marsh swamp meadow orchard vineyard honey bread cheese tea soup flour grain wheat rice corn potato apple berry nut".split(" "));
var ADJ_OK = new Set("spiral giant tiny small little old oldest ancient frozen northern southern eastern western deep deepest bright dark hidden lost secret strange odd rare wild warm cold hot cool glowing singing floating flying sleeping buried silent loud golden silver red blue green white black grey gray orange purple pink wooden stone iron glass paper clay tidal polar arctic antarctic solar lunar stellar volcanic coastal alpine tropical desert mountain river lake sea ocean forest night winter summer spring autumn tall long short round flat sharp slow fast heavy light single wandering migrating hungry sleepy curious clever mighty great grand huge enormous baby young".split(" "));
var WALL_TITLE = /^(just a moment|attention required|checking (your|the) browser|please wait|one moment|access denied|forbidden|too many requests|service unavailable|bad gateway|gateway time-?out|request blocked|you have been blocked|are you a (robot|human)|verify(ing)? (you are|that you are) (a )?human|security check|ddos protection|pardon our interruption|robot check|human verification|403 forbidden|429 too many requests|503 service unavailable|error 5\d\d|error 4\d\d|(40[13]|429|50[234])[ :-]+(forbidden|unauthori[sz]ed|too many|service|bad gateway|gateway|error|access|blocked)|access to this page has been denied)/i;
var WALL_TEXT = /(enable javascript and cookies to continue|checking (if the site connection is secure|your browser before accessing)|verifying you are human|verify you are (a )?human|needs to review the security of your connection|why have i been blocked|you have been blocked|attention required! ?\|? ?cloudflare|please complete the security check|press (and hold )?the button to prove|access denied\b.{0,60}(permission|don't have)|too many requests|rate limit exceeded|error code:? ?(403|429|503)|captcha|unusual traffic from your (computer|network)|performance (&|and) security by cloudflare|ddos protection by)/i;
function isWallPage(title, text2 = "") {
  const t = String(title ?? "").trim();
  if (WALL_TITLE.test(t)) return true;
  const head = String(text2 ?? "").slice(0, 700);
  if (WALL_TEXT.test(head) && (String(text2 ?? "").length < 1500 || WALL_TEXT.test(t))) return true;
  return false;
}

// server/src/resident/workstation/types.ts
var ACTIONS = ["open", "click", "type", "submit", "scroll", "back", "read", "screenshot", "save", "download", "write_file", "read_file", "list_files", "search", "feed", "wiki", "api", "sh", "jobs", "job_log", "job_stop", "put", "cat", "ls", "edit", "install", "cron", "snapshot", "restore", "reset"];
function isAction(a) {
  if (!a || typeof a !== "object" || !ACTIONS.includes(a.do)) return false;
  const s = (v, max = 2e3) => typeof v === "string" && v.length <= max;
  switch (a.do) {
    case "open":
      return s(a.url, 600);
    case "click":
      return (a.link === void 0 || Number.isInteger(a.link)) && (a.text === void 0 || s(a.text, 120)) && (a.confirm === void 0 || s(a.confirm, 80)) && (a.link !== void 0 || a.text !== void 0);
    case "type":
      return s(a.field, 80) && s(a.text, 500) && (a.vault === void 0 || typeof a.vault === "boolean");
    case "submit":
      return a.confirm === void 0 || s(a.confirm, 80);
    case "scroll":
      return Number.isFinite(a.dy);
    case "save":
      return s(a.name, 80);
    case "download":
      return Number.isInteger(a.link);
    case "write_file":
      return s(a.path, 80) && s(a.text, 2e5);
    case "read_file":
      return s(a.path, 80);
    case "search":
      return s(a.query, 160);
    case "feed":
      return s(a.url, 600);
    case "wiki":
      return s(a.title, 160);
    case "api":
      return s(a.name, 20) && (a.arg === void 0 || s(a.arg, 80));
    case "sh":
      return s(a.cmd, 4e3) && (a.secs === void 0 || Number.isFinite(a.secs)) && (a.bg === void 0 || typeof a.bg === "boolean");
    case "job_log":
    case "job_stop":
      return s(a.id, 12);
    case "put":
      return s(a.path, 200) && s(a.text, 4e5);
    case "cat":
      return s(a.path, 200);
    case "ls":
      return a.path === void 0 || s(a.path, 200);
    case "edit":
      return s(a.path, 200) && s(a.old, 2e4) && s(a.new, 1e5);
    case "install":
      return s(a.via, 8) && s(a.pkgs, 300);
    case "cron":
      return (a.cmd === void 0 || s(a.cmd, 4e3)) && (a.id === void 0 || s(a.id, 12)) && (a.every_min === void 0 || Number.isFinite(a.every_min));
    case "snapshot":
    case "restore":
      return s(a.name, 30);
    default:
      return true;
  }
}

// server/src/resident/workstation/worker.ts
var WS_EXT = /\.(txt|md|csv|json)$/i;
var MAX_WORKSPACE_BYTES = 5e7;
function credentialExposure(home2 = os2.homedir(), env = process.env) {
  const found = [];
  const readable = (p) => {
    try {
      fs2.accessSync(p, fs2.constants.R_OK);
      return true;
    } catch {
      return false;
    }
  };
  for (const f of [".ssh/id_rsa", ".ssh/id_ed25519", ".ssh/id_ecdsa", ".aws/credentials", ".config/gh/hosts.yml", ".netrc", ".ntfy-topic", ".claude/.credentials.json", ".git-credentials", ".npmrc"]) if (readable(path.join(home2, f))) found.push(`~/${f}`);
  for (const f of ["/etc/resident/resident.env", "/root/.ssh/id_ed25519"]) if (readable(f)) found.push(f);
  for (const k of Object.keys(env)) if (/(KEY|TOKEN|SECRET|PASSWORD|PASSWD)/i.test(k) && env[k]) found.push(`env ${k}`);
  return found;
}
function createWorkstation(o) {
  const now = o.now ?? Date.now;
  const limiter = o.limiter ?? new ActionLimiter(20, 1500, now);
  const stopFile = o.stopFile ?? path.join(o.workspace, "STOP");
  fs2.mkdirSync(path.join(o.workspace, "files"), { recursive: true });
  fs2.mkdirSync(path.join(o.workspace, "log"), { recursive: true });
  const tokens = /* @__PURE__ */ new Map();
  const log = [];
  let busy = false, lastShot = null, lastShotAt = 0, lastAt = 0, shotNote = "";
  const keepShot = (s, view) => {
    if (!s) return;
    const wall = !!view && isWallPage(view.title, view.text), dirty = o.browser.lastShotClean === false;
    if (wall || dirty) {
      shotNote = wall ? "that page showed a wall, so this is the last clear picture" : "a banner covered the page, so this is the last clear picture";
      return;
    }
    lastShot = s;
    lastShotAt = now();
    shotNote = "";
  };
  const get = o.get ?? ((u, x) => safeGet(u, x?.json ? { accept: "application/json" } : {}));
  let synth = null;
  const synthView = () => ({ url: synth.s.url, title: synth.s.title, text: synth.pager.slice(), links: synth.s.links, page: synth.pager.page, pages: synth.pager.pages, forms: 0 });
  const show = (s) => {
    const pager = new Pager();
    pager.set(s.text);
    synth = { s, pager };
    const r = screened(synthView());
    return { ok: true, view: r.view, flagged: r.flagged };
  };
  const stopped = () => fs2.existsSync(stopFile);
  const filesDir = path.join(o.workspace, "files");
  const safeName = (p) => {
    const n = p.replace(/^\/+/, "");
    if (!/^[A-Za-z0-9][A-Za-z0-9._\-/]{0,79}$/.test(n) || n.includes("..") || !WS_EXT.test(n)) throw new Refused("file names are plain letters, numbers, dots and dashes ending in .txt, .md, .csv or .json");
    const full = path.resolve(filesDir, n);
    if (!full.startsWith(filesDir + path.sep)) throw new Refused("that path is outside the workspace");
    return full;
  };
  const dirSize = (d) => fs2.readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? dirSize(path.join(d, e.name)) : fs2.statSync(path.join(d, e.name)).size), 0);
  const listFiles = (d = filesDir, pre = "") => fs2.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? listFiles(path.join(d, e.name), pre + e.name + "/") : [pre + e.name]).slice(0, 200);
  const fileInfo = () => listFiles().map((n) => {
    try {
      const st = fs2.statSync(path.join(filesDir, n));
      return { name: n, size: st.size, at: st.mtimeMs };
    } catch {
      return { name: n, size: 0, at: 0 };
    }
  }).sort((a, b) => b.at - a.at);
  const saveFile = (name, data, tidy = true) => {
    const full = safeName(tidy ? name.replace(/[^A-Za-z0-9._\-/]/g, "_").slice(0, 79) : name);
    const bytes = Buffer.byteLength(data);
    if (bytes > 5e6) throw new Refused("that file is too big");
    if (dirSize(filesDir) + bytes > MAX_WORKSPACE_BYTES) throw new Refused("the workspace is full");
    fs2.mkdirSync(path.dirname(full), { recursive: true });
    fs2.writeFileSync(full, data);
    return path.relative(filesDir, full);
  };
  const record = (a, ok2, note) => {
    const target = a.do === "sh" ? a.cmd.replace(/\s+/g, " ") : a.do === "put" || a.do === "cat" || a.do === "edit" ? a.path : a.do === "install" ? `${a.via} ${a.pkgs}` : a.do === "type" ? a.field : "query" in a ? a.query : "title" in a ? a.title : a.do === "api" ? `${a.name} ${a.arg ?? ""}` : "url" in a ? a.url : "text" in a && a.text && a.do !== "write_file" ? String(a.text) : "link" in a ? `link ${a.link}` : "field" in a ? a.field : "name" in a ? a.name : "path" in a ? a.path : "";
    const e = { ts: now(), do: a.do, target: String(target).slice(0, 120), ok: ok2, ...note ? { note: note.slice(0, 120) } : {} };
    log.push(e);
    if (log.length > 200) log.shift();
    try {
      fs2.appendFileSync(path.join(o.workspace, "log", `actions-${new Date(now()).toISOString().slice(0, 10)}.jsonl`), JSON.stringify(e) + "\n");
    } catch {
    }
  };
  const screened = (v) => {
    const s = pageForModel(v.text);
    return { view: { ...v, title: pageForModel(v.title).text.slice(0, 120), text: s.text, links: v.links.map((l) => ({ ...l, text: pageForModel(l.text).text.slice(0, 80) })) }, flagged: s.flagged };
  };
  const issue = async (action, desc, kind) => {
    const token2 = randomBytes(12).toString("hex");
    const cur = o.browser.current();
    tokens.set(token2, { action, url: cur.url, exp: now() + 30 * 6e4 });
    for (const [k, v] of tokens) if (v.exp < now()) tokens.delete(k);
    const shot = await o.browser.screenshot().catch(() => null);
    return { ok: false, needsApproval: { token: token2, kind, description: desc, url: cur.url, ...shot ? { screenshot: shot.toString("base64") } : {} } };
  };
  const redeem = (token2, action) => {
    if (!token2) return false;
    const t = tokens.get(token2);
    if (!t || t.exp < now() || t.action !== action || t.url !== o.browser.current().url) return false;
    tokens.delete(token2);
    return true;
  };
  async function machineAction(a) {
    const M = o.machine;
    if (!M) return { ok: false, error: "this workstation has no machine (reader mode)" };
    const out = (r) => {
      const t = r.text ? pageForModel(r.text) : null;
      return { ok: r.ok, ...t ? { text: t.text, flagged: t.flagged } : {}, ...r.error ? { error: r.error } : {} };
    };
    switch (a.do) {
      case "sh":
        return out(a.bg ? M.start(a.cmd) : await M.sh(a.cmd, a.secs ?? 60));
      case "jobs":
        return out({ ok: true, text: `${M.jobList()}
--- scheduled:
${M.cronList()}` });
      case "job_log":
        return out(M.log(a.id));
      case "job_stop":
        return out(M.stop(a.id));
      case "put":
        return out(M.put(a.path, a.text));
      case "cat":
        return out(M.cat(a.path));
      case "ls":
        return out(M.ls(a.path));
      case "edit":
        return out(M.edit(a.path, a.old, a.new));
      case "install":
        return out(await M.install(a.via, a.pkgs));
      case "cron":
        return out(a.remove && a.id ? M.cronDel(a.id) : a.cmd ? M.cronSet(a.cmd, a.every_min ?? 60, a.id) : { ok: true, text: M.cronList() });
      case "snapshot":
        return out(await M.snapshot(a.name));
      case "restore":
        return out(await M.restore(a.name));
      case "reset":
        return out(await M.reset());
      default:
        return { ok: false, error: "not a machine action" };
    }
  }
  async function perform(a) {
    const B = o.browser;
    try {
      switch (a.do) {
        case "search":
          return show(await webSearch(a.query, get));
        case "feed":
          return show(await readFeed(a.url, get));
        case "wiki":
          return show(await wikiPage(a.title, get));
        case "api":
          return show(await apiTool(a.name, a.arg ?? "", get));
        case "open": {
          synth = null;
          const r = screened(await B.open(a.url));
          return { ok: true, view: r.view, flagged: r.flagged };
        }
        case "read": {
          const r = screened(synth ? synthView() : B.read());
          return { ok: true, view: r.view, flagged: r.flagged };
        }
        case "scroll": {
          if (synth) synth.pager.scroll(a.dy);
          const r = screened(synth ? synthView() : B.scroll(a.dy));
          return { ok: true, view: r.view, flagged: r.flagged };
        }
        case "back": {
          if (synth) {
            synth = null;
            const r2 = screened(B.read());
            return { ok: true, view: r2.view, flagged: r2.flagged };
          }
          const r = screened(await B.back());
          return { ok: true, view: r.view, flagged: r.flagged };
        }
        case "type": {
          const r = screened(await B.type(a.field, a.text, a.vault === true));
          return { ok: true, view: r.view, flagged: r.flagged };
        }
        case "click": {
          if (synth) {
            const l = a.link !== void 0 ? synth.s.links.find((x) => x.n === a.link) : synth.s.links.find((x) => x.text.toLowerCase().includes((a.text ?? "").toLowerCase()));
            if (!l) throw new Refused("there is no such link here");
            synth = null;
            const r = screened(await B.open(l.href));
            return { ok: true, view: r.view, flagged: r.flagged };
          }
          const key = `click:${a.link ?? ""}:${a.text ?? ""}`;
          try {
            const r = screened(await B.click({ link: a.link, text: a.text }, redeem(a.confirm, key)));
            return { ok: true, view: r.view, flagged: r.flagged };
          } catch (e) {
            if (e instanceof NeedsApproval) return issue(key, e.description, e.kind);
            throw e;
          }
        }
        case "submit": {
          try {
            const r = screened(await B.submit(redeem(a.confirm, "submit")));
            return { ok: true, view: r.view, flagged: r.flagged };
          } catch (e) {
            if (e instanceof NeedsApproval) return issue("submit", e.description, e.kind);
            throw e;
          }
        }
        case "download": {
          if (!B.download) throw new Refused("downloads need the full browser, which is not switched on");
          const key = `download:${a.link}`;
          try {
            const f = await B.download(a.link, redeem(a.confirm, key), (n, d) => saveFile(n, d));
            return { ok: true, text: `saved ${f}`, files: listFiles() };
          } catch (e) {
            if (e instanceof NeedsApproval) return issue(key, e.description, e.kind);
            throw e;
          }
        }
        case "screenshot": {
          const s = await B.screenshot();
          keepShot(s);
          return { ok: !!s, text: s ? "screenshot taken" : "this browser has no screen" };
        }
        case "save": {
          const r = B.read();
          const f = saveFile(a.name.endsWith(".txt") || a.name.endsWith(".md") ? a.name : `${a.name}.txt`, `${r.title}
${r.url}

${pageForModel(r.text).text}
`);
          return { ok: true, text: `saved ${f}`, files: listFiles() };
        }
        case "write_file": {
          const f = saveFile(a.path, pageForModel(a.text).text, false);
          return { ok: true, text: `saved ${f}`, files: listFiles() };
        }
        case "read_file": {
          const t = fs2.readFileSync(safeName(a.path), "utf8").slice(0, 4e3);
          return { ok: true, text: pageForModel(t).text };
        }
        case "list_files":
          return { ok: true, files: listFiles() };
        case "sh":
        case "jobs":
        case "job_log":
        case "job_stop":
        case "put":
        case "cat":
        case "ls":
        case "edit":
        case "install":
        case "cron":
        case "snapshot":
        case "restore":
        case "reset":
          return await machineAction(a);
      }
    } catch (e) {
      if (e instanceof Refused || e instanceof ToolRefused) return { ok: false, error: e.message };
      return { ok: false, error: `that did not work (${e.message.split("\n")[0].slice(0, 100)})` };
    }
  }
  async function act(raw) {
    if (!isAction(raw)) return { ok: false, error: "not a valid action" };
    if (stopped()) return { ok: false, stopped: true, error: "the workstation is frozen by the owner" };
    if (busy) return { ok: false, error: "busy with another action" };
    const lim = limiter.allow();
    if (!lim.ok) return { ok: false, error: lim.why };
    if ("url" in raw) {
      const v = checkUrl(raw.url);
      if (!v.ok) {
        record(raw, false, v.reason);
        return { ok: false, error: v.reason };
      }
    }
    busy = true;
    lastAt = now();
    try {
      const res = await Promise.race([perform(raw), new Promise((ok2) => setTimeout(() => ok2({ ok: false, error: "that took too long and was stopped" }), ["sh", "install", "snapshot", "restore", "reset"].includes(raw.do) ? 31e4 : o.actionTimeoutMs ?? 25e3))]);
      record(raw, res.ok || !!res.needsApproval, res.error ?? (res.needsApproval ? "waiting for approval" : void 0));
      if (res.ok && ["open", "click", "back", "scroll", "type"].includes(raw.do)) {
        const s = await o.browser.screenshot().catch(() => null);
        keepShot(s, res.view);
      }
      return res;
    } finally {
      busy = false;
    }
  }
  const state = () => ({ ...o.machine ? { machine: { ...o.machine.status(), sandbox: o.sandbox ?? "none", sites: o.sites?.view() ?? { allowed: [], any: false, defaults: [] }, shellNet: o.shellNet?.() ?? { allowed: 0, denied: 0 } } } : {}, mode: o.browser.name, shotNote, hasShot: !!lastShot, stopped: stopped(), ...o.browser.current(), actionsToday: limiter.used, busy, lastActionAt: lastAt, log: log.slice(-60), files: listFiles(), fileInfo: fileInfo(), preflight: o.preflight ?? [], ...o.proxyStats ? { proxy: o.proxyStats() } : {} });
  const server = http2.createServer((req, res) => {
    const send = (code, body) => {
      res.statusCode = code;
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(body));
    };
    const got = Buffer.from((req.headers.authorization ?? "").replace(/^Bearer /, "")), want = Buffer.from(o.token);
    if (got.length !== want.length || !timingSafeEqual(got, want)) return send(401, { error: "bad token" });
    if (req.method === "GET" && req.url === "/state") return send(200, state());
    if (req.method === "GET" && req.url === "/screen") {
      if (!lastShot) {
        res.statusCode = 204;
        return res.end();
      }
      res.setHeader("content-type", "image/jpeg");
      res.setHeader("x-shot-at", String(lastShotAt));
      return res.end(lastShot);
    }
    if (req.method === "POST" && req.url === "/stop") {
      fs2.writeFileSync(stopFile, new Date(now()).toISOString());
      o.machine?.killAll();
      return send(200, { stopped: true });
    }
    if (req.method === "POST" && req.url === "/resume") {
      fs2.rmSync(stopFile, { force: true });
      o.machine?.resume();
      return send(200, { stopped: false });
    }
    if (req.method === "GET" && req.url?.startsWith("/site/")) {
      const f = o.machine?.siteFile(req.url.slice(5));
      if (!f || stopped()) return send(404, { error: "not found" });
      res.statusCode = 200;
      res.setHeader("content-type", f.type);
      return res.end(fs2.readFileSync(f.file));
    }
    if (req.method === "POST" && req.url === "/machine/sites") {
      let b = "";
      req.on("data", (c) => {
        b += c;
        if (b.length > 5e3) req.destroy();
      });
      req.on("end", () => {
        let j;
        try {
          j = JSON.parse(b);
        } catch {
          return send(400, { error: "bad json" });
        }
        const P = o.sites;
        if (!P) return send(400, { error: "no machine" });
        let r = { ok: true };
        if (j.op === "add") r = P.add(String(j.host ?? ""));
        else if (j.op === "remove") P.remove(String(j.host ?? ""));
        else if (j.op === "any") P.setAny(!!j.on);
        else r = { ok: false, error: "unknown op" };
        send(r.ok ? 200 : 400, { ...r, sites: P.view() });
      });
      return;
    }
    if (req.method === "POST" && req.url === "/machine/admin") {
      let b = "";
      req.on("data", (c) => {
        b += c;
        if (b.length > 2e3) req.destroy();
      });
      req.on("end", async () => {
        let j;
        try {
          j = JSON.parse(b);
        } catch {
          return send(400, { error: "bad json" });
        }
        const M = o.machine;
        if (!M) return send(400, { error: "no machine" });
        const r = j.op === "snapshot" ? await M.snapshot(String(j.name ?? "manual")) : j.op === "restore" ? await M.restore(String(j.name ?? "")) : j.op === "reset" ? await M.reset() : { ok: false, error: "unknown op" };
        send(r.ok ? 200 : 400, r);
      });
      return;
    }
    if (req.method === "POST" && req.url === "/render") {
      let b = "";
      req.on("data", (c) => {
        b += c;
        if (b.length > 24e3) req.destroy();
      });
      req.on("end", async () => {
        let j;
        try {
          j = JSON.parse(b);
        } catch {
          return send(400, { error: "bad json" });
        }
        if (stopped() || busy || !o.browser.render || typeof j.html !== "string") return send(503, { error: "not available" });
        busy = true;
        let png = null;
        try {
          png = await o.browser.render(j.html, 1200, 630);
        } finally {
          busy = false;
        }
        if (!png) return send(503, { error: "could not draw it" });
        res.statusCode = 200;
        res.setHeader("content-type", "image/png");
        res.end(png);
      });
      return;
    }
    if (req.method === "POST" && req.url === "/act") {
      let b = "";
      req.on("data", (c) => {
        b += c;
        if (b.length > 3e5) req.destroy();
      });
      req.on("end", async () => {
        let j;
        try {
          j = JSON.parse(b);
        } catch {
          return send(400, { ok: false, error: "bad json" });
        }
        send(200, await act(j));
      });
      return;
    }
    return send(404, { error: "not found" });
  });
  return { server, act, state, stopFile, tokens, close: async () => {
    o.machine?.stopTimer();
    o.machine?.killAll();
    server.close();
    await o.browser.close();
  } };
}

// server/src/resident/workstation/chromium.ts
import fs3 from "node:fs";
import os3 from "node:os";
import path2 from "node:path";
import { createRequire } from "node:module";

// server/src/resident/workstation/overlay.ts
var OVERLAY_TEXT = "(cookie|consent|privacy (choices|settings|preferences|policy)|your privacy|we value your privacy|gdpr|accept all|reject all|manage (preferences|cookies|settings)|subscribe|newsletter|sign ?in|sign ?up|log ?in|create (an |your )?(free )?account|continue with (google|apple|facebook)|turn off (your )?ad ?block|i agree|allow all)";
var HIDE_SCRIPT = `(() => {
  const re = new RegExp(${JSON.stringify(OVERLAY_TEXT)}, 'i');
  const KNOWN = '#onetrust-consent-sdk,#CybotCookiebotDialog,#CybotCookiebotDialogBodyUnderlay,.truste_overlay,.truste_box_overlay,[id^=sp_message_container],#didomi-host,.qc-cmp2-container,#usercentrics-root,#cookie-banner,#cookie-notice,#cookieNotice,.cookie-banner,.cookie-consent,.cc-window,.cc-banner,[id*=cookie i][class*=banner i],[class*=consent i][class*=banner i],[aria-label*=cookie i],[aria-label*=consent i]';
  window.__hid = window.__hid || [];
  const vw = innerWidth, vh = innerHeight;
  const hide = (el) => { window.__hid.push([el, el.style.getPropertyValue('display'), el.style.getPropertyPriority('display')]); el.style.setProperty('display', 'none', 'important'); };
  const covered = (el) => { if (el.style.display === 'none') return false; const cs = getComputedStyle(el); if (cs.display === 'none' || cs.visibility === 'hidden') return false; const r = el.getBoundingClientRect(); return r.width * r.height > 0 ? r : false; };
  const candidates = () => {
    const out = [];
    const all = document.body ? document.body.querySelectorAll('*') : [];
    let n = 0;
    for (const el of all) {
      if (++n > 6000) break;
      const cs = getComputedStyle(el);
      if (cs.display === 'none') continue;
      const known = el.matches && el.matches(KNOWN);
      const role = el.getAttribute && (el.getAttribute('role') === 'dialog' || el.getAttribute('role') === 'alertdialog' || el.getAttribute('aria-modal') === 'true' || el.tagName === 'DIALOG');
      const fixed = cs.position === 'fixed' || cs.position === 'sticky';
      if (!known && !role && !fixed) continue;
      const r = covered(el); if (!r) continue;
      const text = (el.innerText || '').slice(0, 2500);
      const big = r.width * r.height >= 0.08 * vw * vh || (r.bottom >= vh - 6 && r.width >= 0.6 * vw && r.height >= 40) || (r.top <= 6 && r.width >= 0.6 * vw && r.height >= 60 && /cookie|consent|privacy/i.test(text));
      if (el.tagName === 'IFRAME' && fixed && r.width * r.height >= 0.2 * vw * vh) { out.push(el); continue; }
      if (known) { out.push(el); continue; }
      if ((role || (fixed && big)) && re.test(text) && text.length < 2500) out.push(el);
    }
    return out.filter((el) => !out.some((o) => o !== el && o.contains(el)));
  };
  let hidden = 0;
  for (let pass = 0; pass < 3; pass++) { const c = candidates(); if (!c.length) break; for (const el of c) { hide(el); hidden++; } }
  const left = candidates().length;
  return { hidden, left };
})()`;
var RESTORE_SCRIPT = `(() => { for (const [el, v, p] of (window.__hid || []).reverse()) { if (v) el.style.setProperty('display', v, p); else el.style.removeProperty('display'); } window.__hid = []; return true; })()`;

// server/src/resident/workstation/chromium.ts
var PLAYWRIGHT = "playwright";
async function loadPlaywright() {
  try {
    return await import(PLAYWRIGHT);
  } catch {
    const dir = process.env.WS_PLAYWRIGHT_DIR ?? path2.join(os3.homedir(), "pw");
    return createRequire(path2.join(dir, "x.js"))(PLAYWRIGHT);
  }
}
var SAFE_DOWNLOAD = /\.(txt|md|csv|json|pdf|png|jpe?g|gif|webp|svg)$/i;
var SECRET_FIELD = /(pass(word)?|pwd|card|cvv|cvc|ccnum|expir|ssn|tax ?file|secret|token|2fa|otp)/i;
var NEVER_TYPED = /(card|cvv|cvc|ccnum|expir|ssn|tax ?file|2fa|otp|one.?time|verification code|security code)/i;
var SUBMITTY = /(submit|sign ?(up|in)|log ?(in|on)|register|join|create (an )?account|buy|purchase|checkout|pay|order|send|post|publish|comment|reply|subscribe|donate|apply|book)/i;
var PlaywrightBrowser = class {
  constructor(o) {
    this.o = o;
  }
  o;
  name = "chromium";
  pw;
  ctx;
  page;
  pager = new Pager();
  links = [];
  forms = 0;
  title = "";
  url = "";
  async start() {
    const args = ["--force-webrtc-ip-handling-policy=disable_non_proxied_udp", "--disable-webrtc-hw-encoding", "--disable-dev-shm-usage", "--disable-extensions", "--disable-background-networking", "--disable-sync", "--no-first-run", ...this.o.noSandbox ? ["--no-sandbox"] : []];
    const ctxOpts = { viewport: { width: this.o.width ?? 1024, height: this.o.height ?? 640 }, acceptDownloads: true, serviceWorkers: "block", permissions: [], javaScriptEnabled: true, userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36 TheResident/1.0 (an AI)" };
    if (this.o.profileDir && !this.o.launch) {
      fs3.mkdirSync(this.o.profileDir, { recursive: true, mode: 448 });
      this.ctx = await (await loadPlaywright()).chromium.launchPersistentContext(this.o.profileDir, { headless: true, proxy: { server: this.o.proxy }, args, ...ctxOpts });
    } else {
      this.pw = this.o.launch ? await this.o.launch() : await (await loadPlaywright()).chromium.launch({ headless: true, proxy: { server: this.o.proxy }, args });
      this.ctx = await this.pw.newContext(ctxOpts);
    }
    await this.ctx.route("**/*", (route) => {
      const req = route.request();
      const u = req.url();
      if (/^(data|blob):/.test(u)) return route.continue();
      if (!/^https?:/.test(u)) return route.abort();
      if (!checkUrl(u).ok) return route.abort();
      return route.continue();
    });
    this.ctx.on("page", (p) => {
      if (this.page && p !== this.page && !this.rendering) void p.close().catch(() => {
      });
    });
    this.page = await this.ctx.newPage();
    this.page.on("dialog", (d) => d.dismiss().catch(() => {
    }));
  }
  async snapshot() {
    const p = this.page;
    this.url = p.url();
    this.title = String(await p.title().catch(() => "")).slice(0, 120);
    const v = checkUrl(this.url);
    if (!v.ok && this.url !== "about:blank") {
      await p.goto("about:blank").catch(() => {
      });
      throw new Refused(v.reason ?? "that address is not allowed");
    }
    const text2 = String(await p.innerText("body", { timeout: 5e3 }).catch(() => "")).replace(/\s+/g, " ").trim().slice(0, 6e4);
    const pv = checkPageText(text2);
    if (!pv.ok) throw new Refused(pv.reason ?? "that page is not something to read");
    const raw = await p.evaluate(() => Array.from(document.querySelectorAll("a[href]")).filter((a) => a.offsetParent !== null).slice(0, 120).map((a) => ({ text: (a.innerText || a.getAttribute("aria-label") || "").trim().slice(0, 80), href: a.href })));
    const seen = /* @__PURE__ */ new Set();
    this.links = [];
    for (const l of raw) {
      if (!l.text || seen.has(l.href) || !/^https?:/.test(l.href) || !checkUrl(l.href).ok) continue;
      seen.add(l.href);
      this.links.push({ n: this.links.length + 1, text: l.text, href: l.href });
      if (this.links.length >= 40) break;
    }
    this.forms = await p.evaluate(() => document.querySelectorAll("form").length).catch(() => 0);
    const fields = await p.evaluate(() => Array.from(document.querySelectorAll("input,textarea,select")).filter((e) => e.offsetParent !== null && !["hidden", "password", "submit", "button", "checkbox", "radio", "file", "image"].includes(e.type)).slice(0, 12).map((e) => (e.labels && e.labels[0] && e.labels[0].innerText || e.placeholder || e.getAttribute("aria-label") || e.name || e.id || "").trim().replace(/[:*]+$/, "").slice(0, 40)).filter(Boolean)).catch(() => []);
    this.pager.set((fields.length ? `[Form fields you can type into: ${fields.join(" | ")}] ` : "") + text2);
    return this.view();
  }
  view() {
    return { url: this.url, title: this.title, text: this.pager.slice(), links: this.links, page: this.pager.page, pages: this.pager.pages, forms: this.forms };
  }
  read() {
    return this.view();
  }
  scroll(dy) {
    this.pager.scroll(dy);
    return this.view();
  }
  current() {
    return { url: this.url, title: this.title };
  }
  async open(url) {
    const v = checkUrl(url);
    if (!v.ok) throw new Refused(v.reason);
    try {
      await this.page.goto(url, { timeout: 15e3, waitUntil: "domcontentloaded" });
    } catch (e) {
      throw new Refused(`could not load the page (${e.message.split("\n")[0].slice(0, 100)})`);
    }
    await this.page.waitForTimeout(400);
    return this.snapshot();
  }
  async click(t, confirmed) {
    if (t.link !== void 0) {
      const l = this.links.find((x) => x.n === t.link);
      if (!l) throw new Refused("there is no such link on this page");
      return this.open(l.href);
    }
    const loc = this.page.getByText(t.text ?? "", { exact: false }).first();
    if (!await loc.count()) throw new Refused("I cannot find that on the page");
    const risky = await loc.evaluate((el, re) => {
      const b = el.closest("button, input[type=submit], input[type=button], [role=button], [type=submit]");
      const f = el.closest("form");
      return !!b && (!!f || new RegExp(re, "i").test((b.innerText || b.value || "") + " " + (b.getAttribute("aria-label") || "")));
    }, SUBMITTY.source).catch(() => false);
    if (risky && !confirmed) throw new NeedsApproval("click", `Click the button "${(t.text ?? "").slice(0, 60)}" on ${this.url}. It may submit a form or post something.`);
    await loc.click({ timeout: 8e3 }).catch((e) => {
      throw new Refused(`the click did not work (${e.message.split("\n")[0].slice(0, 80)})`);
    });
    await this.page.waitForTimeout(600);
    return this.snapshot();
  }
  async type(field, text2, vault = false) {
    if (vault ? NEVER_TYPED.test(field) : SECRET_FIELD.test(field) || SECRET_FIELD.test(text2)) throw new Refused("passwords, codes and card details are never typed");
    const safe = field.replace(/[^A-Za-z0-9_-]/g, "");
    const loc = this.page.getByLabel(field, { exact: false }).or(this.page.getByPlaceholder(field, { exact: false })).or(safe ? this.page.locator(`input[name="${safe}"],textarea[name="${safe}"],input[id="${safe}"]`) : this.page.locator("x-none")).first();
    if (!await loc.count()) throw new Refused("I cannot find that field");
    if (!vault && await loc.getAttribute("type").catch(() => "") === "password") throw new Refused("passwords are never typed");
    await loc.fill(text2, { timeout: 5e3 }).catch((e) => {
      throw new Refused(`typing did not work (${e.message.split("\n")[0].slice(0, 80)})`);
    });
    return this.view();
  }
  async submit(confirmed) {
    if (!this.forms) throw new Refused("there is no form on this page");
    if (!confirmed) throw new NeedsApproval("submit", `Submit the form on ${this.url}.`);
    await this.page.keyboard.press("Enter");
    await this.page.waitForTimeout(800);
    return this.snapshot();
  }
  async back() {
    await this.page.goBack({ timeout: 8e3 }).catch(() => {
    });
    return this.snapshot();
  }
  rendering = false;
  /** a share card: HTML with a locked-down policy (no scripts, no network, inline styles and data: images only) drawn in its own tab */
  async render(html, width = 1200, height = 630) {
    if (this.rendering || !this.ctx) return null;
    this.rendering = true;
    let p;
    try {
      p = await this.ctx.newPage();
      await p.setViewportSize({ width, height });
      await p.setContent(`<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">${html.slice(0, 2e4)}`, { waitUntil: "load", timeout: 8e3 });
      return await p.screenshot({ type: "png", clip: { x: 0, y: 0, width, height } });
    } catch {
      return null;
    } finally {
      try {
        await p?.close();
      } catch {
      }
      this.rendering = false;
    }
  }
  /** false when a consent or sign-up overlay could not be hidden for the last picture (it is then not used as the card) */
  lastShotClean = true;
  async screenshot() {
    let ok2 = false;
    try {
      const r = await this.page.evaluate(HIDE_SCRIPT);
      this.lastShotClean = r.left === 0;
      ok2 = true;
    } catch {
      this.lastShotClean = true;
    }
    try {
      return await this.page.screenshot({ type: "jpeg", quality: 55 });
    } catch {
      return null;
    } finally {
      if (ok2) await this.page.evaluate(RESTORE_SCRIPT).catch(() => {
      });
    }
  }
  async download(link, confirmed, save) {
    const l = this.links.find((x) => x.n === link);
    if (!l) throw new Refused("there is no such link on this page");
    const name = decodeURIComponent(new URL(l.href).pathname.split("/").pop() || "file");
    if (!SAFE_DOWNLOAD.test(name)) throw new Refused("only plain documents and images may be saved, never programs or archives");
    if (!confirmed && !/\.(txt|md|csv|json)$/i.test(name)) throw new NeedsApproval("download", `Save ${name} from ${new URL(l.href).hostname} into the workspace.`);
    const res = await safeGet(l.href, { maxBytes: 5e6, timeoutMs: 15e3 }).catch((e) => {
      throw new Refused(`the download failed (${e.message.slice(0, 80)})`);
    });
    if (res.status >= 400 || res.truncated) throw new Refused("the download failed or the file is too big");
    return save(name, res.body);
  }
  async close() {
    await this.ctx?.close().catch(() => {
    });
    await this.pw?.close().catch(() => {
    });
  }
};

// server/src/resident/workstation/proxy.ts
import http3 from "node:http";
import net2 from "node:net";
function createEgressProxy(o = {}) {
  const log = [];
  const now = o.now ?? Date.now;
  let stamps = [];
  let day = "";
  let today = 0;
  let open = 0;
  const resolver = o.resolver ?? defaultResolver;
  const push = (e) => {
    log.push(e);
    if (log.length > 500) log.shift();
  };
  const rate = () => {
    const t = now();
    const d = new Date(t).toISOString().slice(0, 10);
    if (d !== day) {
      day = d;
      today = 0;
    }
    stamps = stamps.filter((x) => t - x < 1e3);
    if (stamps.length >= (o.maxPerSecond ?? 40)) return "too many requests per second";
    if (today >= (o.maxPerDay ?? 5e4)) return "daily request limit reached";
    if (open >= (o.maxConcurrent ?? 64)) return "too many open connections";
    stamps.push(t);
    today++;
    return null;
  };
  async function vet2(host, port2) {
    const t = checkTarget(host, port2, o.deny ?? []);
    if (!t.ok) return { ok: false, reason: t.reason };
    if (o.allow && !net2.isIP(host) && !o.allow(host)) return { ok: false, reason: `${host} is not on the owner's allowed-sites list` };
    if (o.allow && net2.isIP(host)) return { ok: false, reason: "the machine may only use site names from the allowed list" };
    let ips;
    try {
      ips = net2.isIP(host) ? [host] : await resolver(host);
    } catch {
      return { ok: false, reason: "the name did not resolve" };
    }
    if (!ips.length) return { ok: false, reason: "the name did not resolve" };
    for (const ip of ips) {
      const why = blockedIp(ip, o.deny ?? []);
      if (why) return { ok: false, reason: `${host} resolves to a ${why}` };
    }
    return { ok: true, ip: ips[0] };
  }
  const connectTo = o.connect ?? ((ip, port2) => net2.connect({ host: ip, port: port2 }));
  const server = http3.createServer(async (req, res) => {
    let u;
    try {
      u = new URL(req.url ?? "");
    } catch {
      res.writeHead(400).end("bad proxy request");
      return;
    }
    const port2 = Number(u.port || 80);
    const lim = rate();
    if (lim) {
      push({ ts: now(), method: req.method ?? "GET", host: u.hostname, port: port2, verdict: "deny", reason: lim });
      res.writeHead(429).end(lim);
      return;
    }
    if (u.protocol !== "http:") {
      res.writeHead(400).end("only http here");
      return;
    }
    const v = await vet2(u.hostname, port2);
    if (!v.ok) {
      push({ ts: now(), method: req.method ?? "GET", host: u.hostname, port: port2, verdict: "deny", reason: v.reason });
      res.writeHead(403, { "content-type": "text/plain" }).end(`blocked by the workstation policy: ${v.reason}`);
      return;
    }
    open++;
    const headers = { ...req.headers };
    delete headers["proxy-connection"];
    delete headers["proxy-authorization"];
    const up = http3.request({ host: u.hostname, port: port2, path: u.pathname + u.search, method: req.method, headers, createConnection: () => connectTo(v.ip, port2) }, (ur) => {
      res.writeHead(ur.statusCode ?? 502, ur.headers);
      let n = 0;
      ur.on("data", (c) => {
        n += c.length;
        if (n > 3e7) {
          ur.destroy();
          res.end();
        }
      });
      ur.pipe(res);
      ur.on("end", () => {
        push({ ts: now(), method: req.method ?? "GET", host: u.hostname, port: port2, verdict: "allow", bytes: n });
      });
    });
    up.on("error", (e) => {
      push({ ts: now(), method: req.method ?? "GET", host: u.hostname, port: port2, verdict: "error", reason: e.message.slice(0, 80) });
      if (!res.headersSent) res.writeHead(502);
      res.end();
    });
    res.on("close", () => {
      open--;
      up.destroy();
    });
    req.pipe(up);
  });
  server.on("clientError", (_e, sock) => {
    try {
      sock.destroy();
    } catch {
    }
  });
  server.on("connection", (sock) => sock.on("error", () => {
  }));
  server.on("connect", async (req, client, head) => {
    const [h, p] = String(req.url ?? "").split(/:(?=\d+$)/);
    const host = (h ?? "").replace(/^\[|\]$/g, ""), port2 = Number(p || 443);
    const deny2 = (code, reason) => {
      push({ ts: now(), method: "CONNECT", host, port: port2, verdict: "deny", reason });
      client.end(`HTTP/1.1 ${code} Blocked\r
content-type: text/plain\r
\r
blocked by the workstation policy: ${reason}`);
    };
    const lim = rate();
    if (lim) return deny2(429, lim);
    const v = await vet2(host, port2);
    if (!v.ok) return deny2(403, v.reason);
    open++;
    const up = connectTo(v.ip, port2);
    let bytes = 0;
    const end = () => {
      open = Math.max(0, open - 1);
      client.destroy();
      up.destroy();
    };
    up.once("connect", () => {
      client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
      if (head?.length) up.write(head);
      up.pipe(client);
      client.pipe(up);
      push({ ts: now(), method: "CONNECT", host, port: port2, verdict: "allow" });
    });
    up.on("data", (c) => {
      bytes += c.length;
      if (bytes > 6e7) end();
    });
    up.on("error", (e) => {
      push({ ts: now(), method: "CONNECT", host, port: port2, verdict: "error", reason: e.message.slice(0, 80) });
      end();
    });
    client.on("error", end);
    up.on("close", end);
    client.on("close", end);
    up.setTimeout(6e4, end);
  });
  return { server, log };
}

// server/src/resident/workstation/machine.ts
import fs4 from "node:fs";
import path3 from "node:path";
import { spawn } from "node:child_process";
var MAX_OUT = 12e3;
var PKG = /^[a-z0-9][a-z0-9+.\-_:=@/]{0,60}$/i;
var SITE_TYPES = { ".html": "text/html; charset=utf-8", ".htm": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8", ".txt": "text/plain; charset=utf-8", ".md": "text/plain; charset=utf-8", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif", ".ico": "image/x-icon" };
var Machine = class {
  constructor(o) {
    this.o = o;
    this.now = o.now ?? Date.now;
    const d = o.dir;
    this.home = path3.join(d, "home");
    this.root = path3.join(d, "root");
    this.tmp = path3.join(d, "tmp");
    this.jobsDir = path3.join(d, "jobs");
    this.snapDir = path3.join(d, "snapshots");
    this.stateFile = path3.join(d, "state.json");
    for (const x of [this.home, this.root, this.tmp, this.jobsDir, this.snapDir, path3.join(this.home, "site")]) fs4.mkdirSync(x, { recursive: true });
    if (o.fakeRoot) this.writeShims();
    try {
      const s = JSON.parse(fs4.readFileSync(this.stateFile, "utf8"));
      this.cron = s.cron ?? [];
      this.seq = s.seq ?? 1;
    } catch {
    }
  }
  o;
  home;
  root;
  tmp;
  jobsDir;
  snapDir;
  stateFile;
  jobs = /* @__PURE__ */ new Map();
  cron = [];
  seq = 1;
  now;
  killed = false;
  timer = null;
  /** `sudo` just runs the command (we are already the pretend root); `apt`/`apt-get install` fetches signed .deb files through the policy proxy and unpacks them into the machine's own root folder */
  writeShims() {
    const bin = path3.join(this.home, ".local/bin");
    fs4.mkdirSync(bin, { recursive: true });
    fs4.writeFileSync(path3.join(bin, "sudo"), '#!/bin/bash\nwhile [ "${1:-}" != "" ] && [ "${1#-}" != "$1" ]; do shift; done\nexec "$@"\n', { mode: 493 });
    const apt = `#!/bin/bash
# apt inside the Resident's machine: installs work, files land in the machine's own root folder (not the host)
cmd="\${1:-}"; shift || true
case "$cmd" in
  install)
    pk=(); for a in "$@"; do case "$a" in -*) ;; *) pk+=("$a");; esac; done
    [ \${#pk[@]} -gt 0 ] && [ \${#pk[@]} -le 8 ] || { echo "give 1 to 8 package names"; exit 1; }
    for a in "\${pk[@]}"; do [[ "$a" =~ ^[a-zA-Z0-9][a-zA-Z0-9+.:_-]{0,60}$ ]] || { echo "bad package name: $a"; exit 1; }; done
    set -e; mkdir -p "$TMPDIR/debs"; cd "$TMPDIR/debs"
    want=$(/usr/bin/apt-get -s -o Debug::NoLocking=1 install --no-install-recommends -y "\${pk[@]}" 2>/dev/null | awk '/^Inst /{print $2}')
    [ -n "$want" ] || { echo "nothing new to install (already present, or not found)"; exit 0; }
    echo "fetching: $want"
    /usr/bin/apt-get -o Debug::NoLocking=1 -o Acquire::http::Proxy="$http_proxy" download $want >/dev/null
    for f in *.deb; do /usr/bin/dpkg-deb --fsys-tarfile "$f" | /usr/bin/tar -x -C "$MACHINE_ROOT" --no-same-owner; done; rm -f ./*.deb
    echo "installed into the machine: $want";;
  update|upgrade|dist-upgrade|clean|autoclean|autoremove) echo "ok (nothing to do: the package lists are the system's and your packages live in your own root folder)";;
  *) echo "only 'install' is supported in this machine"; exit 1;;
esac
`;
    for (const n of ["apt", "apt-get"]) fs4.writeFileSync(path3.join(bin, n), apt, { mode: 493 });
  }
  save() {
    try {
      fs4.writeFileSync(this.stateFile, JSON.stringify({ cron: this.cron, seq: this.seq }));
    } catch {
    }
  }
  // ------------------------------------------------------------------ the environment a command sees: nothing from the worker
  env() {
    const p = this.o.proxyPort ? `http://127.0.0.1:${this.o.proxyPort}` : "";
    const lib = path3.join(this.root, "usr/lib/x86_64-linux-gnu");
    const e = {
      HOME: this.home,
      USER: "kami",
      LOGNAME: "kami",
      SHELL: "/bin/bash",
      LANG: "C.UTF-8",
      TERM: "xterm",
      TMPDIR: this.tmp,
      PATH: [path3.join(this.home, ".local/bin"), path3.join(this.root, "usr/bin"), path3.join(this.root, "usr/sbin"), path3.join(this.root, "usr/games"), ...this.o.pathExtra ?? [], "/usr/local/bin", "/usr/bin", "/bin"].join(":"),
      LD_LIBRARY_PATH: `${lib}:${path3.join(this.root, "usr/lib")}`,
      PYTHONUSERBASE: path3.join(this.home, ".local"),
      PYTHONPATH: path3.join(this.root, "usr/lib/python3/dist-packages"),
      NPM_CONFIG_PREFIX: path3.join(this.home, ".local"),
      NPM_CONFIG_CACHE: path3.join(this.tmp, "npm"),
      PIP_CACHE_DIR: path3.join(this.tmp, "pip"),
      XDG_CONFIG_HOME: path3.join(this.home, ".config"),
      XDG_DATA_HOME: path3.join(this.home, ".local/share"),
      XDG_CACHE_HOME: path3.join(this.tmp, "cache"),
      PIP_BREAK_SYSTEM_PACKAGES: "1",
      PIP_ROOT_USER_ACTION: "ignore",
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_TERMINAL_PROMPT: "0"
    };
    e.MACHINE_ROOT = this.root;
    if (this.o.fakeRoot) Object.assign(e, { USER: "root", LOGNAME: "root", PROOT_TMP_DIR: this.tmp });
    if (p) Object.assign(e, { http_proxy: p, https_proxy: p, HTTP_PROXY: p, HTTPS_PROXY: p, ALL_PROXY: p, no_proxy: "", NO_PROXY: "" });
    return e;
  }
  // ------------------------------------------------------------------ paths and files (always inside home)
  resolve(p) {
    const rel = String(p ?? "").replace(/^~\/?/, "").replace(/^\/+/, "");
    if (!rel || rel.includes("\0") || rel.split("/").includes("..") || rel.length > 200) throw new Error("that path is not allowed");
    const full = path3.join(this.home, rel);
    let probe = full;
    while (!fs4.existsSync(probe) && probe !== this.home) probe = path3.dirname(probe);
    const real = fs4.realpathSync(probe);
    if (real !== fs4.realpathSync(this.home) && !real.startsWith(fs4.realpathSync(this.home) + path3.sep)) throw new Error("that path leaves the home folder");
    return full;
  }
  diskBytes() {
    const sz = (d) => {
      let n = 0;
      try {
        for (const e of fs4.readdirSync(d, { withFileTypes: true })) {
          const f = path3.join(d, e.name);
          n += e.isDirectory() ? sz(f) : e.isSymbolicLink() ? 0 : fs4.statSync(f).size;
        }
      } catch {
      }
      return n;
    };
    return sz(this.home) + sz(this.root);
  }
  roomFor(bytes) {
    return this.diskBytes() + bytes <= (this.o.quotaBytes ?? 3e9);
  }
  put(p, text2) {
    if (Buffer.byteLength(text2) > 4e5) return { ok: false, error: "that file is too big to write in one go (400 KB)" };
    if (!this.roomFor(Buffer.byteLength(text2))) return { ok: false, error: "the machine is out of disk space" };
    try {
      const f = this.resolve(p);
      fs4.mkdirSync(path3.dirname(f), { recursive: true });
      fs4.writeFileSync(f, text2);
      return { ok: true, text: `wrote ${path3.relative(this.home, f)} (${Buffer.byteLength(text2)} bytes)` };
    } catch (e) {
      return { ok: false, error: e.message };
    }
  }
  cat(p) {
    try {
      const f = this.resolve(p);
      const st = fs4.statSync(f);
      if (st.isDirectory()) return { ok: false, error: "that is a folder; use ls" };
      const b = fs4.readFileSync(f);
      if (b.includes(0)) return { ok: false, error: "that looks like a binary file" };
      return { ok: true, text: b.toString("utf8").slice(0, 6e4) + (b.length > 6e4 ? "\n[cut: file is longer]" : "") };
    } catch (e) {
      return { ok: false, error: e.message.replace(/ENOENT.*/, "no such file") };
    }
  }
  ls(p = ".") {
    try {
      const f = p === "." || p === "" ? this.home : this.resolve(p);
      const names = fs4.readdirSync(f, { withFileTypes: true }).slice(0, 200).map((e) => e.isDirectory() ? e.name + "/" : e.name);
      return { ok: true, text: names.join("\n") || "(empty)" };
    } catch (e) {
      return { ok: false, error: e.message.replace(/ENOENT.*/, "no such folder") };
    }
  }
  edit(p, oldText, newText) {
    try {
      const f = this.resolve(p);
      const t = fs4.readFileSync(f, "utf8");
      const n = t.split(oldText).length - 1;
      if (!oldText || n !== 1) return { ok: false, error: n === 0 ? "that text is not in the file" : "that text appears more than once; include more around it" };
      return this.put(p, t.replace(oldText, () => newText));
    } catch (e) {
      return { ok: false, error: e.message.replace(/ENOENT.*/, "no such file") };
    }
  }
  // ------------------------------------------------------------------ commands
  launch(cmd, logFd) {
    const inner = this.o.fakeRoot ? [this.o.fakeRoot, "-0", ...this.rootBinds(), "-w", this.home, "/bin/bash", "-c", cmd] : ["/bin/bash", "-c", cmd];
    const argv = (this.o.confine ?? ((a) => a))(inner, { home: this.home, root: this.root, tmp: this.tmp });
    return spawn(argv[0], argv.slice(1), { cwd: this.home, env: this.env(), detached: true, stdio: logFd !== void 0 ? ["ignore", logFd, logFd] : ["ignore", "pipe", "pipe"] });
  }
  /** installed packages expect their files under /usr/share/<pkg>, /usr/lib/<pkg>, /usr/games; show the machine's own copies there, but only where the host has nothing of that name (so the host's files are never shadowed) */
  rootBinds() {
    const out = [];
    for (const d of ["usr/share", "usr/lib", "usr/libexec"]) {
      let names = [];
      try {
        names = fs4.readdirSync(path3.join(this.root, d));
      } catch {
        continue;
      }
      for (const n of names.slice(0, 200)) {
        if (!/^[\w.+-]+$/.test(n) || fs4.existsSync(`/${d}/${n}`)) continue;
        out.push("-b", `${path3.join(this.root, d, n)}:/${d}/${n}`);
      }
    }
    if (!fs4.existsSync("/usr/games") && fs4.existsSync(path3.join(this.root, "usr/games"))) out.push("-b", `${path3.join(this.root, "usr/games")}:/usr/games`);
    return out;
  }
  running() {
    return [...this.jobs.values()].filter((j) => j.endedAt === void 0);
  }
  guard(cmd) {
    if (this.killed) return "the machine is stopped by the owner";
    if (!cmd.trim() || cmd.length > 4e3) return "the command is empty or too long";
    return null;
  }
  /** run a command and wait for it (up to `secs`), returning what it printed. */
  async sh(cmd, secs = 60) {
    const bad = this.guard(cmd);
    if (bad) return { ok: false, error: bad };
    if (!this.roomFor(0)) return { ok: false, error: "the machine is out of disk space; delete something first" };
    const limit = Math.max(1, Math.min(300, Math.floor(secs))) * 1e3;
    return new Promise((done) => {
      const c = this.launch(cmd);
      let out = "", over = false;
      const add = (b) => {
        if (out.length < MAX_OUT * 3) out += b.toString("utf8");
        else over = true;
      };
      c.stdout?.on("data", add);
      c.stderr?.on("data", add);
      const t = setTimeout(() => {
        try {
          process.kill(-c.pid, "SIGKILL");
        } catch {
        }
        done({ ok: false, error: `stopped after ${limit / 1e3}s`, text: this.trim(out, over) });
      }, limit);
      c.on("error", (e) => {
        clearTimeout(t);
        done({ ok: false, error: `could not start (${e.message})` });
      });
      c.on("close", (code) => {
        clearTimeout(t);
        try {
          process.kill(-c.pid, "SIGKILL");
        } catch {
        }
        done({ ok: code === 0, code, text: this.trim(out, over), ...code === 0 ? {} : { error: `exit code ${code}` } });
      });
    });
  }
  trim(s, over) {
    const t = s.replace(/\x1b\[[0-9;]*[A-Za-z]/g, "");
    return t.length > MAX_OUT ? `${t.slice(0, MAX_OUT / 3)}
[\u2026 cut \u2026]
${t.slice(-MAX_OUT * 2 / 3)}` : over ? t + "\n[output cut]" : t;
  }
  /** start something that keeps running (a server, a long build); read it with log(), stop it with stop() */
  start(cmd, cronId) {
    const bad = this.guard(cmd);
    if (bad) return { ok: false, error: bad };
    if (this.running().length >= (this.o.maxJobs ?? 4)) return { ok: false, error: `at most ${this.o.maxJobs ?? 4} things can run at once; stop one first` };
    const id = `j${this.seq++}`;
    this.save();
    const fd = fs4.openSync(path3.join(this.jobsDir, `${id}.log`), "a");
    const job = { id, cmd: cmd.slice(0, 200), startedAt: this.now(), ...cronId ? { cron: cronId } : {} };
    try {
      const c = this.launch(cmd, fd);
      job.child = c;
      job.pid = c.pid;
      c.on("close", (code) => {
        job.code = code;
        job.endedAt = this.now();
        job.child = void 0;
        try {
          fs4.closeSync(fd);
        } catch {
        }
      });
      c.on("error", () => {
        job.endedAt = this.now();
        job.code = -1;
      });
      c.unref();
    } catch (e) {
      return { ok: false, error: e.message };
    }
    this.jobs.set(id, job);
    if (this.jobs.size > 40) {
      const old = [...this.jobs.values()].find((j) => j.endedAt !== void 0);
      if (old) this.jobs.delete(old.id);
    }
    return { ok: true, job: id, text: `started ${id}` };
  }
  jobList() {
    return [...this.jobs.values()].map((j) => `${j.id} ${j.endedAt === void 0 ? "running" : `ended (${j.code})`} ${j.cron ? `[cron ${j.cron}] ` : ""}${j.cmd}`).join("\n") || "nothing is running";
  }
  log(id, tail = 4e3) {
    if (!/^j\d+$/.test(id)) return { ok: false, error: "no such job" };
    try {
      const t = fs4.readFileSync(path3.join(this.jobsDir, `${id}.log`), "utf8").replace(/\x1b\[[0-9;]*[A-Za-z]/g, "");
      return { ok: true, text: t.slice(-Math.min(tail, 12e3)) || "(no output yet)" };
    } catch {
      return { ok: false, error: "no such job" };
    }
  }
  stop(id) {
    const j = this.jobs.get(id);
    if (!j) return { ok: false, error: "no such job" };
    if (j.pid && j.endedAt === void 0) {
      try {
        process.kill(-j.pid, "SIGKILL");
      } catch {
      }
    }
    return { ok: true, text: `stopped ${id}` };
  }
  /** the big red button */
  killAll() {
    this.killed = true;
    for (const j of this.jobs.values()) if (j.pid && j.endedAt === void 0) {
      try {
        process.kill(-j.pid, "SIGKILL");
      } catch {
      }
    }
  }
  resume() {
    this.killed = false;
  }
  // ------------------------------------------------------------------ scheduled jobs it controls (cron-like, every 10 minutes at the soonest)
  cronSet(cmd, everyMin, id) {
    const bad = this.guard(cmd);
    if (bad) return { ok: false, error: bad };
    const every = Math.max(10, Math.min(1440, Math.floor(everyMin) || 60));
    const ex = id ? this.cron.find((c) => c.id === id) : void 0;
    if (ex) {
      ex.cmd = cmd;
      ex.everyMin = every;
      this.save();
      return { ok: true, text: `updated ${ex.id}: every ${every} min` };
    }
    if (this.cron.length >= 5) return { ok: false, error: "at most 5 scheduled jobs; remove one first" };
    const e = { id: `c${this.seq++}`, cmd, everyMin: every, last: this.now() };
    this.cron.push(e);
    this.save();
    return { ok: true, text: `scheduled ${e.id}: every ${every} min: ${cmd.slice(0, 80)}` };
  }
  cronDel(id) {
    const n = this.cron.length;
    this.cron = this.cron.filter((c) => c.id !== id);
    this.save();
    return n === this.cron.length ? { ok: false, error: "no such scheduled job" } : { ok: true, text: `removed ${id}` };
  }
  cronList() {
    return this.cron.map((c) => `${c.id} every ${c.everyMin} min: ${c.cmd.slice(0, 100)}`).join("\n") || "no scheduled jobs";
  }
  /** call about once a minute */
  tick() {
    if (this.killed) return;
    for (const c of this.cron) if (this.now() - c.last >= c.everyMin * 6e4) {
      c.last = this.now();
      const r = this.start(c.cmd, c.id);
      if (!r.ok) c.last = this.now();
    }
    this.save();
  }
  startTimer() {
    if (!this.timer) {
      this.timer = setInterval(() => this.tick(), 6e4);
      this.timer.unref();
    }
  }
  stopTimer() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
  // ------------------------------------------------------------------ software
  async install(via, pkgs) {
    const list = pkgs.split(/[\s,]+/).filter(Boolean);
    if (!list.length || list.length > 8 || !list.every((p2) => PKG.test(p2) && !p2.startsWith("-"))) return { ok: false, error: "give up to 8 plain package names" };
    const p = list.join(" ");
    if (via === "apt") {
      const cmd = `set -e; mkdir -p "$TMPDIR/debs" && cd "$TMPDIR/debs"; want=$(apt-get -s -o Debug::NoLocking=1 install --no-install-recommends -y ${p} 2>/dev/null | awk '/^Inst /{print $2}'); [ -n "$want" ] || { echo "nothing new to install (already present, or not found)"; exit 0; }; echo "fetching: $want"; apt-get -o Debug::NoLocking=1 ${this.o.proxyPort ? `-o Acquire::http::Proxy=http://127.0.0.1:${this.o.proxyPort}/` : ""} download $want >/dev/null; for f in *.deb; do dpkg-deb -x "$f" "${this.root}"; done; rm -f ./*.deb; echo installed into the machine: $want`;
      return this.sh(cmd, 240);
    }
    if (via === "npm") return this.sh(`npm install -g --no-audit --no-fund ${p}`, 240);
    if (via === "pip") return this.sh(`python3 -m pip install --user --disable-pip-version-check ${p}`, 240);
    return { ok: false, error: "install via apt, npm or pip" };
  }
  // ------------------------------------------------------------------ snapshots and reset
  async snapshot(name) {
    if (!/^[a-z0-9][a-z0-9_-]{0,24}$/i.test(name)) return { ok: false, error: "snapshot names are short letters, numbers, - and _" };
    const have = fs4.readdirSync(this.snapDir).filter((f) => f.endsWith(".tgz")).sort();
    if (have.length >= 3 && !have.includes(`${name}.tgz`)) return { ok: false, error: "three snapshots already exist; restore or overwrite one" };
    const r = await this.run(["tar", "-czf", path3.join(this.snapDir, `${name}.tgz`), "-C", path3.dirname(this.home), "home", "root"]);
    return r.ok ? { ok: true, text: `snapshot ${name} saved` } : r;
  }
  snapshots() {
    return fs4.readdirSync(this.snapDir).filter((f) => f.endsWith(".tgz")).map((f) => f.replace(/\.tgz$/, ""));
  }
  async restore(name) {
    if (!this.snapshots().includes(name)) return { ok: false, error: "no such snapshot" };
    this.killAll();
    this.resume();
    fs4.rmSync(this.home, { recursive: true, force: true });
    fs4.rmSync(this.root, { recursive: true, force: true });
    const r = await this.run(["tar", "-xzf", path3.join(this.snapDir, `${name}.tgz`), "-C", path3.dirname(this.home)]);
    fs4.mkdirSync(path3.join(this.home, "site"), { recursive: true });
    fs4.mkdirSync(this.root, { recursive: true });
    return r.ok ? { ok: true, text: `restored ${name}` } : r;
  }
  /** a clean machine again (a snapshot of the old state is kept first) */
  async reset() {
    const s = await this.snapshot("before-reset").catch(() => null);
    this.killAll();
    this.resume();
    fs4.rmSync(this.home, { recursive: true, force: true });
    fs4.rmSync(this.root, { recursive: true, force: true });
    fs4.mkdirSync(path3.join(this.home, "site"), { recursive: true });
    fs4.mkdirSync(this.root, { recursive: true });
    this.cron = [];
    this.save();
    return { ok: true, text: s?.ok ? 'the machine is clean again (the old state is kept as the snapshot "before-reset")' : "the machine is clean again" };
  }
  run(argv) {
    return new Promise((done) => {
      const c = spawn(argv[0], argv.slice(1), { stdio: "ignore" });
      c.on("error", (e) => done({ ok: false, error: e.message }));
      c.on("close", (code) => done(code === 0 ? { ok: true } : { ok: false, error: `${argv[0]} failed (${code})` }));
    });
  }
  // ------------------------------------------------------------------ its own web page: ~/site, served read-only with no scripts
  siteFile(urlPath) {
    let rel = decodeURIComponent(urlPath.split("?")[0]).replace(/^\/+/, "");
    if (!rel || rel.endsWith("/")) rel += "index.html";
    if (rel.includes("..") || rel.includes("\0") || rel.split("/").some((s) => s.startsWith("."))) return null;
    const ext = path3.extname(rel).toLowerCase();
    const type = SITE_TYPES[ext];
    if (!type) return null;
    const f = path3.join(this.home, "site", rel);
    try {
      const real = fs4.realpathSync(f);
      const base = fs4.realpathSync(path3.join(this.home, "site"));
      if (!real.startsWith(base + path3.sep) || fs4.statSync(real).size > 2e6) return null;
      return { file: real, type };
    } catch {
      return null;
    }
  }
  siteFiles() {
    const out = [];
    const walk = (d, pre) => {
      try {
        for (const e of fs4.readdirSync(d, { withFileTypes: true })) {
          if (e.name.startsWith(".")) continue;
          if (e.isDirectory()) walk(path3.join(d, e.name), `${pre}${e.name}/`);
          else out.push(pre + e.name);
        }
      } catch {
      }
    };
    walk(path3.join(this.home, "site"), "");
    return out.slice(0, 50);
  }
  status() {
    return { running: this.running().length, cron: this.cron.length, diskMB: Math.round(this.diskBytes() / 1e6), snapshots: this.snapshots(), site: this.siteFiles(), stopped: this.killed, fakeRoot: !!this.o.fakeRoot };
  }
};

// server/src/resident/workstation/main.ts
var token = process.env.WS_TOKEN ?? "";
if (process.env.WS_TOKEN_STDIN === "1") {
  try {
    token = fs5.readFileSync(0, "utf8").trim();
  } catch {
    token = "";
  }
  try {
    fs5.closeSync(0);
  } catch {
  }
}
delete process.env.WS_TOKEN;
delete process.env.WS_TOKEN_STDIN;
if (token.length < 24) {
  console.error("Set WS_TOKEN (24+ characters).");
  process.exit(1);
}
var port = Number(process.env.WS_PORT ?? 8791);
var home = process.env.WS_HOME ?? path4.join(os4.homedir(), "workstation");
fs5.mkdirSync(home, { recursive: true, mode: 448 });
var deny = [...selfAddresses(), ...(process.env.WS_DENY ?? "").split(",").map((s) => s.trim()).filter(Boolean)];
var mode = process.env.WS_MODE === "chromium" ? "chromium" : "fetch";
var preflight = credentialExposure();
if (process.env.WS_SANDBOX) console.log(`[workstation] sandbox: ${process.env.WS_SANDBOX}; credentials this process can still read: ${preflight.length ? preflight.join(", ") : "none"}`);
var proxyStats;
var browser;
if (mode === "chromium" && preflight.length) {
  console.error(`[workstation] REFUSING to start a real browser: this account can read credentials (${preflight.join(", ")}). Run it as the sandbox user (ops/workstation/root-setup.sh). Falling back to the reader.`);
  mode = "fetch";
}
if (mode === "chromium") {
  const proxy = createEgressProxy({ deny });
  await new Promise((ok2) => proxy.server.listen(Number(process.env.WS_PROXY_PORT ?? 0), "127.0.0.1", ok2));
  const pport = proxy.server.address().port;
  proxyStats = () => ({ allowed: proxy.log.filter((l) => l.verdict === "allow").length, denied: proxy.log.filter((l) => l.verdict === "deny").length });
  const b = new PlaywrightBrowser({ proxy: `http://127.0.0.1:${pport}`, noSandbox: process.env.WS_NO_SANDBOX === "1", ...process.env.WS_PROFILE === "persist" ? { profileDir: path4.join(home, "browser-profile") } : {} });
  await b.start();
  browser = b;
} else browser = new FetchBrowser({ deny });
var aptHosts = () => {
  const out = /* @__PURE__ */ new Set();
  try {
    for (const f of ["/etc/apt/sources.list", ...fs5.readdirSync("/etc/apt/sources.list.d").map((x) => `/etc/apt/sources.list.d/${x}`)]) {
      const t = fs5.readFileSync(f, "utf8");
      for (const m of t.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)) out.add(m[1].toLowerCase());
    }
  } catch {
  }
  return [...out];
};
var sites = new SitePolicy(path4.join(home, "sites.json"), [...DEFAULT_SITES, ...aptHosts()]);
var machine;
var shellNet;
var llPy = path4.join(home, "bin", "landlock-exec.py");
if (process.env.WS_SANDBOX === "landlock" && fs5.existsSync(llPy)) {
  const sproxy = createEgressProxy({ deny, allow: (h) => sites.allows(h), maxPerSecond: 20, maxPerDay: 2e4 });
  const sport = Number(process.env.WS_SHELL_PROXY_PORT ?? Number(process.env.WS_PROXY_PORT ?? 0) + 1);
  await new Promise((ok2) => sproxy.server.listen(sport, "127.0.0.1", ok2));
  const nodeDir = path4.dirname(process.execPath);
  shellNet = () => ({ allowed: sproxy.log.filter((l) => l.verdict === "allow").length, denied: sproxy.log.filter((l) => l.verdict === "deny").length });
  const proot = path4.join(home, "bin", "proot");
  const fakeRoot = process.env.WS_FAKE_ROOT !== "off" && fs5.existsSync(proot) ? proot : void 0;
  machine = new Machine({
    fakeRoot,
    dir: path4.join(home, "machine"),
    proxyPort: sproxy.server.address().port,
    pathExtra: [nodeDir],
    confine: (argv, d) => ["/usr/bin/python3", llPy, ...["/usr", "/lib", "/lib64", "/bin", "/sbin", "/etc", "/var/lib/apt", "/var/lib/dpkg", path4.dirname(nodeDir), ...fakeRoot ? [path4.dirname(fakeRoot)] : []].flatMap((x) => ["--ro", x]), "--rw", "/dev", ...[d.home, d.root, d.tmp].flatMap((x) => ["--rw", x]), "--connect", String(sproxy.server.address().port), "--", ...argv]
  });
  machine.startTimer();
  console.log(`[workstation] machine ready (${path4.join(home, "machine")}${fakeRoot ? ", fake root via proot" : ""}), shell network via policy proxy on :${sproxy.server.address().port}`);
}
var ws = createWorkstation({ token, browser, workspace: home, preflight, proxyStats, machine, sites, shellNet, sandbox: process.env.WS_SANDBOX, get: (u, x) => safeGet(u, { deny, ...x?.json ? { accept: "application/json" } : {} }) });
ws.server.listen(port, "127.0.0.1", () => console.log(`[workstation] ${browser.name} browser, workspace ${home}, listening on 127.0.0.1:${port}${fs5.existsSync(ws.stopFile) ? " (FROZEN: remove the STOP file to resume)" : ""}`));
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => {
  void ws.close().finally(() => process.exit(0));
});
