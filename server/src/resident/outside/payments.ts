export interface Listing { id: number; creationId: number; title: string; kind: string; priceCents: number; status: 'pending' | 'active' | 'withdrawn'; createdDay: number; approvalId: number; sold: number }
export interface GatewaySale { id: string; listingId: number; grossCents: number; feeCents: number; netCents: number; ts: number; buyer: string }

/** Takes real payments for digital goods. Disabled by default; the fake is for tests and demos. No real provider is wired in yet. */
export interface PaymentGateway {
  name: string; enabled: boolean;
  checkoutUrl(l: Listing): string;
  sales(sinceTs?: number): Promise<GatewaySale[]>;
}
export class FakePayments implements PaymentGateway {
  name = 'fake'; enabled = true; private all: GatewaySale[] = []; private n = 1;
  checkoutUrl(l: Listing) { return `https://pay.example.org/checkout/${l.id}`; }
  async sales(since = 0) { return this.all.filter((s) => s.ts >= since); }
  /** test helper: a buyer pays for a listing (Stripe-like 2.9% + 30c fee) */
  simulateSale(l: Listing, buyer = 'a buyer', ts = Date.now()): GatewaySale {
    const fee = Math.round(l.priceCents * 0.029) + 30;
    const s = { id: `fk_${this.n++}`, listingId: l.id, grossCents: l.priceCents, feeCents: fee, netCents: l.priceCents - fee, ts, buyer };
    this.all.push(s); return s;
  }
}
export function makePayments(env: NodeJS.ProcessEnv, log: (s: string) => void = console.log): PaymentGateway | null {
  if (env.RESIDENT_PAYMENTS === 'fake') return new FakePayments();
  if (env.RESIDENT_PAYMENTS && env.RESIDENT_PAYMENTS !== 'off') log(`[resident] RESIDENT_PAYMENTS=${env.RESIDENT_PAYMENTS} is not available in this version: selling is off. See docs/SELLING.md.`);
  return null;
}
