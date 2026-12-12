import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { checkUrl, checkPageText } from '../outside/hardno.js';
import { safeGet } from './net.js';
import { Pager, NeedsApproval, Refused, type Browser } from './browser.js';
import type { WsLink, WsView } from './types.js';

/**
 * Headless Chromium behind the egress policy proxy. Everything it does is screened in code:
 *  - all traffic goes through the proxy (web ports only, public addresses only, logged); WebRTC cannot go around it
 *  - a throw-away profile per session unless WS_PROFILE=persist (then one profile folder inside the sandbox): no cookies, no saved logins, no extensions, no permissions
 *  - top-level navigation only to http/https addresses that pass the hard no's; pop-ups are closed; dialogs dismissed
 *  - passwords and card fields are never typed into; buttons that submit, post or buy need the owner's approval first
 *  - downloads are allowed only as small, harmless file types, and only into the workspace
 */
const PLAYWRIGHT: string = 'playwright'; // a variable so the Resident server never needs Playwright installed
async function loadPlaywright(): Promise<any> {
  try { return await import(PLAYWRIGHT); } catch {
    // not in node_modules: look in WS_PLAYWRIGHT_DIR (default ~/pw), where the sandbox machine keeps it
    const dir = process.env.WS_PLAYWRIGHT_DIR ?? path.join(os.homedir(), 'pw');
    return createRequire(path.join(dir, 'x.js'))(PLAYWRIGHT);
  }
}
export interface ChromiumOpts { proxy: string; /** keep cookies and logins here between runs (omit for a throw-away profile) */ profileDir?: string; noSandbox?: boolean; launch?: () => Promise<any>; width?: number; height?: number }
import { HIDE_SCRIPT, RESTORE_SCRIPT } from './overlay.js';
const SAFE_DOWNLOAD = /\.(txt|md|csv|json|pdf|png|jpe?g|gif|webp|svg)$/i;
const SECRET_FIELD = /(pass(word)?|pwd|card|cvv|cvc|ccnum|expir|ssn|tax ?file|secret|token|2fa|otp)/i;
const NEVER_TYPED = /(card|cvv|cvc|ccnum|expir|ssn|tax ?file|2fa|otp|one.?time|verification code|security code)/i; // even for the vault bridge
const SUBMITTY = /(submit|sign ?(up|in)|log ?(in|on)|register|join|create (an )?account|buy|purchase|checkout|pay|order|send|post|publish|comment|reply|subscribe|donate|apply|book)/i;

export class PlaywrightBrowser implements Browser {
  readonly name = 'chromium';
  private pw: any; private ctx: any; private page: any;
  private pager = new Pager(); private links: WsLink[] = []; private forms = 0; private title = ''; private url = '';
  constructor(private o: ChromiumOpts) {}

  async start() {
    const args = ['--force-webrtc-ip-handling-policy=disable_non_proxied_udp', '--disable-webrtc-hw-encoding', '--disable-dev-shm-usage', '--disable-extensions', '--disable-background-networking', '--disable-sync', '--no-first-run', ...(this.o.noSandbox ? ['--no-sandbox'] : [])];
    const ctxOpts = { viewport: { width: this.o.width ?? 1024, height: this.o.height ?? 640 }, acceptDownloads: true, serviceWorkers: 'block', permissions: [], javaScriptEnabled: true, userAgent: 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36 TheResident/1.0 (an AI)' };
    if (this.o.profileDir && !this.o.launch) {
      // a persistent profile: cookies and logins for the accounts the owner approved survive restarts. It lives inside the sandbox's own folder.
      fs.mkdirSync(this.o.profileDir, { recursive: true, mode: 0o700 });
      this.ctx = await (await loadPlaywright()).chromium.launchPersistentContext(this.o.profileDir, { headless: true, proxy: { server: this.o.proxy }, args, ...ctxOpts });
    } else {
      this.pw = this.o.launch ? await this.o.launch() : await (await loadPlaywright()).chromium.launch({ headless: true, proxy: { server: this.o.proxy }, args });
      this.ctx = await this.pw.newContext(ctxOpts);
    }
    await this.ctx.route('**/*', (route: any) => {
      const req = route.request(); const u = req.url();
      if (/^(data|blob):/.test(u)) return route.continue(); // inline images and fonts only; no navigation to them (see goto)
      if (!/^https?:/.test(u)) return route.abort();
      if (!checkUrl(u).ok) return route.abort();
      return route.continue();
    });
    this.ctx.on('page', (p: any) => { if (this.page && p !== this.page && !this.rendering) void p.close().catch(() => {}); });
    this.page = await this.ctx.newPage();
    this.page.on('dialog', (d: any) => d.dismiss().catch(() => {}));
  }

  private async snapshot(): Promise<WsView> {
    const p = this.page;
    this.url = p.url(); this.title = String(await p.title().catch(() => '')).slice(0, 120);
    const v = checkUrl(this.url);
    if (!v.ok && this.url !== 'about:blank') { await p.goto('about:blank').catch(() => {}); throw new Refused(v.reason ?? 'that address is not allowed'); }
    const text = String(await p.innerText('body', { timeout: 5000 }).catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 60_000);
    const pv = checkPageText(text);
    if (!pv.ok) throw new Refused(pv.reason ?? 'that page is not something to read');
    const raw: Array<{ text: string; href: string }> = await p.evaluate(() => Array.from(document.querySelectorAll('a[href]')).filter((a: any) => a.offsetParent !== null).slice(0, 120).map((a: any) => ({ text: (a.innerText || a.getAttribute('aria-label') || '').trim().slice(0, 80), href: a.href })));
    const seen = new Set<string>(); this.links = [];
    for (const l of raw) { if (!l.text || seen.has(l.href) || !/^https?:/.test(l.href) || !checkUrl(l.href).ok) continue; seen.add(l.href); this.links.push({ n: this.links.length + 1, text: l.text, href: l.href }); if (this.links.length >= 40) break; }
    this.forms = await p.evaluate(() => document.querySelectorAll('form').length).catch(() => 0);
    const fields: string[] = await p.evaluate(() => Array.from(document.querySelectorAll('input,textarea,select')).filter((e: any) => e.offsetParent !== null && !['hidden', 'password', 'submit', 'button', 'checkbox', 'radio', 'file', 'image'].includes(e.type)).slice(0, 12).map((e: any) => ((e.labels && e.labels[0] && e.labels[0].innerText) || e.placeholder || e.getAttribute('aria-label') || e.name || e.id || '').trim().replace(/[:*]+$/, '').slice(0, 40)).filter(Boolean)).catch(() => []);
    this.pager.set((fields.length ? `[Form fields you can type into: ${fields.join(' | ')}] ` : '') + text);
    return this.view();
  }
  private view(): WsView { return { url: this.url, title: this.title, text: this.pager.slice(), links: this.links, page: this.pager.page, pages: this.pager.pages, forms: this.forms }; }
  read() { return this.view(); }
  scroll(dy: number) { this.pager.scroll(dy); return this.view(); }
  current() { return { url: this.url, title: this.title }; }

  async open(url: string) {
    const v = checkUrl(url); if (!v.ok) throw new Refused(v.reason);
    try { await this.page.goto(url, { timeout: 15_000, waitUntil: 'domcontentloaded' }); } catch (e) { throw new Refused(`could not load the page (${(e as Error).message.split('\n')[0].slice(0, 100)})`); }
    await this.page.waitForTimeout(400);
    return this.snapshot();
  }
  async click(t: { link?: number; text?: string }, confirmed: boolean) {
    if (t.link !== undefined) {
      const l = this.links.find((x) => x.n === t.link); if (!l) throw new Refused('there is no such link on this page');
      return this.open(l.href);
    }
    const loc = this.page.getByText(t.text ?? '', { exact: false }).first();
    if (!(await loc.count())) throw new Refused('I cannot find that on the page');
    const risky: boolean = await loc.evaluate((el: any, re: string) => { const b = el.closest('button, input[type=submit], input[type=button], [role=button], [type=submit]'); const f = el.closest('form'); return !!b && (!!f || new RegExp(re, 'i').test((b.innerText || b.value || '') + ' ' + (b.getAttribute('aria-label') || ''))); }, SUBMITTY.source).catch(() => false);
    if (risky && !confirmed) throw new NeedsApproval('click', `Click the button "${(t.text ?? '').slice(0, 60)}" on ${this.url}. It may submit a form or post something.`);
    await loc.click({ timeout: 8000 }).catch((e: Error) => { throw new Refused(`the click did not work (${e.message.split('\n')[0].slice(0, 80)})`); });
    await this.page.waitForTimeout(600);
    return this.snapshot();
  }
  async type(field: string, text: string, vault = false) {
    if (vault ? NEVER_TYPED.test(field) : SECRET_FIELD.test(field) || SECRET_FIELD.test(text)) throw new Refused('passwords, codes and card details are never typed');
    const safe = field.replace(/[^A-Za-z0-9_-]/g, '');
    const loc = this.page.getByLabel(field, { exact: false }).or(this.page.getByPlaceholder(field, { exact: false })).or(safe ? this.page.locator(`input[name="${safe}"],textarea[name="${safe}"],input[id="${safe}"]`) : this.page.locator('x-none')).first();
    if (!(await loc.count())) throw new Refused('I cannot find that field');
    if (!vault && (await loc.getAttribute('type').catch(() => '')) === 'password') throw new Refused('passwords are never typed');
    await loc.fill(text, { timeout: 5000 }).catch((e: Error) => { throw new Refused(`typing did not work (${e.message.split('\n')[0].slice(0, 80)})`); });
    return this.view();
  }
  async submit(confirmed: boolean) {
    if (!this.forms) throw new Refused('there is no form on this page');
    if (!confirmed) throw new NeedsApproval('submit', `Submit the form on ${this.url}.`);
    await this.page.keyboard.press('Enter'); await this.page.waitForTimeout(800);
    return this.snapshot();
  }
  async back() { await this.page.goBack({ timeout: 8000 }).catch(() => {}); return this.snapshot(); }
  private rendering = false;
  /** a share card: HTML with a locked-down policy (no scripts, no network, inline styles and data: images only) drawn in its own tab */
  async render(html: string, width = 1200, height = 630): Promise<Buffer | null> {
    if (this.rendering || !this.ctx) return null;
    this.rendering = true; let p: any;
    try {
      p = await this.ctx.newPage(); await p.setViewportSize({ width, height });
      await p.setContent(`<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:">${html.slice(0, 20_000)}`, { waitUntil: 'load', timeout: 8000 });
      return (await p.screenshot({ type: 'png', clip: { x: 0, y: 0, width, height } })) as Buffer;
    } catch { return null; } finally { try { await p?.close(); } catch { /* gone */ } this.rendering = false; }
  }
  /** false when a consent or sign-up overlay could not be hidden for the last picture (it is then not used as the card) */
  lastShotClean = true;
  async screenshot() {
    let ok = false;
    try { const r: { left: number } = await this.page.evaluate(HIDE_SCRIPT); this.lastShotClean = r.left === 0; ok = true; } catch { this.lastShotClean = true; }
    try { return (await this.page.screenshot({ type: 'jpeg', quality: 55 })) as Buffer; } catch { return null; }
    finally { if (ok) await this.page.evaluate(RESTORE_SCRIPT).catch(() => {}); }
  }
  async download(link: number, confirmed: boolean, save: (name: string, data: Buffer) => string) {
    const l = this.links.find((x) => x.n === link); if (!l) throw new Refused('there is no such link on this page');
    const name = decodeURIComponent(new URL(l.href).pathname.split('/').pop() || 'file');
    if (!SAFE_DOWNLOAD.test(name)) throw new Refused('only plain documents and images may be saved, never programs or archives');
    if (!confirmed && !/\.(txt|md|csv|json)$/i.test(name)) throw new NeedsApproval('download', `Save ${name} from ${new URL(l.href).hostname} into the workspace.`);
    // fetched with the same address checks as the reader (never through the browser's own request stack)
    const res = await safeGet(l.href, { maxBytes: 5_000_000, timeoutMs: 15_000 }).catch((e: Error) => { throw new Refused(`the download failed (${e.message.slice(0, 80)})`); });
    if (res.status >= 400 || res.truncated) throw new Refused('the download failed or the file is too big');
    return save(name, res.body);
  }
  async close() { await this.ctx?.close().catch(() => {}); await this.pw?.close().catch(() => {}); }
}
