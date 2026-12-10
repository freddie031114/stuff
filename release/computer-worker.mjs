import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);

// server/src/resident/computer-worker.ts
import http from "node:http";
import { timingSafeEqual } from "node:crypto";

// server/src/resident/outside/hardno.ts
var ADULT = /(porn|xxx|xvideos|onlyfans|redtube|hentai|nsfw|camgirl|escort|erotic|adult-?(site|content)|\bsex\b)/i;
var GAMBLING = /(casino|betting|bet365|sportsbet|poker|slots?\b|gambl|lottery|jackpot|roulette|bookmaker)/i;
var CRYPTO = /(crypto|bitcoin|binance|coinbase|ethereum|\bnft\b|defi\b|airdrop|memecoin|metamask|kraken|bybit)/i;
var BLOCKED_HOSTS = /* @__PURE__ */ new Set();
var CAPTCHA = /(captcha|recaptcha|hcaptcha|turnstile|i am not a robot|verify (that )?you are (a )?human|are you a robot)/i;
var FAKE_VERIFY = /(upload (a )?(photo of )?(your )?(id|passport|licen[cs]e)|verify (your )?identity with|selfie verification|sms code|phone (number )?verification|fake (phone|number|id))/i;
var CARD = /(card[ -_]?number|cvv|cvc|expiry|expiration|\b(?:\d[ -]?){13,19}\b)/i;
var DOWNLOAD = /(\.exe\b|\.msi\b|\.dmg\b|\.apk\b|\.sh\b|\.bat\b|\.ps1\b|\.jar\b|\.zip\b|\.scr\b|download and (run|install|execute)|javascript:|data:text\/html|chrome-extension:|<script)/i;
var BAN = /(ban (evasion|evade)|new account after (a )?ban|circumvent (the )?ban|got banned|was banned|appeal.*another account|bypass (the )?(block|ban))/i;
var REAL_PERSON = /(impersonat|pretend to be (a )?(real )?(person|human)|log ?in as (my|their|his|her|someone)|someone else'?s account|their password|steal|phish)/i;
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
function checkTask(t, extraDeny = []) {
  const u = checkUrl(/^https?:/.test(t.site) ? t.site : "https://" + t.site, extraDeny);
  if (!u.ok) return u;
  if (t.flags?.afterBan || BAN.test(t.purpose)) return { ok: false, reason: "ban evasion is never done" };
  if (t.flags?.forPerson || REAL_PERSON.test(t.purpose)) return { ok: false, reason: "accounts for real people, or logging in as them, are never made" };
  if (t.flags?.captchaSeen || CAPTCHA.test(t.purpose)) return { ok: false, reason: "a CAPTCHA appeared: it will not be solved. Ask a human instead.", needsHuman: true };
  for (const s of t.steps) {
    if (s.do === "eval" || s.do === "download") return { ok: false, reason: "running or downloading code from a web page is never done" };
    if (s.do === "goto") {
      const v = checkUrl(s.url ?? "", extraDeny);
      if (!v.ok) return v;
    }
    if (s.do === "type" && s.text && CARD.test(`${s.target ?? ""} ${s.text}`) && s.secretId === void 0) return { ok: false, reason: "card details are never typed anywhere" };
    if (s.do === "type" && CARD.test(s.target ?? "")) return { ok: false, reason: "card details are never typed anywhere" };
    if (s.text && FAKE_VERIFY.test(s.text)) return { ok: false, reason: "fake verification is never attempted" };
    if (s.text && DOWNLOAD.test(s.text)) return { ok: false, reason: "code is never pasted or run" };
  }
  return { ok: true };
}
function checkPageText(text) {
  if (CAPTCHA.test(text)) return { ok: false, reason: "a CAPTCHA appeared: stopping and asking a human", needsHuman: true };
  if (FAKE_VERIFY.test(text)) return { ok: false, reason: "the site asks for identity verification: stopping and asking a human", needsHuman: true };
  return { ok: true };
}

// server/src/resident/computer-worker.ts
var PLAYWRIGHT = "playwright";
var MAX_STEPS = 20;
var STEP_MS = 1e4;
async function runTask(task, opts) {
  const v = checkTask(task);
  if (!v.ok && !(opts.allowLocal && /private or local/.test(v.reason ?? ""))) return { ok: false, reason: v.reason, needsHuman: v.needsHuman, steps: 0 };
  if (task.steps.length > MAX_STEPS) return { ok: false, reason: "too many steps", steps: 0 };
  const pw = opts.launch ? await opts.launch() : await (await import(PLAYWRIGHT)).chromium.launch({ headless: true, args: process.env.RESIDENT_WORKER_NO_SANDBOX ? ["--no-sandbox"] : [] });
  const ctx = await pw.newContext({ acceptDownloads: false, javaScriptEnabled: true, permissions: [], serviceWorkers: "block" });
  const page = await ctx.newPage();
  await page.route("**/*", (route) => {
    const url = route.request().url();
    if (/^(data|blob|file|chrome|about):/.test(url) && url !== "about:blank") return route.abort();
    const c = checkUrl(url);
    if (!c.ok && !(opts.allowLocal && /private or local/.test(c.reason ?? ""))) return route.abort();
    return route.continue();
  });
  page.on("download", (d) => d.cancel().catch(() => {
  }));
  page.on("dialog", (d) => d.dismiss().catch(() => {
  }));
  let n = 0, text = "";
  try {
    for (const s of task.steps) {
      n++;
      if (s.do === "goto") {
        const c = checkUrl(s.url ?? "");
        if (!c.ok && !(opts.allowLocal && /private or local/.test(c.reason ?? ""))) return { ok: false, reason: c.reason, steps: n };
        await page.goto(s.url, { timeout: STEP_MS, waitUntil: "domcontentloaded" });
      } else if (s.do === "click") await page.getByText(s.target ?? "", { exact: false }).first().click({ timeout: STEP_MS });
      else if (s.do === "type") await page.getByLabel(s.target ?? "", { exact: false }).first().fill(s.text ?? "", { timeout: STEP_MS });
      else if (s.do === "wait") await page.waitForTimeout(Math.min(3e3, Number(s.text) || 500));
      text = String(await page.innerText("body", { timeout: STEP_MS }).catch(() => "")).slice(0, 4e3);
      const pv = checkPageText(text);
      if (!pv.ok) return { ok: false, reason: pv.reason, needsHuman: pv.needsHuman, steps: n, pageText: text.slice(0, 400) };
    }
    const handle = task.steps.find((s) => s.do === "type" && /user|handle|name/i.test(s.target ?? ""))?.text;
    const made = task.purpose.startsWith("create account") && /welcome|account (is )?(created|ready)|check your email|verify your email/i.test(text);
    return { ok: true, steps: n, pageText: text.slice(0, 1500), created: made && handle ? { handle } : void 0 };
  } catch (e) {
    return { ok: false, reason: `the page did not behave (${e.message.split("\n")[0].slice(0, 120)})`, steps: n, pageText: text.slice(0, 300) };
  } finally {
    await ctx.close().catch(() => {
    });
    await pw.close().catch(() => {
    });
  }
}
function createWorker(opts) {
  let busy = false;
  return http.createServer((req, res) => {
    const send = (code, body) => {
      res.statusCode = code;
      res.setHeader("content-type", "application/json");
      res.end(JSON.stringify(body));
    };
    const got = Buffer.from((req.headers.authorization ?? "").replace(/^Bearer /, "")), want = Buffer.from(opts.token);
    if (got.length !== want.length || !timingSafeEqual(got, want)) return send(401, { error: "bad token" });
    if (req.method !== "POST" || req.url !== "/run") return send(404, { error: "not found" });
    if (busy) return send(429, { error: "busy" });
    let b = "";
    req.on("data", (c) => {
      b += c;
      if (b.length > 1e5) req.destroy();
    });
    req.on("end", async () => {
      busy = true;
      try {
        send(200, await runTask(JSON.parse(b), opts));
      } catch (e) {
        send(400, { ok: false, reason: e.message, steps: 0 });
      } finally {
        busy = false;
      }
    });
  });
}
if (process.argv[1] && /computer-worker\.(ts|js)$/.test(process.argv[1])) {
  const token = process.env.RESIDENT_COMPUTER_TOKEN ?? "";
  if (token.length < 16) {
    console.error("Set RESIDENT_COMPUTER_TOKEN (16+ characters).");
    process.exit(1);
  }
  const port = Number(process.env.RESIDENT_WORKER_PORT ?? 8099), host = process.env.RESIDENT_WORKER_HOST ?? "127.0.0.1";
  createWorker({ token }).listen(port, host, () => console.log(`[computer-worker] listening on ${host}:${port}`));
}
export {
  createWorker,
  runTask
};
