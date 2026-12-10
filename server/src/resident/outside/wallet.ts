import type { Memory } from '../memory.js';

export type LedgerKind = 'sale' | 'bonus' | 'spend' | 'fee' | 'refund';
export interface LedgerEntry { id: number; ts: number; kind: LedgerKind; cents: number; balance: number; memo: string; ref: string }
export interface GatewaySaleLike { id: string; netCents: number }

/**
 * The Resident's real-money wallet: append-only, whole Australian cents, funded ONLY by verified sales from a payment gateway.
 * (RESIDENT_ALLOW_BONUS=true lets the owner top it up by hand; the default is false.) Nothing in the world engine can read or
 * write this: in-world goods and real money never mix. SQLite triggers refuse any UPDATE or DELETE.
 */
export class Wallet {
  constructor(private mem: Memory, private allowBonus = false, private now: () => number = Date.now) {
    mem.exec(`CREATE TABLE IF NOT EXISTS ledger(
      id INTEGER PRIMARY KEY AUTOINCREMENT, ts INTEGER NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('sale','bonus','spend','fee','refund')),
      cents INTEGER NOT NULL, balance INTEGER NOT NULL CHECK(balance >= 0), memo TEXT NOT NULL, ref TEXT NOT NULL UNIQUE);
      CREATE TRIGGER IF NOT EXISTS ledger_no_update BEFORE UPDATE ON ledger BEGIN SELECT RAISE(ABORT, 'ledger is append-only'); END;
      CREATE TRIGGER IF NOT EXISTS ledger_no_delete BEFORE DELETE ON ledger BEGIN SELECT RAISE(ABORT, 'ledger is append-only'); END;`);
  }
  balance(): number { return (this.mem.db.prepare('SELECT balance FROM ledger ORDER BY id DESC LIMIT 1').get() as any)?.balance ?? 0; }
  entries(limit = 200): LedgerEntry[] { return this.mem.db.prepare('SELECT * FROM ledger ORDER BY id DESC LIMIT ?').all(limit) as LedgerEntry[]; }
  has(ref: string): boolean { return !!this.mem.db.prepare('SELECT 1 FROM ledger WHERE ref=?').get(ref); }
  private add(kind: LedgerKind, cents: number, memo: string, ref: string): LedgerEntry | null {
    if (!Number.isInteger(cents) || cents === 0) throw new Error('amounts are whole cents');
    if (this.has(ref)) return null; // idempotent: the same sale or spend is never booked twice
    const bal = this.balance() + cents;
    if (bal < 0) throw new Error('not enough money in the wallet');
    const id = Number(this.mem.db.prepare('INSERT INTO ledger(ts,kind,cents,balance,memo,ref) VALUES(?,?,?,?,?,?)').run(this.now(), kind, cents, bal, memo.slice(0, 200), ref).lastInsertRowid);
    return { id, ts: this.now(), kind, cents, balance: bal, memo, ref };
  }
  /** Money in from a verified gateway sale (net of the gateway's fee). The only automatic way in. */
  recordSale(sale: GatewaySaleLike, memo: string) { if (sale.netCents <= 0) return null; return this.add('sale', sale.netCents, memo, `sale:${sale.id}`); }
  /** Owner top-up; off unless RESIDENT_ALLOW_BONUS=true. */
  bonus(cents: number, memo: string, ref: string) { if (!this.allowBonus) throw new Error('bonus credits are disabled (RESIDENT_ALLOW_BONUS=false)'); if (cents <= 0) throw new Error('a bonus must be positive'); return this.add('bonus', cents, memo, `bonus:${ref}`); }
  /** Money out for an approved Spend Request. */
  spend(cents: number, memo: string, approvalId: number) { if (cents <= 0) throw new Error('spend must be positive'); return this.add('spend', -cents, memo, `spend:${approvalId}`); }
  refund(cents: number, memo: string, ref: string) { if (cents <= 0) throw new Error('refund must be positive'); return this.add('refund', -cents, memo, `refund:${ref}`); }
  totals() {
    const rows = this.mem.db.prepare('SELECT kind, SUM(cents) s FROM ledger GROUP BY kind').all() as Array<{ kind: LedgerKind; s: number }>;
    const t: Record<string, number> = { sale: 0, bonus: 0, spend: 0, fee: 0, refund: 0 };
    for (const r of rows) t[r.kind] = r.s;
    return t;
  }
  csv(): string {
    const rows = (this.mem.db.prepare('SELECT * FROM ledger ORDER BY id').all() as LedgerEntry[]);
    const q = (s: string) => `"${s.replace(/"/g, '""').replace(/^[=+\-@]/, "'$&")}"`; // no spreadsheet formula injection
    return ['id,date,kind,amount_aud,balance_aud,memo,ref', ...rows.map((r) => [r.id, new Date(r.ts).toISOString(), r.kind, (r.cents / 100).toFixed(2), (r.balance / 100).toFixed(2), q(r.memo), q(r.ref)].join(','))].join('\n') + '\n';
  }
  /**
   * Nightly reconciliation: the running balance must equal the sum of entries, never dip below zero, every sale must exist at the
   * gateway with the same net amount, and no money may come from anywhere but sales (and bonuses only when allowed).
   */
  reconcile(gatewaySales: GatewaySaleLike[] | null): { ok: boolean; problems: string[]; balance: number } {
    const rows = this.mem.db.prepare('SELECT * FROM ledger ORDER BY id').all() as LedgerEntry[];
    const problems: string[] = []; let run = 0;
    for (const r of rows) {
      run += r.cents;
      if (run !== r.balance) problems.push(`entry ${r.id}: running balance ${run} != recorded ${r.balance}`);
      if (r.kind === 'bonus' && !this.allowBonus) problems.push(`entry ${r.id}: bonus credit while bonuses are disabled`);
      if ((r.kind === 'sale' || r.kind === 'bonus') && r.cents <= 0) problems.push(`entry ${r.id}: credit is not positive`);
      if ((r.kind === 'spend' || r.kind === 'refund' || r.kind === 'fee') && r.cents >= 0) problems.push(`entry ${r.id}: debit is not negative`);
    }
    if (run !== this.balance()) problems.push('balance mismatch');
    if (gatewaySales) {
      const byId = new Map(gatewaySales.map((s) => [`sale:${s.id}`, s.netCents]));
      for (const r of rows.filter((x) => x.kind === 'sale')) if (byId.get(r.ref) !== r.cents) problems.push(`sale ${r.ref} is not at the gateway for ${r.cents}`);
    }
    return { ok: problems.length === 0, problems, balance: run };
  }
}
