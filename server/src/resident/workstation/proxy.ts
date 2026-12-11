import http from 'node:http';
import net from 'node:net';
import { blockedIp, checkTarget } from './policy.js';
import { defaultResolver, type Resolver } from './net.js';

/**
 * The egress policy proxy for the real browser. Chromium is started with --proxy-server pointing here and nothing else, so every
 * connection it makes passes these rules: web ports only; the name must not be on a deny list; EVERY address the name resolves to must
 * be public (no private ranges, loopback, link-local, this box, the VPN server); we connect to the address we checked; each request
 * is logged; and there is a global rate limit. The proxy itself listens on loopback only.
 */
export interface ProxyLogEntry { ts: number; method: string; host: string; port: number; verdict: 'allow' | 'deny' | 'error'; reason?: string; bytes?: number }
export interface ProxyOpts { deny?: string[]; resolver?: Resolver; connect?: (ip: string, port: number) => net.Socket; maxPerSecond?: number; maxPerDay?: number; now?: () => number; maxConcurrent?: number; /** when given, a name must also pass this (the shell's allowed-sites list) */ allow?: (host: string) => boolean }

export function createEgressProxy(o: ProxyOpts = {}) {
  const log: ProxyLogEntry[] = [];
  const now = o.now ?? Date.now;
  let stamps: number[] = []; let day = ''; let today = 0; let open = 0;
  const resolver = o.resolver ?? defaultResolver;
  const push = (e: ProxyLogEntry) => { log.push(e); if (log.length > 500) log.shift(); };
  const rate = (): string | null => {
    const t = now(); const d = new Date(t).toISOString().slice(0, 10);
    if (d !== day) { day = d; today = 0; }
    stamps = stamps.filter((x) => t - x < 1000);
    if (stamps.length >= (o.maxPerSecond ?? 40)) return 'too many requests per second';
    if (today >= (o.maxPerDay ?? 50_000)) return 'daily request limit reached';
    if (open >= (o.maxConcurrent ?? 64)) return 'too many open connections';
    stamps.push(t); today++;
    return null;
  };
  async function vet(host: string, port: number): Promise<{ ok: true; ip: string } | { ok: false; reason: string }> {
    const t = checkTarget(host, port, o.deny ?? []);
    if (!t.ok) return { ok: false, reason: t.reason! };
    if (o.allow && !net.isIP(host) && !o.allow(host)) return { ok: false, reason: `${host} is not on the owner's allowed-sites list` };
    if (o.allow && net.isIP(host)) return { ok: false, reason: 'the machine may only use site names from the allowed list' };
    let ips: string[];
    try { ips = net.isIP(host) ? [host] : await resolver(host); } catch { return { ok: false, reason: 'the name did not resolve' }; }
    if (!ips.length) return { ok: false, reason: 'the name did not resolve' };
    for (const ip of ips) { const why = blockedIp(ip, o.deny ?? []); if (why) return { ok: false, reason: `${host} resolves to a ${why}` }; }
    return { ok: true, ip: ips[0] };
  }
  const connectTo = o.connect ?? ((ip: string, port: number) => net.connect({ host: ip, port }));

  const server = http.createServer(async (req, res) => {
    // plain http through the proxy: absolute URL in the request line
    let u: URL;
    try { u = new URL(req.url ?? ''); } catch { res.writeHead(400).end('bad proxy request'); return; }
    const port = Number(u.port || 80);
    const lim = rate();
    if (lim) { push({ ts: now(), method: req.method ?? 'GET', host: u.hostname, port, verdict: 'deny', reason: lim }); res.writeHead(429).end(lim); return; }
    if (u.protocol !== 'http:') { res.writeHead(400).end('only http here'); return; }
    const v = await vet(u.hostname, port);
    if (!v.ok) { push({ ts: now(), method: req.method ?? 'GET', host: u.hostname, port, verdict: 'deny', reason: v.reason }); res.writeHead(403, { 'content-type': 'text/plain' }).end(`blocked by the workstation policy: ${v.reason}`); return; }
    open++;
    const headers = { ...req.headers }; delete headers['proxy-connection']; delete headers['proxy-authorization'];
    const up = http.request({ host: u.hostname, port, path: u.pathname + u.search, method: req.method, headers, createConnection: () => connectTo(v.ip, port) }, (ur) => {
      res.writeHead(ur.statusCode ?? 502, ur.headers); let n = 0;
      ur.on('data', (c: Buffer) => { n += c.length; if (n > 30_000_000) { ur.destroy(); res.end(); } });
      ur.pipe(res); ur.on('end', () => { push({ ts: now(), method: req.method ?? 'GET', host: u.hostname, port, verdict: 'allow', bytes: n }); });
    });
    up.on('error', (e) => { push({ ts: now(), method: req.method ?? 'GET', host: u.hostname, port, verdict: 'error', reason: e.message.slice(0, 80) }); if (!res.headersSent) res.writeHead(502); res.end(); });
    res.on('close', () => { open--; up.destroy(); });
    req.pipe(up);
  });

  server.on('clientError', (_e, sock) => { try { sock.destroy(); } catch { /* gone */ } });
  server.on('connection', (sock) => sock.on('error', () => { /* a client that resets the connection must never crash the worker */ }));
  server.on('connect', async (req, client: net.Socket, head: Buffer) => {
    const [h, p] = String(req.url ?? '').split(/:(?=\d+$)/);
    const host = (h ?? '').replace(/^\[|\]$/g, ''), port = Number(p || 443);
    const deny = (code: number, reason: string) => { push({ ts: now(), method: 'CONNECT', host, port, verdict: 'deny', reason }); client.end(`HTTP/1.1 ${code} Blocked\r\ncontent-type: text/plain\r\n\r\nblocked by the workstation policy: ${reason}`); };
    const lim = rate();
    if (lim) return deny(429, lim);
    const v = await vet(host, port);
    if (!v.ok) return deny(403, v.reason);
    open++;
    const up = connectTo(v.ip, port); let bytes = 0;
    const end = () => { open = Math.max(0, open - 1); client.destroy(); up.destroy(); };
    up.once('connect', () => { client.write('HTTP/1.1 200 Connection Established\r\n\r\n'); if (head?.length) up.write(head); up.pipe(client); client.pipe(up); push({ ts: now(), method: 'CONNECT', host, port, verdict: 'allow' }); });
    up.on('data', (c) => { bytes += c.length; if (bytes > 60_000_000) end(); });
    up.on('error', (e) => { push({ ts: now(), method: 'CONNECT', host, port, verdict: 'error', reason: e.message.slice(0, 80) }); end(); });
    client.on('error', end); up.on('close', end); client.on('close', end);
    up.setTimeout(60_000, end);
  });
  return { server, log };
}
