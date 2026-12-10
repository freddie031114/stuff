import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createWorkstation, credentialExposure } from './worker.js';
import { FetchBrowser } from './browser.js';
import { safeGet } from './net.js';
import { PlaywrightBrowser } from './chromium.js';
import { createEgressProxy } from './proxy.js';
import { selfAddresses } from './policy.js';

/**
 *   WS_TOKEN=...  node/tsx main.ts
 * env: WS_PORT (8791), WS_HOME (~/workstation), WS_MODE (fetch | chromium; default fetch), WS_DENY (comma list of extra denied hosts/ips), WS_NO_SANDBOX=1 (only inside a real container).
 * The worker listens on 127.0.0.1 only; the Resident reaches it through an ssh reverse tunnel opened from this machine.
 */
// The secret arrives on stdin (WS_TOKEN_STDIN=1: it then exists nowhere in the environment, a file the browser could read, or a command line) or in WS_TOKEN.
let token = process.env.WS_TOKEN ?? '';
if (process.env.WS_TOKEN_STDIN === '1') { try { token = fs.readFileSync(0, 'utf8').trim(); } catch { token = ''; } try { fs.closeSync(0); } catch { /* already closed */ } }
delete process.env.WS_TOKEN; // the browser must never inherit it
delete process.env.WS_TOKEN_STDIN;
if (token.length < 24) { console.error('Set WS_TOKEN (24+ characters).'); process.exit(1); }
const port = Number(process.env.WS_PORT ?? 8791);
const home = process.env.WS_HOME ?? path.join(os.homedir(), 'workstation');
fs.mkdirSync(home, { recursive: true, mode: 0o700 });
const deny = [...selfAddresses(), ...(process.env.WS_DENY ?? '').split(',').map((s) => s.trim()).filter(Boolean)];

let mode = process.env.WS_MODE === 'chromium' ? 'chromium' : 'fetch';
const preflight = credentialExposure();
if (process.env.WS_SANDBOX) console.log(`[workstation] sandbox: ${process.env.WS_SANDBOX}; credentials this process can still read: ${preflight.length ? preflight.join(', ') : 'none'}`);
let proxyStats: (() => { allowed: number; denied: number }) | undefined;
let browser;
if (mode === 'chromium' && preflight.length) {
  console.error(`[workstation] REFUSING to start a real browser: this account can read credentials (${preflight.join(', ')}). Run it as the sandbox user (ops/workstation/root-setup.sh). Falling back to the reader.`);
  mode = 'fetch';
}
if (mode === 'chromium') {
  const proxy = createEgressProxy({ deny });
  await new Promise<void>((ok) => proxy.server.listen(Number(process.env.WS_PROXY_PORT ?? 0), '127.0.0.1', ok));
  const pport = (proxy.server.address() as any).port;
  proxyStats = () => ({ allowed: proxy.log.filter((l) => l.verdict === 'allow').length, denied: proxy.log.filter((l) => l.verdict === 'deny').length });
  const b = new PlaywrightBrowser({ proxy: `http://127.0.0.1:${pport}`, noSandbox: process.env.WS_NO_SANDBOX === '1' });
  await b.start(); browser = b;
} else browser = new FetchBrowser({ deny });

const ws = createWorkstation({ token, browser, workspace: home, preflight, proxyStats, get: (u, x) => safeGet(u, { deny, ...(x?.json ? { accept: 'application/json' } : {}) }) });
ws.server.listen(port, '127.0.0.1', () => console.log(`[workstation] ${browser.name} browser, workspace ${home}, listening on 127.0.0.1:${port}${fs.existsSync(ws.stopFile) ? ' (FROZEN: remove the STOP file to resume)' : ''}`));
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => { void ws.close().finally(() => process.exit(0)); });
