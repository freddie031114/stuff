import type { Resident } from '../resident.js';
import type { ApprovalGate } from './approvals.js';
import type { Wallet } from './wallet.js';

const BLOCKED = /(porn|xxx|adult|casino|bet(ting)?\b|poker|gambl|lottery|crypto|bitcoin|nft\b|token|weapon|gun\b|vape|tobacco|alcohol|gift ?card|card details)/i;

/** Spend Requests: the Resident asks to spend wallet money; a person approves; the wallet books it. Never automatic. */
export class Spending {
  constructor(private r: Resident, private gate: ApprovalGate, private wallet: Wallet) {
    gate.subscribe((a, change) => { if (change === 'decided' && a.kind === 'spend') this.onDecision(a.id); });
  }
  request(item: string, aud: number, why: string): { ok: boolean; why?: string; approvalId?: number } {
    const cents = Math.round(aud * 100);
    if (this.r.killed) return { ok: false, why: 'everything outside is switched off.' };
    if (cents <= 0 || cents > 20_000) return { ok: false, why: 'that amount is not allowed.' };
    if (BLOCKED.test(`${item} ${why}`)) { this.r.mem.addEpisode({ tick: this.r.engine.tick, day: this.r.engine.time.day, kind: 'boundary', text: `I thought about buying “${item}”, but that is something I will not spend on.`, topics: ['boundaries', 'money'], valence: -0.1, importance: 3 }); return { ok: false, why: 'I will not spend money on that.' }; }
    if (cents > this.wallet.balance()) return { ok: false, why: `I only have $${(this.wallet.balance() / 100).toFixed(2)} AUD.` };
    const a = this.gate.request({ kind: 'spend', title: `Spend $${(cents / 100).toFixed(2)} AUD on ${item.slice(0, 60)}`, detail: `${this.r.me.name ?? 'The Resident'} asks to spend $${(cents / 100).toFixed(2)} AUD from its wallet (balance $${(this.wallet.balance() / 100).toFixed(2)}). Reason: ${why.slice(0, 200)}. Nothing is paid until you approve; you then make the purchase yourself.`, scope: item.toLowerCase().slice(0, 40), cents, payload: { item, why } });
    return { ok: true, approvalId: a.id };
  }
  private onDecision(id: number) {
    const a = this.gate.get(id); if (!a || a.status !== 'approved' || !a.cents) return;
    try { this.wallet.spend(a.cents, `Spend: ${String(a.payload.item)}`, a.id); } catch { return; }
    const e = this.r.engine;
    this.r.mem.addEpisode({ tick: e.tick, day: e.time.day, kind: 'spend', text: `I was allowed to spend $${(a.cents / 100).toFixed(2)} AUD on ${String(a.payload.item)}.`, topics: ['money', 'choices'], valence: 0.5, importance: 5 });
  }
}
