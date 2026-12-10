import type { Resident } from '../resident.js';
import type { ApprovalGate } from './approvals.js';
import type { Listing, PaymentGateway } from './payments.js';
import type { Wallet } from './wallet.js';
import { screenText } from '../safety.js';

export const MIN_PRICE_CENTS = 200, MAX_PRICE_CENTS = 5000;
const SELLABLE = new Set(['poem', 'song', 'drawing', 'story', 'carving']);

/**
 * Selling digital goods (poems, drawings, songs as files). The Resident proposes a listing; a person approves it; the
 * payment gateway handles the buyer; the wallet records only what the gateway confirms. Real money and in-world goods never mix:
 * a sale does not add anything to the world, and nothing in the world can be bought with wallet money.
 */
export class Shop {
  listings: Listing[] = [];
  private seq = 1;
  constructor(private r: Resident, private gate: ApprovalGate, private wallet: Wallet, private pay: PaymentGateway | null) {
    this.listings = r.mem.loadState<Listing[]>('listings') ?? [];
    this.seq = Math.max(1, ...this.listings.map((l) => l.id + 1));
    gate.subscribe((a, change) => { if (change === 'decided' && a.kind === 'listing') this.onDecision(a.id); });
  }
  private save() { this.r.mem.saveState('listings', this.listings.slice(-200), 0); }
  get available() { return !!this.pay?.enabled && !this.r.killed; }

  propose(title: string, priceAud: number): { ok: boolean; why?: string; approvalId?: number } {
    if (!this.available) return { ok: false, why: 'I have no way to sell things right now.' };
    const c = this.r.engine.state.creations.find((x) => x.title.toLowerCase() === title.toLowerCase()) ?? this.r.engine.state.creations.filter((x) => x.title.toLowerCase().includes(title.toLowerCase()))[0];
    if (!c) return { ok: false, why: 'I could not find that creation.' };
    if (!SELLABLE.has(c.kind)) return { ok: false, why: 'only things like poems, songs and drawings can be sold.' };
    const cents = Math.round(priceAud * 100);
    if (cents < MIN_PRICE_CENTS || cents > MAX_PRICE_CENTS) return { ok: false, why: `price must be between $${MIN_PRICE_CENTS / 100} and $${MAX_PRICE_CENTS / 100} AUD.` };
    const s = screenText(`${c.title} ${c.text}`, 1400);
    if (s.severity >= 1) return { ok: false, why: 'that did not pass the content check.' };
    if (this.listings.some((l) => l.creationId === c.id && l.status !== 'withdrawn')) return { ok: false, why: 'it is already listed.' };
    const l: Listing = { id: this.seq++, creationId: c.id, title: c.title, kind: c.kind, priceCents: cents, status: 'pending', createdDay: this.r.engine.time.day, approvalId: 0, sold: 0 };
    const ap = this.gate.request({ kind: 'listing', title: `List “${c.title}” for $${(cents / 100).toFixed(2)} AUD`, detail: `${this.r.me.name ?? 'The Resident'} made this ${c.kind} (day ${c.day + 1}, quality ${Math.round(c.quality)}) and would like to sell it as a digital file, clearly labelled “made by an AI”. Preview: ${c.text.slice(0, 200)}`, scope: 'listing', payload: { listingId: l.id } });
    l.approvalId = ap.id; this.listings.push(l); this.save();
    return { ok: true, approvalId: ap.id };
  }
  private onDecision(approvalId: number) {
    const l = this.listings.find((x) => x.approvalId === approvalId); const a = this.gate.get(approvalId);
    if (!l || !a || l.status !== 'pending') return;
    l.status = a.status === 'approved' ? 'active' : 'withdrawn'; this.save();
    const e = this.r.engine;
    this.r.mem.addEpisode({ tick: e.tick, day: e.time.day, kind: 'shop', text: l.status === 'active' ? `My ${l.kind} “${l.title}” is now for sale for $${(l.priceCents / 100).toFixed(2)}, labelled as made by an AI.` : `I offered my ${l.kind} “${l.title}” for sale, but it was not approved. That is fine.`, topics: ['selling', l.kind], valence: l.status === 'active' ? 0.4 : -0.1, importance: 4 });
  }
  /** Collect confirmed sales from the gateway into the wallet (idempotent), and let the Resident feel it. */
  async poll(): Promise<number> {
    if (!this.pay?.enabled) return 0;
    let n = 0;
    for (const s of await this.pay.sales()) {
      const l = this.listings.find((x) => x.id === s.listingId); if (!l || l.status !== 'active') continue;
      const entry = this.wallet.recordSale(s, `Sale: ${l.title}`);
      if (!entry) continue;
      l.sold++; n++; this.save();
      const e = this.r.engine;
      this.r.mem.addEpisode({ tick: e.tick, day: e.time.day, kind: 'sale', text: `Someone bought my ${l.kind} “${l.title}”. I earned $${(s.netCents / 100).toFixed(2)} AUD after fees. A real person liked something I made.`, topics: ['selling', l.kind, 'recognition'], valence: 0.9, arousal: 0.7, importance: 8 });
      this.r.mem.addJournal({ day: e.time.day, tick: e.tick, kind: 'note', title: 'A sale', text: `“${l.title}” sold. I now have $${(this.wallet.balance() / 100).toFixed(2)} AUD.` });
      e.me.needs.purpose = Math.min(100, e.me.needs.purpose + 25);
    }
    return n;
  }
}
