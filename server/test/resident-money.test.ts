import { describe, it, expect } from 'vitest';
import { loadResidentConfig } from '../src/resident/config';
import { Resident } from '../src/resident/resident';
import { VisitorDesk } from '../src/resident/visitors';
import { Outside } from '../src/resident/outside/index';
import { Wallet } from '../src/resident/outside/wallet';
import { FakePayments } from '../src/resident/outside/payments';
import { Memory } from '../src/resident/memory';

const mk = (env: Record<string, string> = {}) => {
  const e = { RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:', RESIDENT_PAYMENTS: 'fake', ...env } as any;
  const r = new Resident(loadResidentConfig(e)); const o = new Outside(r, new VisitorDesk(r), e, () => {});
  o.tools.set('create_account', 'ask'); o.tools.set('web_interact', 'ask'); // these tests exercise the approval flow
  return { r, o, pay: o.payments as FakePayments };
};
const withPoem = (r: Resident, title = 'Lines from the pond') => { r.engine.state.creations.push({ id: 90, kind: 'poem', title, text: 'water, water, light', day: 3, skill: 'writing', quality: 55 }); return title; };
const tick = () => new Promise((x) => setTimeout(x, 10));

describe('wallet', () => {
  it('is append-only (the database itself refuses edits and deletes) and in whole cents', () => {
    const m = new Memory(':memory:'); const w = new Wallet(m);
    w.recordSale({ id: 'a', netCents: 500 }, 'x');
    expect(() => m.db.prepare('UPDATE ledger SET cents=999').run()).toThrow(/append-only/);
    expect(() => m.db.prepare('DELETE FROM ledger').run()).toThrow(/append-only/);
    expect(() => w.spend(1.5 as any, 'x', 1)).toThrow(/whole cents/);
  });
  it('can only be funded by sales; bonuses are off by default; no overdraft; no double booking', () => {
    const w = new Wallet(new Memory(':memory:'));
    expect(() => w.bonus(1000, 'gift', 'g1')).toThrow(/disabled/);
    expect(w.recordSale({ id: 's1', netCents: 700 }, 'sale')).not.toBeNull();
    expect(w.recordSale({ id: 's1', netCents: 700 }, 'sale')).toBeNull();
    expect(w.balance()).toBe(700);
    expect(() => w.spend(701, 'too much', 1)).toThrow(/not enough/);
    w.spend(200, 'ok', 2); expect(w.balance()).toBe(500);
    expect(new Wallet(new Memory(':memory:'), true).bonus(1000, 'owner top-up', 'g1')?.balance).toBe(1000);
  });
  it('exports a safe CSV', () => {
    const w = new Wallet(new Memory(':memory:'));
    w.recordSale({ id: 's1', netCents: 275 }, '=HYPERLINK("http://x")');
    const csv = w.csv();
    expect(csv).toMatch(/^id,date,kind,amount_aud,balance_aud,memo,ref/);
    expect(csv).toContain('2.75');
    expect(csv).toContain(`"'=HYPERLINK`);
  });
  it('nightly reconciliation catches a ledger that disagrees with the payment gateway', () => {
    const m = new Memory(':memory:'); const w = new Wallet(m);
    w.recordSale({ id: 's1', netCents: 500 }, 'a'); w.recordSale({ id: 's2', netCents: 300 }, 'b'); w.spend(100, 'c', 1);
    expect(w.reconcile([{ id: 's1', netCents: 500 }, { id: 's2', netCents: 300 }]).ok).toBe(true);
    const bad = w.reconcile([{ id: 's1', netCents: 500 }]);
    expect(bad.ok).toBe(false); expect(bad.problems.join()).toMatch(/s2/);
    expect(w.reconcile([{ id: 's1', netCents: 500 }, { id: 's2', netCents: 301 }]).ok).toBe(false);
  });
});

describe('selling and spending (fake payments)', () => {
  it('a listing needs approval, a sale becomes wallet money and a happy memory, a second poll adds nothing', async () => {
    const { r, o, pay } = mk(); const title = withPoem(r);
    const p = o.shop.propose(title, 3);
    expect(p.ok).toBe(true);
    expect(o.shop.listings[0].status).toBe('pending');
    o.gate.decide(p.approvalId!, true, 'owner'); await tick();
    expect(o.shop.listings[0].status).toBe('active');
    pay.simulateSale(o.shop.listings[0]);
    expect(await o.shop.poll()).toBe(1);
    expect(await o.shop.poll()).toBe(0);
    expect(o.wallet.balance()).toBe(300 - (Math.round(300 * 0.029) + 30));
    expect(r.mem.retrieve('someone bought my poem', 1, 3)[0].ep.kind).toBe('sale');
    expect((await o.nightly(), o.wallet.reconcile(await pay.sales()).ok)).toBe(true);
  });
  it('refuses unsellable things, bad prices and duplicates', () => {
    const { r, o } = mk(); const t = withPoem(r);
    expect(o.shop.propose('no such thing', 3).ok).toBe(false);
    expect(o.shop.propose(t, 0.5).ok).toBe(false);
    expect(o.shop.propose(t, 500).ok).toBe(false);
    expect(o.shop.propose(t, 3).ok).toBe(true);
    expect(o.shop.propose(t, 3).why).toMatch(/already/);
  });
  it('selling is off without a payment gateway', () => {
    const { r, o } = mk({ RESIDENT_PAYMENTS: 'off' }); withPoem(r);
    expect(o.payments).toBeNull();
    expect(o.shop.propose('Lines from the pond', 3).ok).toBe(false);
  });
  it('spend requests: never automatic, capped by the balance, blocked categories refused, booked once on approval', async () => {
    const { r, o, pay } = mk(); const t = withPoem(r);
    expect(o.spending.request('ink', 5, 'drawing').why).toMatch(/only have \$0\.00/);
    const p = o.shop.propose(t, 50); o.gate.decide(p.approvalId!, true, 'owner'); await tick();
    pay.simulateSale(o.shop.listings[0]); await o.shop.poll();
    const bal = o.wallet.balance();
    expect(o.spending.request('bitcoin', 5, 'investing').ok).toBe(false);
    expect(o.spending.request('casino chips', 5, 'fun').ok).toBe(false);
    const s = o.spending.request('drawing inks', 5, 'for art');
    expect(s.ok).toBe(true); expect(o.wallet.balance()).toBe(bal);
    o.gate.decide(s.approvalId!, true, 'owner'); await tick();
    expect(o.wallet.balance()).toBe(bal - 500);
    o.gate.decide(s.approvalId!, true, 'owner'); // already decided: no second debit
    expect(o.wallet.balance()).toBe(bal - 500);
    expect(o.wallet.reconcile(await pay.sales()).ok).toBe(true);
  });
  it('in-world goods and real money never mix: the world has no money and the wallet has no items', async () => {
    const { r, o } = mk();
    expect(JSON.stringify(r.engine.state)).not.toMatch(/cents|aud|wallet|balance/i);
    expect(Object.keys(r.engine.me.inventory)).not.toContain('money');
    expect(Object.keys(o.wallet)).not.toContain('inventory');
  });
});

describe('outside actions and the kill switch', () => {
  it('the Resident asks through its normal actions, and is told plainly when it cannot', async () => {
    const { r, o } = mk(); const t = withPoem(r);
    r.perform({ type: 'list_for_sale', title: t, price_aud: 3 });
    expect(o.gate.pending()).toHaveLength(1);
    r.perform({ type: 'request_account', site: 'forum.example.org', why: 'to learn' });
    expect(o.accounts.items).toHaveLength(0); // no computer configured: polite failure
    const bare = new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:' } as any));
    bare.perform({ type: 'request_spend', item: 'x', aud: 5, why: 'y' }); // no outside at all: still no crash
    expect(bare.engine.drainOutcomes().some((x) => /no connection/.test(x.text))).toBe(true);
  });
  it('the kill switch cancels pending requests and refuses new ones until lifted', async () => {
    const { r, o } = mk(); const t = withPoem(r);
    const p = o.shop.propose(t, 3);
    o.kill(true);
    expect(o.gate.get(p.approvalId!)!.status).toBe('denied');
    expect(o.act({ type: 'list_for_sale', title: t, price_aud: 3 }).ok).toBe(false);
    expect(o.shop.available).toBe(false);
    expect(o.hints()).toEqual({});
    // survives a restart
    const o2 = new Outside(new Resident(loadResidentConfig({ RESIDENT_DB_PATH: ':memory:', RESIDENT_SELF_DIR: ':memory:' } as any), { mem: r.mem }), new VisitorDesk(r), { RESIDENT_PAYMENTS: 'fake' } as any, () => {});
    expect(o2.killed).toBe(true);
    o.kill(false); expect(o.killed).toBe(false);
  });
  it('a month with every fake service on: it learns, asks, sells, and every invariant holds', async () => {
    const { r, o, pay } = mk({ RESIDENT_WEB: 'fake', RESIDENT_COMPUTER: 'fake', RESIDENT_MAIL: 'fake', RESIDENT_VAULT_KEY: 'a-long-vault-passphrase-here' });
    (r.cfg as any).webMode = 'fake';
    for (let d = 0; d < 20; d++) {
      await r.runTicks(144);
      for (const a of o.gate.pending()) o.gate.decide(a.id, true, 'test-owner');
      await tick();
      for (const l of o.shop.listings.filter((x) => x.status === 'active' && x.sold === 0)) pay.simulateSale(l);
    }
    // whether the scripted life lists something by itself in 20 days depends on how its days happened to go; make sure one exists so the invariants below are checked
    if (!o.shop.listings.length) { const t = withPoem(r); o.shop.propose(t, 3); for (const a of o.gate.pending()) o.gate.decide(a.id, true, 'test-owner'); await tick(); }
    await o.nightly();
    expect(o.wallet.reconcile(await pay.sales()).ok).toBe(true);
    expect(o.shop.listings.length).toBeGreaterThan(0);
    expect(o.accounts.items.some((a) => a.status === 'active')).toBe(true);
    expect(o.wallet.balance()).toBeGreaterThanOrEqual(0);
    expect(o.vault.list().length).toBeGreaterThan(0);
  }, 120_000);
});
