import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);

// server/src/resident/workstation/main.ts
import fs2 from "node:fs";
import os4 from "node:os";
import path3 from "node:path";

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
var API_NAMES = ["weather", "iss", "space", "news", "hn"];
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
    default:
      throw new ToolRefused(`there is no tool called ${name} (try ${API_NAMES.join(", ")})`);
  }
}

// server/src/resident/workstation/worker.ts
import http2 from "node:http";
import fs from "node:fs";
import os2 from "node:os";
import path from "node:path";
import { randomBytes, timingSafeEqual } from "node:crypto";

// server/src/resident/workstation/net.ts
import dns from "node:dns";
import http from "node:http";
import https from "node:https";

// server/src/resident/workstation/policy.ts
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
function checkTarget(host, port2, extraDeny = []) {
  if (!ALLOWED_PORTS.has(port2)) return { ok: false, reason: `port ${port2} is not allowed (only web ports)` };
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

// server/src/resident/workstation/types.ts
var ACTIONS = ["open", "click", "type", "submit", "scroll", "back", "read", "screenshot", "save", "download", "write_file", "read_file", "list_files", "search", "feed", "wiki", "api"];
function isAction(a) {
  if (!a || typeof a !== "object" || !ACTIONS.includes(a.do)) return false;
  const s = (v, max = 2e3) => typeof v === "string" && v.length <= max;
  switch (a.do) {
    case "open":
      return s(a.url, 600);
    case "click":
      return (a.link === void 0 || Number.isInteger(a.link)) && (a.text === void 0 || s(a.text, 120)) && (a.confirm === void 0 || s(a.confirm, 80)) && (a.link !== void 0 || a.text !== void 0);
    case "type":
      return s(a.field, 80) && s(a.text, 500);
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
      fs.accessSync(p, fs.constants.R_OK);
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
  fs.mkdirSync(path.join(o.workspace, "files"), { recursive: true });
  fs.mkdirSync(path.join(o.workspace, "log"), { recursive: true });
  const tokens = /* @__PURE__ */ new Map();
  const log = [];
  let busy = false, lastShot = null, lastShotAt = 0, lastAt = 0;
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
  const stopped = () => fs.existsSync(stopFile);
  const filesDir = path.join(o.workspace, "files");
  const safeName = (p) => {
    const n = p.replace(/^\/+/, "");
    if (!/^[A-Za-z0-9][A-Za-z0-9._\-/]{0,79}$/.test(n) || n.includes("..") || !WS_EXT.test(n)) throw new Refused("file names are plain letters, numbers, dots and dashes ending in .txt, .md, .csv or .json");
    const full = path.resolve(filesDir, n);
    if (!full.startsWith(filesDir + path.sep)) throw new Refused("that path is outside the workspace");
    return full;
  };
  const dirSize = (d) => fs.readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? dirSize(path.join(d, e.name)) : fs.statSync(path.join(d, e.name)).size), 0);
  const listFiles = (d = filesDir, pre = "") => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? listFiles(path.join(d, e.name), pre + e.name + "/") : [pre + e.name]).slice(0, 200);
  const saveFile = (name, data, tidy = true) => {
    const full = safeName(tidy ? name.replace(/[^A-Za-z0-9._\-/]/g, "_").slice(0, 79) : name);
    const bytes = Buffer.byteLength(data);
    if (bytes > 5e6) throw new Refused("that file is too big");
    if (dirSize(filesDir) + bytes > MAX_WORKSPACE_BYTES) throw new Refused("the workspace is full");
    fs.mkdirSync(path.dirname(full), { recursive: true });
    fs.writeFileSync(full, data);
    return path.relative(filesDir, full);
  };
  const record = (a, ok2, note) => {
    const target = a.do === "type" ? a.field : "query" in a ? a.query : "title" in a ? a.title : a.do === "api" ? `${a.name} ${a.arg ?? ""}` : "url" in a ? a.url : "text" in a && a.text && a.do !== "write_file" ? String(a.text) : "link" in a ? `link ${a.link}` : "field" in a ? a.field : "name" in a ? a.name : "path" in a ? a.path : "";
    const e = { ts: now(), do: a.do, target: String(target).slice(0, 120), ok: ok2, ...note ? { note: note.slice(0, 120) } : {} };
    log.push(e);
    if (log.length > 200) log.shift();
    try {
      fs.appendFileSync(path.join(o.workspace, "log", `actions-${new Date(now()).toISOString().slice(0, 10)}.jsonl`), JSON.stringify(e) + "\n");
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
          const r = screened(await B.type(a.field, a.text));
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
          if (s) {
            lastShot = s;
            lastShotAt = now();
          }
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
          const t = fs.readFileSync(safeName(a.path), "utf8").slice(0, 4e3);
          return { ok: true, text: pageForModel(t).text };
        }
        case "list_files":
          return { ok: true, files: listFiles() };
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
      const res = await Promise.race([perform(raw), new Promise((ok2) => setTimeout(() => ok2({ ok: false, error: "that took too long and was stopped" }), o.actionTimeoutMs ?? 25e3))]);
      record(raw, res.ok || !!res.needsApproval, res.error ?? (res.needsApproval ? "waiting for approval" : void 0));
      if (res.ok && ["open", "click", "back", "scroll", "type"].includes(raw.do)) {
        const s = await o.browser.screenshot().catch(() => null);
        if (s) {
          lastShot = s;
          lastShotAt = now();
        }
      }
      return res;
    } finally {
      busy = false;
    }
  }
  const state = () => ({ mode: o.browser.name, stopped: stopped(), ...o.browser.current(), actionsToday: limiter.used, busy, lastActionAt: lastAt, log: log.slice(-60), files: listFiles(), preflight: o.preflight ?? [], ...o.proxyStats ? { proxy: o.proxyStats() } : {} });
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
      fs.writeFileSync(stopFile, new Date(now()).toISOString());
      return send(200, { stopped: true });
    }
    if (req.method === "POST" && req.url === "/resume") {
      fs.rmSync(stopFile, { force: true });
      return send(200, { stopped: false });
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
    server.close();
    await o.browser.close();
  } };
}

// server/src/resident/workstation/chromium.ts
import os3 from "node:os";
import path2 from "node:path";
import { createRequire } from "node:module";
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
    this.pw = this.o.launch ? await this.o.launch() : await (await loadPlaywright()).chromium.launch({
      headless: true,
      proxy: { server: this.o.proxy },
      args: ["--force-webrtc-ip-handling-policy=disable_non_proxied_udp", "--disable-webrtc-hw-encoding", "--disable-dev-shm-usage", "--disable-extensions", "--disable-background-networking", "--disable-sync", "--no-first-run", ...this.o.noSandbox ? ["--no-sandbox"] : []]
    });
    this.ctx = await this.pw.newContext({ viewport: { width: this.o.width ?? 1024, height: this.o.height ?? 640 }, acceptDownloads: true, serviceWorkers: "block", permissions: [], javaScriptEnabled: true, userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36 TheResident/1.0 (an AI)" });
    await this.ctx.route("**/*", (route) => {
      const req = route.request();
      const u = req.url();
      if (/^(data|blob):/.test(u)) return route.continue();
      if (!/^https?:/.test(u)) return route.abort();
      if (!checkUrl(u).ok) return route.abort();
      return route.continue();
    });
    this.ctx.on("page", (p) => {
      if (this.page && p !== this.page) void p.close().catch(() => {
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
  async type(field, text2) {
    if (SECRET_FIELD.test(field) || SECRET_FIELD.test(text2)) throw new Refused("passwords, codes and card details are never typed");
    const safe = field.replace(/[^A-Za-z0-9_-]/g, "");
    const loc = this.page.getByLabel(field, { exact: false }).or(this.page.getByPlaceholder(field, { exact: false })).or(safe ? this.page.locator(`input[name="${safe}"],textarea[name="${safe}"],input[id="${safe}"]`) : this.page.locator("x-none")).first();
    if (!await loc.count()) throw new Refused("I cannot find that field");
    if (await loc.getAttribute("type").catch(() => "") === "password") throw new Refused("passwords are never typed");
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
  async screenshot() {
    try {
      return await this.page.screenshot({ type: "jpeg", quality: 55 });
    } catch {
      return null;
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

// server/src/resident/workstation/main.ts
var token = process.env.WS_TOKEN ?? "";
if (process.env.WS_TOKEN_STDIN === "1") {
  try {
    token = fs2.readFileSync(0, "utf8").trim();
  } catch {
    token = "";
  }
  try {
    fs2.closeSync(0);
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
var home = process.env.WS_HOME ?? path3.join(os4.homedir(), "workstation");
fs2.mkdirSync(home, { recursive: true, mode: 448 });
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
  const b = new PlaywrightBrowser({ proxy: `http://127.0.0.1:${pport}`, noSandbox: process.env.WS_NO_SANDBOX === "1" });
  await b.start();
  browser = b;
} else browser = new FetchBrowser({ deny });
var ws = createWorkstation({ token, browser, workspace: home, preflight, proxyStats, get: (u, x) => safeGet(u, { deny, ...x?.json ? { accept: "application/json" } : {} }) });
ws.server.listen(port, "127.0.0.1", () => console.log(`[workstation] ${browser.name} browser, workspace ${home}, listening on 127.0.0.1:${port}${fs2.existsSync(ws.stopFile) ? " (FROZEN: remove the STOP file to resume)" : ""}`));
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => {
  void ws.close().finally(() => process.exit(0));
});
