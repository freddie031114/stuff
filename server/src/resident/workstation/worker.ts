import { webSearch, readFeed, wikiPage, apiTool, ToolRefused, type Synth, type Get } from './tools.js';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { checkUrl } from '../outside/hardno.js';
import { Refused, NeedsApproval, FetchBrowser, Pager, type Browser } from './browser.js';
import { safeGet } from './net.js';
import { isWallPage } from '../places.js';
import { ActionLimiter, pageForModel, type SitePolicy } from './policy.js';
import type { Machine } from './machine.js';
import { isAction, type WsAction, type WsResult, type WsState, type WsView } from './types.js';

/**
 * The workstation worker: runs on the sandbox machine (never on the VPN server) and listens on loopback only.
 * One browser, one action at a time. Every action is: checked (token, STOP file, limits, hard no's) -> performed -> logged.
 * What leaves the worker is already screened: page text goes through the untrusted-text filter and is never an instruction.
 * Anything with outward effect (submitting, posting, logging in, buying, risky downloads) returns `needsApproval` with a screenshot
 * and a single-use token; it only happens when the same action is sent again with that token after the owner approved.
 */
export interface WorkerOpts {
  token: string; browser: Browser; workspace: string; stopFile?: string; limiter?: ActionLimiter; now?: () => number;
  /** how the information tools fetch (default: the policy-checked safeGet) */
  get?: Get;
  /** the Resident's own machine (shell, files, jobs); absent in reader mode */
  machine?: Machine; sites?: SitePolicy; sandbox?: string; shellNet?: () => { allowed: number; denied: number };
  actionTimeoutMs?: number; preflight?: string[]; proxyStats?: () => { allowed: number; denied: number };
}
const WS_EXT = /\.(txt|md|csv|json)$/i;
const MAX_WORKSPACE_BYTES = 50_000_000;

/** Places a credential could be lying around for a browser process to find. A real browser is refused if any is readable. */
export function credentialExposure(home = os.homedir(), env: NodeJS.ProcessEnv = process.env): string[] {
  const found: string[] = [];
  const readable = (p: string) => { try { fs.accessSync(p, fs.constants.R_OK); return true; } catch { return false; } };
  for (const f of ['.ssh/id_rsa', '.ssh/id_ed25519', '.ssh/id_ecdsa', '.aws/credentials', '.config/gh/hosts.yml', '.netrc', '.ntfy-topic', '.claude/.credentials.json', '.git-credentials', '.npmrc']) if (readable(path.join(home, f))) found.push(`~/${f}`);
  for (const f of ['/etc/resident/resident.env', '/root/.ssh/id_ed25519']) if (readable(f)) found.push(f);
  for (const k of Object.keys(env)) if (/(KEY|TOKEN|SECRET|PASSWORD|PASSWD)/i.test(k) && env[k]) found.push(`env ${k}`);
  return found;
}

export function createWorkstation(o: WorkerOpts) {
  const now = o.now ?? Date.now;
  const limiter = o.limiter ?? new ActionLimiter(20, 1500, now);
  const stopFile = o.stopFile ?? path.join(o.workspace, 'STOP');
  fs.mkdirSync(path.join(o.workspace, 'files'), { recursive: true }); fs.mkdirSync(path.join(o.workspace, 'log'), { recursive: true });
  const tokens = new Map<string, { action: string; url: string; exp: number }>();
  const log: WsState['log'] = [];
  let busy = false, lastShot: Buffer | null = null, lastShotAt = 0, lastAt = 0, shotNote = '';
  /** keep a picture as the public screen only when it is clean (no consent or sign-up overlay left) and is not a challenge page; otherwise keep the last good one */
  const keepShot = (s: Buffer | null, view?: { title: string; text: string }) => {
    if (!s) return;
    const wall = !!view && isWallPage(view.title, view.text), dirty = o.browser.lastShotClean === false;
    if (wall || dirty) { shotNote = wall ? 'that page showed a wall, so this is the last clear picture' : 'a banner covered the page, so this is the last clear picture'; return; }
    lastShot = s; lastShotAt = now(); shotNote = '';
  };

  const get: Get = o.get ?? ((u, x) => safeGet(u, x?.json ? { accept: 'application/json' } : {}));
  /** an information page (search results, a feed...) shown instead of a web page until the next open/click/back */
  let synth: { s: Synth; pager: Pager } | null = null;
  const synthView = (): WsView => ({ url: synth!.s.url, title: synth!.s.title, text: synth!.pager.slice(), links: synth!.s.links, page: synth!.pager.page, pages: synth!.pager.pages, forms: 0 });
  const show = (s: Synth): WsResult => { const pager = new Pager(); pager.set(s.text); synth = { s, pager }; const r = screened(synthView()); return { ok: true, view: r.view, flagged: r.flagged }; };
  const stopped = () => fs.existsSync(stopFile);
  const filesDir = path.join(o.workspace, 'files');
  const safeName = (p: string) => { const n = p.replace(/^\/+/, ''); if (!/^[A-Za-z0-9][A-Za-z0-9._\-/]{0,79}$/.test(n) || n.includes('..') || !WS_EXT.test(n)) throw new Refused('file names are plain letters, numbers, dots and dashes ending in .txt, .md, .csv or .json'); const full = path.resolve(filesDir, n); if (!full.startsWith(filesDir + path.sep)) throw new Refused('that path is outside the workspace'); return full; };
  const dirSize = (d: string): number => fs.readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? dirSize(path.join(d, e.name)) : fs.statSync(path.join(d, e.name)).size), 0);
  const listFiles = (d = filesDir, pre = ''): string[] => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? listFiles(path.join(d, e.name), pre + e.name + '/') : [pre + e.name])).slice(0, 200);
  /** name, size and time for each saved file (shown in the Computer tab) */
  const fileInfo = (): Array<{ name: string; size: number; at: number }> => listFiles().map((n) => { try { const st = fs.statSync(path.join(filesDir, n)); return { name: n, size: st.size, at: st.mtimeMs }; } catch { return { name: n, size: 0, at: 0 }; } }).sort((a, b) => b.at - a.at);
  const saveFile = (name: string, data: Buffer | string, tidy = true) => {
    const full = safeName(tidy ? name.replace(/[^A-Za-z0-9._\-/]/g, '_').slice(0, 79) : name);
    const bytes = Buffer.byteLength(data as any);
    if (bytes > 5_000_000) throw new Refused('that file is too big');
    if (dirSize(filesDir) + bytes > MAX_WORKSPACE_BYTES) throw new Refused('the workspace is full');
    fs.mkdirSync(path.dirname(full), { recursive: true }); fs.writeFileSync(full, data);
    return path.relative(filesDir, full);
  };
  const record = (a: WsAction, ok: boolean, note?: string) => {
    const target = a.do === 'sh' ? a.cmd.replace(/\s+/g, ' ') : a.do === 'put' || a.do === 'cat' || a.do === 'edit' ? a.path : a.do === 'install' ? `${a.via} ${a.pkgs}` : a.do === 'type' ? a.field : 'query' in a ? a.query : 'title' in a ? a.title : a.do === 'api' ? `${a.name} ${a.arg ?? ''}` : 'url' in a ? a.url : 'text' in a && (a as any).text && a.do !== 'write_file' ? String((a as any).text) : 'link' in a ? `link ${(a as any).link}` : 'field' in a ? a.field : 'name' in a ? (a as any).name : 'path' in a ? (a as any).path : '';
    const e = { ts: now(), do: a.do, target: String(target).slice(0, 120), ok, ...(note ? { note: note.slice(0, 120) } : {}) };
    log.push(e); if (log.length > 200) log.shift();
    try { fs.appendFileSync(path.join(o.workspace, 'log', `actions-${new Date(now()).toISOString().slice(0, 10)}.jsonl`), JSON.stringify(e) + '\n'); } catch { /* the log is best effort */ }
  };
  const screened = (v: WsView): { view: WsView; flagged: string[] } => {
    const s = pageForModel(v.text);
    return { view: { ...v, title: pageForModel(v.title).text.slice(0, 120), text: s.text, links: v.links.map((l) => ({ ...l, text: pageForModel(l.text).text.slice(0, 80) })) }, flagged: s.flagged };
  };
  const issue = async (action: string, desc: string, kind: 'submit' | 'click' | 'download'): Promise<WsResult> => {
    const token = randomBytes(12).toString('hex'); const cur = o.browser.current();
    tokens.set(token, { action, url: cur.url, exp: now() + 30 * 60_000 });
    for (const [k, v] of tokens) if (v.exp < now()) tokens.delete(k);
    const shot = await o.browser.screenshot().catch(() => null);
    return { ok: false, needsApproval: { token, kind, description: desc, url: cur.url, ...(shot ? { screenshot: shot.toString('base64') } : {}) } };
  };
  const redeem = (token: string | undefined, action: string): boolean => {
    if (!token) return false; const t = tokens.get(token);
    if (!t || t.exp < now() || t.action !== action || t.url !== o.browser.current().url) return false;
    tokens.delete(token); return true;
  };

  /** everything on the machine: untrusted output goes through the same screen as web pages before the Resident reads it */
  async function machineAction(a: WsAction): Promise<WsResult> {
    const M = o.machine; if (!M) return { ok: false, error: 'this workstation has no machine (reader mode)' };
    const out = (r: { ok: boolean; text?: string; error?: string; job?: string }): WsResult => { const t = r.text ? pageForModel(r.text) : null; return { ok: r.ok, ...(t ? { text: t.text, flagged: t.flagged } : {}), ...(r.error ? { error: r.error } : {}) }; };
    switch (a.do) {
      case 'sh': return out(a.bg ? M.start(a.cmd) : await M.sh(a.cmd, a.secs ?? 60));
      case 'jobs': return out({ ok: true, text: `${M.jobList()}\n--- scheduled:\n${M.cronList()}` });
      case 'job_log': return out(M.log(a.id));
      case 'job_stop': return out(M.stop(a.id));
      case 'put': return out(M.put(a.path, a.text));
      case 'cat': return out(M.cat(a.path));
      case 'ls': return out(M.ls(a.path));
      case 'edit': return out(M.edit(a.path, a.old, a.new));
      case 'install': return out(await M.install(a.via, a.pkgs));
      case 'cron': return out(a.remove && a.id ? M.cronDel(a.id) : a.cmd ? M.cronSet(a.cmd, a.every_min ?? 60, a.id) : { ok: true, text: M.cronList() });
      case 'snapshot': return out(await M.snapshot(a.name));
      case 'restore': return out(await M.restore(a.name));
      case 'reset': return out(await M.reset());
      default: return { ok: false, error: 'not a machine action' };
    }
  }

  async function perform(a: WsAction): Promise<WsResult> {
    const B = o.browser;
    try {
      switch (a.do) {
        case 'search': return show(await webSearch(a.query, get));
        case 'feed': return show(await readFeed(a.url, get));
        case 'wiki': return show(await wikiPage(a.title, get));
        case 'api': return show(await apiTool(a.name, a.arg ?? '', get));
        case 'open': { synth = null; const r = screened(await B.open(a.url)); return { ok: true, view: r.view, flagged: r.flagged }; }
        case 'read': { const r = screened(synth ? synthView() : B.read()); return { ok: true, view: r.view, flagged: r.flagged }; }
        case 'scroll': { if (synth) synth.pager.scroll(a.dy); const r = screened(synth ? synthView() : B.scroll(a.dy)); return { ok: true, view: r.view, flagged: r.flagged }; }
        case 'back': { if (synth) { synth = null; const r = screened(B.read()); return { ok: true, view: r.view, flagged: r.flagged }; } const r = screened(await B.back()); return { ok: true, view: r.view, flagged: r.flagged }; }
        case 'type': { const r = screened(await B.type(a.field, a.text, a.vault === true)); return { ok: true, view: r.view, flagged: r.flagged }; }
        case 'click': {
          if (synth) { const l = a.link !== undefined ? synth.s.links.find((x) => x.n === a.link) : synth.s.links.find((x) => x.text.toLowerCase().includes((a.text ?? '').toLowerCase())); if (!l) throw new Refused('there is no such link here'); synth = null; const r = screened(await B.open(l.href)); return { ok: true, view: r.view, flagged: r.flagged }; }
          const key = `click:${a.link ?? ''}:${a.text ?? ''}`;
          try { const r = screened(await B.click({ link: a.link, text: a.text }, redeem(a.confirm, key))); return { ok: true, view: r.view, flagged: r.flagged }; }
          catch (e) { if (e instanceof NeedsApproval) return issue(key, e.description, e.kind); throw e; }
        }
        case 'submit': {
          try { const r = screened(await B.submit(redeem(a.confirm, 'submit'))); return { ok: true, view: r.view, flagged: r.flagged }; }
          catch (e) { if (e instanceof NeedsApproval) return issue('submit', e.description, e.kind); throw e; }
        }
        case 'download': {
          if (!B.download) throw new Refused('downloads need the full browser, which is not switched on');
          const key = `download:${a.link}`;
          try { const f = await B.download(a.link, redeem((a as any).confirm, key), (n, d) => saveFile(n, d)); return { ok: true, text: `saved ${f}`, files: listFiles() }; }
          catch (e) { if (e instanceof NeedsApproval) return issue(key, e.description, e.kind); throw e; }
        }
        case 'screenshot': { const s = await B.screenshot(); keepShot(s); return { ok: !!s, text: s ? 'screenshot taken' : 'this browser has no screen' }; }
        case 'save': { const r = B.read(); const f = saveFile(a.name.endsWith('.txt') || a.name.endsWith('.md') ? a.name : `${a.name}.txt`, `${r.title}\n${r.url}\n\n${pageForModel(r.text).text}\n`); return { ok: true, text: `saved ${f}`, files: listFiles() }; }
        case 'write_file': { const f = saveFile(a.path, pageForModel(a.text).text, false); return { ok: true, text: `saved ${f}`, files: listFiles() }; }
        case 'read_file': { const t = fs.readFileSync(safeName(a.path), 'utf8').slice(0, 4000); return { ok: true, text: pageForModel(t).text }; }
        case 'list_files': return { ok: true, files: listFiles() };
        case 'sh': case 'jobs': case 'job_log': case 'job_stop': case 'put': case 'cat': case 'ls': case 'edit': case 'install': case 'cron': case 'snapshot': case 'restore': case 'reset': return await machineAction(a);
      }
    } catch (e) {
      if (e instanceof Refused || e instanceof ToolRefused) return { ok: false, error: e.message };
      return { ok: false, error: `that did not work (${(e as Error).message.split('\n')[0].slice(0, 100)})` };
    }
  }

  async function act(raw: unknown): Promise<WsResult> {
    if (!isAction(raw)) return { ok: false, error: 'not a valid action' };
    if (stopped()) return { ok: false, stopped: true, error: 'the workstation is frozen by the owner' };
    if (busy) return { ok: false, error: 'busy with another action' };
    const lim = limiter.allow(); if (!lim.ok) return { ok: false, error: lim.why };
    if ('url' in raw) { const v = checkUrl(raw.url); if (!v.ok) { record(raw, false, v.reason); return { ok: false, error: v.reason }; } }
    busy = true; lastAt = now();
    try {
      const res = await Promise.race([perform(raw), new Promise<WsResult>((ok) => setTimeout(() => ok({ ok: false, error: 'that took too long and was stopped' }), (['sh', 'install', 'snapshot', 'restore', 'reset'].includes(raw.do) ? 310_000 : (o.actionTimeoutMs ?? 25_000))))]);
      record(raw, res.ok || !!res.needsApproval, res.error ?? (res.needsApproval ? 'waiting for approval' : undefined));
      // keep a fresh screen for anyone watching
      if (res.ok && ['open', 'click', 'back', 'scroll', 'type'].includes(raw.do)) { const s = await o.browser.screenshot().catch(() => null); keepShot(s, res.view); }
      return res;
    } finally { busy = false; }
  }

  const state = (): WsState => ({ ...(o.machine ? { machine: { ...o.machine.status(), sandbox: o.sandbox ?? 'none', sites: o.sites?.view() ?? { allowed: [], any: false, defaults: [] }, shellNet: o.shellNet?.() ?? { allowed: 0, denied: 0 } } } : {}), mode: o.browser.name, shotNote, hasShot: !!lastShot, stopped: stopped(), ...o.browser.current(), actionsToday: limiter.used, busy, lastActionAt: lastAt, log: log.slice(-60), files: listFiles(), fileInfo: fileInfo(), preflight: o.preflight ?? [], ...(o.proxyStats ? { proxy: o.proxyStats() } : {}) });

  const server = http.createServer((req, res) => {
    const send = (code: number, body: unknown) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(body)); };
    const got = Buffer.from((req.headers.authorization ?? '').replace(/^Bearer /, '')), want = Buffer.from(o.token);
    if (got.length !== want.length || !timingSafeEqual(got, want)) return send(401, { error: 'bad token' });
    if (req.method === 'GET' && req.url === '/state') return send(200, state());
    if (req.method === 'GET' && req.url === '/screen') { if (!lastShot) { res.statusCode = 204; return res.end(); } res.setHeader('content-type', 'image/jpeg'); res.setHeader('x-shot-at', String(lastShotAt)); return res.end(lastShot); }
    if (req.method === 'POST' && req.url === '/stop') { fs.writeFileSync(stopFile, new Date(now()).toISOString()); o.machine?.killAll(); return send(200, { stopped: true }); }
    if (req.method === 'POST' && req.url === '/resume') { fs.rmSync(stopFile, { force: true }); o.machine?.resume(); return send(200, { stopped: false }); }
    if (req.method === 'GET' && req.url?.startsWith('/site/')) {
      const f = o.machine?.siteFile(req.url.slice(5)); if (!f || stopped()) return send(404, { error: 'not found' });
      res.statusCode = 200; res.setHeader('content-type', f.type); return res.end(fs.readFileSync(f.file));
    }
    if (req.method === 'POST' && req.url === '/machine/sites') {
      let b = ''; req.on('data', (c) => { b += c; if (b.length > 5000) req.destroy(); });
      req.on('end', () => {
        let j: any; try { j = JSON.parse(b); } catch { return send(400, { error: 'bad json' }); }
        const P = o.sites; if (!P) return send(400, { error: 'no machine' });
        let r: { ok: boolean; error?: string } = { ok: true };
        if (j.op === 'add') r = P.add(String(j.host ?? '')); else if (j.op === 'remove') P.remove(String(j.host ?? '')); else if (j.op === 'any') P.setAny(!!j.on); else r = { ok: false, error: 'unknown op' };
        send(r.ok ? 200 : 400, { ...r, sites: P.view() });
      });
      return;
    }
    if (req.method === 'POST' && req.url === '/machine/admin') {
      let b = ''; req.on('data', (c) => { b += c; if (b.length > 2000) req.destroy(); });
      req.on('end', async () => {
        let j: any; try { j = JSON.parse(b); } catch { return send(400, { error: 'bad json' }); }
        const M = o.machine; if (!M) return send(400, { error: 'no machine' });
        const r = j.op === 'snapshot' ? await M.snapshot(String(j.name ?? 'manual')) : j.op === 'restore' ? await M.restore(String(j.name ?? '')) : j.op === 'reset' ? await M.reset() : { ok: false, error: 'unknown op' };
        send(r.ok ? 200 : 400, r);
      });
      return;
    }
    if (req.method === 'POST' && req.url === '/render') {
      let b = ''; req.on('data', (c) => { b += c; if (b.length > 24_000) req.destroy(); });
      req.on('end', async () => {
        let j: any; try { j = JSON.parse(b); } catch { return send(400, { error: 'bad json' }); }
        if (stopped() || busy || !o.browser.render || typeof j.html !== 'string') return send(503, { error: 'not available' });
        busy = true; let png: Buffer | null = null; try { png = await o.browser.render(j.html, 1200, 630); } finally { busy = false; }
        if (!png) return send(503, { error: 'could not draw it' });
        res.statusCode = 200; res.setHeader('content-type', 'image/png'); res.end(png);
      });
      return;
    }
    if (req.method === 'POST' && req.url === '/act') {
      let b = ''; req.on('data', (c) => { b += c; if (b.length > 300_000) req.destroy(); });
      req.on('end', async () => { let j: any; try { j = JSON.parse(b); } catch { return send(400, { ok: false, error: 'bad json' }); } send(200, await act(j)); });
      return;
    }
    return send(404, { error: 'not found' });
  });
  return { server, act, state, stopFile, tokens, close: async () => { o.machine?.stopTimer(); o.machine?.killAll(); server.close(); await o.browser.close(); } };
}

export { FetchBrowser };
