import dns from 'node:dns';
import http from 'node:http';
import https from 'node:https';
import { blockedIp, checkTarget } from './policy.js';
import { checkUrl } from '../outside/hardno.js';

/**
 * Policy-checked HTTP GET for the reader: resolve the name ourselves, refuse any private/protected address
 * (every returned address must be public, so DNS tricks cannot mix them in), then connect to THAT address
 * (so a second lookup cannot rebind it), keeping the real host name for TLS and the Host header.
 * Redirects are followed by hand and every hop is checked again.
 */
export type Resolver = (host: string) => Promise<string[]>;
export const defaultResolver: Resolver = async (host) => (await dns.promises.lookup(host, { all: true })).map((a) => a.address);

export interface SafeGetOpts { accept?: string; deny?: string[]; resolver?: Resolver; maxBytes?: number; timeoutMs?: number; maxRedirects?: number; allowPorts?: boolean; transport?: (url: URL, ip: string, signal: AbortSignal) => Promise<{ status: number; headers: Record<string, string>; body: Buffer }> }
export interface SafeResponse { url: string; status: number; contentType: string; body: Buffer; truncated: boolean }
export class BlockedError extends Error {}

async function vet(u: URL, o: SafeGetOpts): Promise<string> {
  const v = checkUrl(u.href, o.deny ?? []);
  if (!v.ok) throw new BlockedError(v.reason);
  const port = Number(u.port || (u.protocol === 'https:' ? 443 : 80));
  const t = checkTarget(u.hostname, port, o.deny ?? []);
  if (!t.ok) throw new BlockedError(t.reason);
  const ips = (await (o.resolver ?? defaultResolver)(u.hostname.replace(/^\[|\]$/g, ''))).filter(Boolean);
  if (!ips.length) throw new BlockedError('the name did not resolve');
  for (const ip of ips) { const why = blockedIp(ip, o.deny ?? []); if (why) throw new BlockedError(`${u.hostname} resolves to a ${why}`); }
  return ips[0];
}

function realRequest(u: URL, ip: string, signal: AbortSignal, maxBytes: number, accept?: string): Promise<{ status: number; headers: Record<string, string>; body: Buffer; truncated: boolean }> {
  return new Promise((resolve, reject) => {
    const mod = u.protocol === 'https:' ? https : http;
    const req = mod.request({ host: u.hostname, port: u.port || (u.protocol === 'https:' ? 443 : 80), path: u.pathname + u.search, method: 'GET', signal, servername: u.hostname,
      lookup: (_h: string, o: any, cb: any) => { const fam = ip.includes(':') ? 6 : 4; if (o && o.all) cb(null, [{ address: ip, family: fam }]); else cb(null, ip, fam); },
      headers: { 'user-agent': 'TheResident/1.0 (an AI reading the web; contact via the site it lives on)', accept: accept ?? 'text/html,text/plain;q=0.9,*/*;q=0.1', 'accept-language': 'en', 'accept-encoding': 'identity' } }, (res) => {
      const chunks: Buffer[] = []; let n = 0; let truncated = false;
      res.on('data', (c: Buffer) => { n += c.length; if (n > maxBytes) { truncated = true; res.destroy(); return; } chunks.push(c); });
      const done = () => resolve({ status: res.statusCode ?? 0, headers: Object.fromEntries(Object.entries(res.headers).map(([k, v]) => [k, Array.isArray(v) ? v.join(', ') : String(v ?? '')])), body: Buffer.concat(chunks), truncated });
      res.on('end', done); res.on('close', done); res.on('error', reject);
    });
    req.on('error', reject); req.end();
  });
}

export async function safeGet(url: string, o: SafeGetOpts = {}): Promise<SafeResponse> {
  let u: URL;
  try { u = new URL(url); } catch { throw new BlockedError('not a valid address'); }
  const maxBytes = o.maxBytes ?? 1_500_000, hops = o.maxRedirects ?? 5;
  const ctl = new AbortController(); const timer = setTimeout(() => ctl.abort(), o.timeoutMs ?? 15_000);
  try {
    for (let i = 0; i <= hops; i++) {
      const ip = await vet(u, o);
      const r = o.transport ? { ...(await o.transport(u, ip, ctl.signal)), truncated: false } : await realRequest(u, ip, ctl.signal, maxBytes, o.accept);
      if ([301, 302, 303, 307, 308].includes(r.status) && r.headers.location) { u = new URL(r.headers.location, u); continue; }
      return { url: u.href, status: r.status, contentType: (r.headers['content-type'] ?? '').toLowerCase(), body: r.body.subarray(0, maxBytes), truncated: r.truncated };
    }
    throw new BlockedError('too many redirects');
  } finally { clearTimeout(timer); }
}
