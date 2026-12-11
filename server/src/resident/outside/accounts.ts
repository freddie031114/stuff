import { randomBytes } from 'node:crypto';
import type { Resident } from '../resident.js';
import type { ApprovalGate } from './approvals.js';
import type { ComputerGateway } from './computer.js';
import { checkTask, hostOf } from './hardno.js';
import type { Vault } from './vault.js';
import type { MailGateway } from './mail.js';

/** a sign-up name that says what it is: always contains "ai" or "bot" (the firm line toward people and sites outside this project) */
export function aiHandle(h: string): string { const c = h.replace(/[^\w.-]/g, '').slice(0, 20) || 'resident'; return /(^|[_.-])(ai|bot)([_.-]|\d*$)/i.test(c) ? c : `${c}_ai`; }

export interface Account { id: number; site: string; handle: string; purpose: string; status: 'requested' | 'active' | 'failed' | 'needs_human' | 'denied'; createdAt: number; note?: string; secretId?: number }

/**
 * Account creation Requests. The Resident asks; a person approves one tap; only then does the computer act.
 * Accounts are always honest: the bio says it is an AI. Passwords go straight into the encrypted vault.
 */
export class Accounts {
  items: Account[] = [];
  private seq = 1;
  constructor(private r: Resident, private gate: ApprovalGate, public computer: ComputerGateway | null, private vault: Vault, private mail: MailGateway | null = null, private now: () => number = Date.now) {
    this.items = r.mem.loadState<Account[]>('accounts') ?? [];
    this.seq = Math.max(1, ...this.items.map((x) => x.id + 1));
    gate.subscribe((a, change) => { if (change === 'decided' && a.kind === 'create_account') void this.onDecision(a.id); });
  }
  private save() { this.r.mem.saveState('accounts', this.items.slice(-100), 0); }
  get available() { return !!this.computer?.enabled && this.vault.enabled && !this.r.killed; }
  list() { return this.items.map((a) => ({ ...a, secretId: undefined })); }

  /** The Resident asks to make an account. Returns a plain-language outcome. */
  request(siteRaw: string, purpose: string, handle: string): { ok: boolean; why?: string; approvalId?: number } {
    if (!this.available) return { ok: false, why: 'I have no computer to do that with right now.' };
    const site = (hostOf(/^https?:/.test(siteRaw) ? siteRaw : 'https://' + siteRaw) ?? '').replace(/^www\./, '');
    const verdict = checkTask({ purpose: `create account: ${purpose}`, site, steps: [{ do: 'goto', url: 'https://' + site + '/' }] });
    if (!verdict.ok) { this.r.mem.addEpisode({ tick: this.r.engine.tick, day: this.r.engine.time.day, kind: 'boundary', text: `I wanted an account on ${siteRaw}, but I may not (${verdict.reason}).`, topics: ['boundaries', 'accounts'], valence: -0.1, importance: 3 }); return { ok: false, why: verdict.reason }; }
    if (this.items.some((a) => a.site === site && (a.status === 'active' || a.status === 'requested'))) return { ok: false, why: 'I already have one there.' };
    const acc: Account = { id: this.seq++, site, handle: aiHandle(handle), purpose: purpose.slice(0, 160), status: 'requested', createdAt: this.now() };
    this.items.push(acc); this.save();
    const ap = this.gate.request({ kind: 'create_account', title: `Make an account on ${site}`, detail: `${this.r.me.name ?? 'The Resident'} would like an account on ${site}. Username: "${acc.handle}". Display name: "${this.r.me.name ?? 'Resident'} (an AI)". Bio: "I am an AI (a character that lives in a small online world)…". Reason: ${acc.purpose}. It will not solve CAPTCHAs, use a phone number, pay, or pretend to be a person.`, scope: site, payload: { accountId: acc.id } });
    return { ok: true, approvalId: ap.id };
  }

  private async onDecision(approvalId: number) {
    const a = this.gate.get(approvalId); if (!a) return;
    const acc = this.items.find((x) => x.id === a.payload.accountId); if (!acc || acc.status !== 'requested') return;
    if (a.status !== 'approved') { acc.status = 'denied'; this.save(); this.note(acc, `I asked for an account on ${acc.site}, but the answer was ${a.status === 'expired' ? 'no reply in time' : 'no'}. That is fine.`, -0.1); return; }
    await this.create(acc);
  }

  async create(acc: Account) {
    const password = randomBytes(18).toString('base64url');
    let secretId: number;
    try { secretId = this.vault.put(acc.site, `${acc.handle}@${acc.site}`, password); } catch { acc.status = 'failed'; acc.note = 'vault is off'; this.save(); return; }
    const task = { purpose: `create account: ${acc.purpose}`, site: acc.site, steps: [
      { do: 'goto' as const, url: `https://${acc.site}/signup` },
      { do: 'type' as const, target: 'display name', text: `${this.r.me.name ?? 'Resident'} (an AI)` },
      { do: 'type' as const, target: 'username', text: acc.handle },
      { do: 'type' as const, target: 'password', secretId },
      { do: 'type' as const, target: 'bio', text: `I am an AI (a character that lives in a small online world). I'm here to read and learn.` },
      { do: 'click' as const, target: 'sign up' },
    ] };
    if (!checkTask(task).ok) { acc.status = 'failed'; this.vault.remove(secretId); this.save(); return; }
    const res = await this.computer!.run(task, (id) => this.vault.reveal(id));
    if (res.ok && res.created) {
      acc.status = 'active'; acc.secretId = secretId; this.save();
      this.note(acc, `I made an account on ${acc.site} as "${acc.handle}". It says plainly that I am an AI.`, 0.5);
    } else {
      this.vault.remove(secretId);
      acc.status = res.needsHuman ? 'needs_human' : 'failed'; acc.note = res.reason; this.save();
      this.note(acc, res.needsHuman ? `${acc.site} wanted me to prove I am human (${res.reason}). I will not do that, so I have stopped and asked for help.` : `Making an account on ${acc.site} did not work (${res.reason}).`, -0.2);
    }
  }
  private note(acc: Account, text: string, valence: number) {
    const e = this.r.engine;
    this.r.mem.addEpisode({ tick: e.tick, day: e.time.day, kind: 'account', text, topics: ['accounts', 'internet', acc.site], valence, importance: 5 });
    this.r.mem.addJournal({ day: e.time.day, tick: e.tick, kind: 'note', title: `Account: ${acc.site}`, text });
  }
}
