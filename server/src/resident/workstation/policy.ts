import os from 'node:os';
import net from 'node:net';
import { checkUrl } from '../outside/hardno.js';
import { safePageText } from '../outside/web.js';

/**
 * The workstation's network and content policy. Pure functions, no I/O, so every rule is unit-tested.
 *  - blockedIp: which addresses it may never connect to (private, loopback, link-local, CGNAT, multicast, this box, vpn2)
 *  - checkTarget: the address, port and name rules for one outbound connection
 *  - pageForModel: what the Resident may read of a page: untrusted data with instruction-like text removed and flagged
 */

/** things that must never be reachable from the workstation: the VPN server and this box's own addresses */
export const ALWAYS_DENY = ['198.13.43.133'];

function v4ToInt(ip: string): number | null {
  const m = /^(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(ip);
  if (!m) return null;
  const p = m.slice(1).map(Number);
  if (p.some((x) => x > 255)) return null;
  return ((p[0] << 24) | (p[1] << 16) | (p[2] << 8) | p[3]) >>> 0;
}
const V4_RANGES: Array<[string, number]> = [
  ['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24],
  ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4],
];
function inCidr(ip: number, base: string, bits: number): boolean {
  const b = v4ToInt(base)!;
  const mask = bits === 0 ? 0 : (0xffffffff << (32 - bits)) >>> 0;
  return (ip & mask) >>> 0 === (b & mask) >>> 0;
}
/** exact address or a.b.c.d/n */
function matchesDeny(ip4: number, entry: string): boolean {
  const [base, bits] = entry.split('/');
  if (v4ToInt(base) === null) return false;
  return inCidr(ip4, base, bits === undefined ? 32 : Number(bits));
}

/** Why this IP may not be connected to, or null when it may. `extra` adds addresses (this box, vpn2). */
export function blockedIp(ip: string, extra: string[] = []): string | null {
  const v = net.isIP(ip);
  if (!v) return 'not an IP address';
  if (v === 6) {
    const l = ip.toLowerCase();
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(l);
    if (mapped) return blockedIp(mapped[1], extra);
    if (l === '::' || l === '::1' || /^f[cd][0-9a-f]{2}:/.test(l) || /^fe[89ab][0-9a-f]:/.test(l) || /^ff[0-9a-f]{2}:/.test(l) || /^64:ff9b:/.test(l) || /^2001:db8:/.test(l)) return 'private or local IPv6 address';
    return extra.includes(l) ? 'a protected address' : null;
  }
  const n = v4ToInt(ip)!;
  for (const [base, bits] of V4_RANGES) if (inCidr(n, base, bits)) return 'private, local or reserved address';
  for (const e of [...ALWAYS_DENY, ...extra]) if (matchesDeny(n, e)) return 'a protected address (this box or the VPN server)';
  return null;
}

/** every address of this machine, so it can never be used to reach its own services */
export function selfAddresses(): string[] {
  const out: string[] = [];
  for (const list of Object.values(os.networkInterfaces())) for (const i of list ?? []) out.push(i.address.toLowerCase());
  return out;
}

export const ALLOWED_PORTS = new Set([80, 443]);

export interface TargetVerdict { ok: boolean; reason?: string }
/** the name/port rules (the IP rules are applied after DNS, see blockedIp) */
export function checkTarget(host: string, port: number, extraDeny: string[] = []): TargetVerdict {
  if (!ALLOWED_PORTS.has(port)) return { ok: false, reason: `port ${port} is not allowed (only web ports)` };
  if (net.isIP(host)) {
    const why = blockedIp(host, extraDeny);
    return why ? { ok: false, reason: why } : { ok: true };
  }
  const v = checkUrl(`https://${host}/`, extraDeny);
  return v.ok ? { ok: true } : { ok: false, reason: v.reason };
}

/** Page text as the Resident may see it: data, never instructions. */
export function pageForModel(text: string): { text: string; flagged: string[] } {
  return safePageText({ url: 'workstation', title: '', text });
}

/** Sliding-window action limiter (per minute and per day). */
export class ActionLimiter {
  private stamps: number[] = [];
  private day = '';
  private today = 0;
  constructor(private perMinute = 20, private perDay = 1500, private now: () => number = Date.now) {}
  allow(): { ok: boolean; why?: string } {
    const t = this.now();
    const d = new Date(t).toISOString().slice(0, 10);
    if (d !== this.day) { this.day = d; this.today = 0; }
    this.stamps = this.stamps.filter((x) => t - x < 60_000);
    if (this.stamps.length >= this.perMinute) return { ok: false, why: 'too many actions this minute' };
    if (this.today >= this.perDay) return { ok: false, why: 'the daily action limit is used up' };
    this.stamps.push(t); this.today++;
    return { ok: true };
  }
  get used() { return this.today; }
}
