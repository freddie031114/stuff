import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createWorkstation, credentialExposure } from './worker.js';
import { FetchBrowser } from './browser.js';
import { safeGet } from './net.js';
import { PlaywrightBrowser } from './chromium.js';
import { createEgressProxy } from './proxy.js';
import { selfAddresses, SitePolicy, DEFAULT_SITES } from './policy.js';
import { Machine } from './machine.js';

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
  const b = new PlaywrightBrowser({ proxy: `http://127.0.0.1:${pport}`, noSandbox: process.env.WS_NO_SANDBOX === '1', ...(process.env.WS_PROFILE === 'persist' ? { profileDir: path.join(home, 'browser-profile') } : {}) });
  await b.start(); browser = b;
} else browser = new FetchBrowser({ deny });

// The machine (shell, files, jobs, its own web page). Only ever started inside the kernel sandbox: an unconfined shell would see the owner's files.
const aptHosts = (): string[] => { const out = new Set<string>(); try { for (const f of ['/etc/apt/sources.list', ...fs.readdirSync('/etc/apt/sources.list.d').map((x) => `/etc/apt/sources.list.d/${x}`)]) { const t = fs.readFileSync(f, 'utf8'); for (const m of t.matchAll(/https?:\/\/([a-z0-9.-]+)/gi)) out.add(m[1].toLowerCase()); } } catch { /* no apt */ } return [...out]; };
const sites = new SitePolicy(path.join(home, 'sites.json'), [...DEFAULT_SITES, ...aptHosts()]);
let machine: Machine | undefined; let shellNet: (() => { allowed: number; denied: number }) | undefined;
const llPy = path.join(home, 'bin', 'landlock-exec.py');
if (process.env.WS_SANDBOX === 'landlock' && fs.existsSync(llPy)) {
  const sproxy = createEgressProxy({ deny, allow: (h) => sites.allows(h), maxPerSecond: 20, maxPerDay: 20_000 });
  const sport = Number(process.env.WS_SHELL_PROXY_PORT ?? Number(process.env.WS_PROXY_PORT ?? 0) + 1);
  await new Promise<void>((ok) => sproxy.server.listen(sport, '127.0.0.1', ok));
  const nodeDir = path.dirname(process.execPath);
  shellNet = () => ({ allowed: sproxy.log.filter((l) => l.verdict === 'allow').length, denied: sproxy.log.filter((l) => l.verdict === 'deny').length });
  const proot = path.join(home, 'bin', 'proot'); const fakeRoot = process.env.WS_FAKE_ROOT !== 'off' && fs.existsSync(proot) ? proot : undefined;
  machine = new Machine({
    fakeRoot, dir: path.join(home, 'machine'), proxyPort: (sproxy.server.address() as any).port, pathExtra: [nodeDir],
    confine: (argv, d) => ['/usr/bin/python3', llPy, ...['/usr', '/lib', '/lib64', '/bin', '/sbin', '/etc', '/var/lib/apt', '/var/lib/dpkg', path.dirname(nodeDir), ...(fakeRoot ? [path.dirname(fakeRoot)] : [])].flatMap((x) => ['--ro', x]), '--rw', '/dev', ...[d.home, d.root, d.tmp].flatMap((x) => ['--rw', x]), '--connect', String((sproxy.server.address() as any).port), '--', ...argv],
  });
  machine.startTimer();
  console.log(`[workstation] machine ready (${path.join(home, 'machine')}${fakeRoot ? ', fake root via proot' : ''}), shell network via policy proxy on :${(sproxy.server.address() as any).port}`);
}
const ws = createWorkstation({ token, browser, workspace: home, preflight, proxyStats, machine, sites, shellNet, sandbox: process.env.WS_SANDBOX, get: (u, x) => safeGet(u, { deny, ...(x?.json ? { accept: 'application/json' } : {}) }) });
ws.server.listen(port, '127.0.0.1', () => console.log(`[workstation] ${browser.name} browser, workspace ${home}, listening on 127.0.0.1:${port}${fs.existsSync(ws.stopFile) ? ' (FROZEN: remove the STOP file to resume)' : ''}`));
for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => { void ws.close().finally(() => process.exit(0)); });
