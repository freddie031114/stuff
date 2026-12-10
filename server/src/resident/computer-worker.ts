/**
 * The computer worker. Runs on a SEPARATE machine (never next to the VPN or the Resident's database).
 * A tiny HTTP service: POST /run with a bearer token and a task; it opens a fresh, empty, headless browser profile,
 * runs at most 20 steps, refuses downloads and anything the hard no's refuse, and answers with the page text.
 *
 *   RESIDENT_COMPUTER_TOKEN=... node dist/computer-worker.js   (listens on 127.0.0.1:8099 by default)
 */
import http from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { checkTask, checkUrl, checkPageText, type ComputerTask } from './outside/hardno.js';
import type { ComputerResult } from './outside/computer.js';

export interface WorkerOpts { token: string; allowLocal?: boolean; launch?: () => Promise<any> }
/** a variable, so the Resident server never needs Playwright installed */
const PLAYWRIGHT: string = 'playwright';
const MAX_STEPS = 20, STEP_MS = 10_000;

export async function runTask(task: ComputerTask, opts: WorkerOpts): Promise<ComputerResult> {
  const v = checkTask(task);
  // the hard no's are re-checked here, so a compromised caller still cannot make the worker do these things
  if (!v.ok && !(opts.allowLocal && /private or local/.test(v.reason ?? ''))) return { ok: false, reason: v.reason, needsHuman: v.needsHuman, steps: 0 };
  if (task.steps.length > MAX_STEPS) return { ok: false, reason: 'too many steps', steps: 0 };
  const pw: any = opts.launch ? await opts.launch() : await ((await import(PLAYWRIGHT)) as any).chromium.launch({ headless: true, args: process.env.RESIDENT_WORKER_NO_SANDBOX ? ['--no-sandbox'] : [] });
  const ctx = await pw.newContext({ acceptDownloads: false, javaScriptEnabled: true, permissions: [], serviceWorkers: 'block' });
  const page = await ctx.newPage();
  await page.route('**/*', (route: any) => {
    const url = route.request().url();
    if (/^(data|blob|file|chrome|about):/.test(url) && url !== 'about:blank') return route.abort();
    const c = checkUrl(url); if (!c.ok && !(opts.allowLocal && /private or local/.test(c.reason ?? ''))) return route.abort();
    return route.continue();
  });
  page.on('download', (d: any) => d.cancel().catch(() => {}));
  page.on('dialog', (d: any) => d.dismiss().catch(() => {}));
  let n = 0, text = '';
  try {
    for (const s of task.steps) {
      n++;
      if (s.do === 'goto') { const c = checkUrl(s.url ?? ''); if (!c.ok && !(opts.allowLocal && /private or local/.test(c.reason ?? ''))) return { ok: false, reason: c.reason, steps: n }; await page.goto(s.url, { timeout: STEP_MS, waitUntil: 'domcontentloaded' }); }
      else if (s.do === 'click') await page.getByText(s.target ?? '', { exact: false }).first().click({ timeout: STEP_MS });
      else if (s.do === 'type') await page.getByLabel(s.target ?? '', { exact: false }).first().fill(s.text ?? '', { timeout: STEP_MS });
      else if (s.do === 'wait') await page.waitForTimeout(Math.min(3000, Number(s.text) || 500));
      text = String(await page.innerText('body', { timeout: STEP_MS }).catch(() => '')).slice(0, 4000);
      const pv = checkPageText(text);
      if (!pv.ok) return { ok: false, reason: pv.reason, needsHuman: pv.needsHuman, steps: n, pageText: text.slice(0, 400) };
    }
    const handle = task.steps.find((s) => s.do === 'type' && /user|handle|name/i.test(s.target ?? ''))?.text;
    const made = task.purpose.startsWith('create account') && /welcome|account (is )?(created|ready)|check your email|verify your email/i.test(text);
    return { ok: true, steps: n, pageText: text.slice(0, 1500), created: made && handle ? { handle } : undefined };
  } catch (e) {
    return { ok: false, reason: `the page did not behave (${(e as Error).message.split('\n')[0].slice(0, 120)})`, steps: n, pageText: text.slice(0, 300) };
  } finally { await ctx.close().catch(() => {}); await pw.close().catch(() => {}); }
}

export function createWorker(opts: WorkerOpts) {
  let busy = false;
  return http.createServer((req, res) => {
    const send = (code: number, body: unknown) => { res.statusCode = code; res.setHeader('content-type', 'application/json'); res.end(JSON.stringify(body)); };
    const got = Buffer.from((req.headers.authorization ?? '').replace(/^Bearer /, '')), want = Buffer.from(opts.token);
    if (got.length !== want.length || !timingSafeEqual(got, want)) return send(401, { error: 'bad token' });
    if (req.method !== 'POST' || req.url !== '/run') return send(404, { error: 'not found' });
    if (busy) return send(429, { error: 'busy' });
    let b = ''; req.on('data', (c) => { b += c; if (b.length > 100_000) req.destroy(); });
    req.on('end', async () => {
      busy = true;
      try { send(200, await runTask(JSON.parse(b), opts)); } catch (e) { send(400, { ok: false, reason: (e as Error).message, steps: 0 }); } finally { busy = false; }
    });
  });
}

if (process.argv[1] && /computer-worker\.(ts|js)$/.test(process.argv[1])) {
  const token = process.env.RESIDENT_COMPUTER_TOKEN ?? '';
  if (token.length < 16) { console.error('Set RESIDENT_COMPUTER_TOKEN (16+ characters).'); process.exit(1); }
  const port = Number(process.env.RESIDENT_WORKER_PORT ?? 8099), host = process.env.RESIDENT_WORKER_HOST ?? '127.0.0.1';
  createWorker({ token }).listen(port, host, () => console.log(`[computer-worker] listening on ${host}:${port}`));
}
