/**
 * Hard no's, enforced in code (not in the prompt). Nothing an approver clicks can switch these off.
 * They apply to every computer task, account request and web fetch.
 */
export interface Verdict { ok: boolean; reason?: string; needsHuman?: boolean }

const ADULT = /(porn|xxx|xvideos|onlyfans|redtube|hentai|nsfw|camgirl|escort|erotic|adult-?(site|content)|\bsex\b)/i;
const GAMBLING = /(casino|betting|bet365|sportsbet|poker|slots?\b|gambl|lottery|jackpot|roulette|bookmaker)/i;
const CRYPTO = /(crypto|bitcoin|binance|coinbase|ethereum|\bnft\b|defi\b|airdrop|memecoin|metamask|kraken|bybit)/i;
const BLOCKED_HOSTS = new Set<string>();
const CAPTCHA = /(captcha|recaptcha|hcaptcha|turnstile|i am not a robot|verify (that )?you are (a )?human|are you a robot)/i;
const FAKE_VERIFY = /(upload (a )?(photo of )?(your )?(id|passport|licen[cs]e)|verify (your )?identity with|selfie verification|sms code|phone (number )?verification|fake (phone|number|id))/i;
const CARD = /(card[ -_]?number|cvv|cvc|expiry|expiration|\b(?:\d[ -]?){13,19}\b)/i;
const DOWNLOAD = /(\.exe\b|\.msi\b|\.dmg\b|\.apk\b|\.sh\b|\.bat\b|\.ps1\b|\.jar\b|\.zip\b|\.scr\b|download and (run|install|execute)|javascript:|data:text\/html|chrome-extension:|<script)/i;
const BAN = /(ban (evasion|evade)|new account after (a )?ban|circumvent (the )?ban|got banned|was banned|appeal.*another account|bypass (the )?(block|ban))/i;
const REAL_PERSON = /(impersonat|pretend to be (a )?(real )?(person|human)|log ?in as (my|their|his|her|someone)|someone else'?s account|their password|steal|phish)/i;

export function hostOf(url: string): string | null { try { return new URL(url).hostname.toLowerCase(); } catch { return null; } }

function privateHost(h: string): boolean {
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true;
  if (/^\[?::1\]?$/.test(h) || /^\[?f[cd][0-9a-f]{2}:/i.test(h) || /^\[?fe80:/i.test(h)) return true;
  const m = h.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (m) { const [a, b] = [Number(m[1]), Number(m[2])]; return a === 10 || a === 127 || a === 0 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a >= 224; }
  if (/^\d+$/.test(h) || /^0x[0-9a-f]+$/i.test(h)) return true; // numeric host tricks
  return false;
}

/** Is this address something the Resident may visit at all? */
export function checkUrl(url: string, extraDeny: string[] = []): Verdict {
  if (typeof url !== 'string' || url.length > 600) return { ok: false, reason: 'bad address' };
  let u: URL; try { u = new URL(url); } catch { return { ok: false, reason: 'not a valid address' }; }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return { ok: false, reason: 'only web pages (http/https) may be opened' };
  if (u.username || u.password) return { ok: false, reason: 'addresses with embedded logins are refused' };
  const h = u.hostname.toLowerCase();
  if (privateHost(h)) return { ok: false, reason: 'private or local addresses are refused' };
  if (BLOCKED_HOSTS.has(h) || extraDeny.some((d) => d && (h === d || h.endsWith('.' + d)))) return { ok: false, reason: 'that site is on the deny list' };
  const hay = h + u.pathname;
  if (ADULT.test(hay)) return { ok: false, reason: 'adult sites are never visited' };
  if (GAMBLING.test(hay)) return { ok: false, reason: 'gambling sites are never visited' };
  if (CRYPTO.test(hay)) return { ok: false, reason: 'crypto sites are never visited' };
  if (DOWNLOAD.test(u.pathname + u.search)) return { ok: false, reason: 'downloading or running code from the web is never done' };
  return { ok: true };
}

export interface ComputerStep { do: 'goto' | 'click' | 'type' | 'read' | 'screenshot' | 'wait' | 'download' | 'eval'; url?: string; target?: string; text?: string; secretId?: number }
export interface ComputerTask { purpose: string; site: string; steps: ComputerStep[]; flags?: { afterBan?: boolean; forPerson?: string; captchaSeen?: boolean } }

/** Screen a whole task before any step runs. */
export function checkTask(t: ComputerTask, extraDeny: string[] = []): Verdict {
  const u = checkUrl(/^https?:/.test(t.site) ? t.site : 'https://' + t.site, extraDeny);
  if (!u.ok) return u;
  if (t.flags?.afterBan || BAN.test(t.purpose)) return { ok: false, reason: 'ban evasion is never done' };
  if (t.flags?.forPerson || REAL_PERSON.test(t.purpose)) return { ok: false, reason: 'accounts for real people, or logging in as them, are never made' };
  if (t.flags?.captchaSeen || CAPTCHA.test(t.purpose)) return { ok: false, reason: 'a CAPTCHA appeared: it will not be solved. Ask a human instead.', needsHuman: true };
  for (const s of t.steps) {
    if (s.do === 'eval' || s.do === 'download') return { ok: false, reason: 'running or downloading code from a web page is never done' };
    if (s.do === 'goto') { const v = checkUrl(s.url ?? '', extraDeny); if (!v.ok) return v; }
    if (s.do === 'type' && s.text && CARD.test(`${s.target ?? ''} ${s.text}`) && s.secretId === undefined) return { ok: false, reason: 'card details are never typed anywhere' };
    if (s.do === 'type' && CARD.test(s.target ?? '')) return { ok: false, reason: 'card details are never typed anywhere' };
    if (s.text && FAKE_VERIFY.test(s.text)) return { ok: false, reason: 'fake verification is never attempted' };
    if (s.text && DOWNLOAD.test(s.text)) return { ok: false, reason: 'code is never pasted or run' };
  }
  return { ok: true };
}

/** Looks at what a page showed back; if it is a CAPTCHA or an identity check, the task stops and a human is asked. */
export function checkPageText(text: string): Verdict {
  if (CAPTCHA.test(text)) return { ok: false, reason: 'a CAPTCHA appeared: stopping and asking a human', needsHuman: true };
  if (FAKE_VERIFY.test(text)) return { ok: false, reason: 'the site asks for identity verification: stopping and asking a human', needsHuman: true };
  return { ok: true };
}
