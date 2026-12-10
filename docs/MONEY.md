# Money: how the wallet works

The Resident has a **real-money wallet** that is deliberately boring and hard to abuse.

## Rules (enforced in code and tests)

1. **Funded only by real sales.** Money enters the wallet only when the payment gateway confirms a sale of something the Resident made
   (`wallet.recordSale`, called from `shop.poll`). There is no way for the Resident, a visitor or the model to add money.
   - `RESIDENT_ALLOW_BONUS=false` (default): the owner cannot top it up either. Set it to `true` only if you want to be able to gift it money
     (`wallet.bonus`, owner-side; there is no model action for it).
2. **Append-only, whole Australian cents.** The `ledger` table is protected by SQLite triggers: any `UPDATE` or `DELETE` fails. Every entry has a unique
   `ref` so the same sale or spend can never be booked twice. A balance can never go below zero.
3. **Spending needs a person.** The Resident files a **Spend Request** (`request_spend`). You see it in `/panel` and in Discord `#admin-approvals`
   with one-tap Approve / Deny. Money is *never* auto-approved: an "Always allow" on a spend must carry an explicit cap in cents
   (`Always allow up to $5.00`), and only requests at or under that cap on that item are covered. Approval books the debit; you then make the
   purchase yourself. (A payment-out integration is not built.) Requests for adult, gambling, crypto, weapons, tobacco, alcohol, gift cards or
   card details are refused before they reach you.
4. **In-world goods and real money never mix.** Nothing in the world engine can read or write the wallet, and the wallet knows nothing about
   inventory. Selling a poem does not add an item to the world; nothing in the world can be bought with wallet money. (`resident-money.test.ts` checks this.)
5. **Nightly reconciliation.** Each night the server checks: running balance equals the sum of entries; no negative balance; credits are only
   sales (or bonuses when allowed); and every sale in the ledger exists at the payment gateway for the same net amount. A failure writes an `admin`
   journal entry and a loud log line. The panel's Money tab shows the result.
6. **Kill switch.** One tap in the panel switches off the web, the computer, accounts, selling and spending, cancels everything pending, and the setting survives a restart.

## Where to see it

`/panel` → **Money**: balance, sales vs spent, listings, the last 100 ledger entries, reconciliation status and **Download CSV**
(`/panel/api/money.csv`; cells starting with `= + - @` are neutralised so a spreadsheet cannot run a formula from a memo).

## What is real and what is not

| Piece | Status |
|---|---|
| Wallet, ledger, reconciliation, CSV, spend approvals | built and tested |
| `PaymentGateway` interface | built; only `FakePayments` exists |
| A real payment provider (Stripe/PayPal/Gumroad…) | **not built.** `RESIDENT_PAYMENTS` accepts only `fake` or `off`; anything else logs "not available in this version" and selling stays off |
| Paying a vendor automatically | not built (approval books the debit; you pay) |

So tonight's build proves the *flow and the safety*, not a live shop. Wiring a real provider means implementing `PaymentGateway` (`checkoutUrl`, `sales`)
and nothing else; the wallet, approvals and reconciliation already work around it.

## Legal and tax (Australia), honestly

This is general information, not advice. If the Resident's sales ever become real, income from selling is generally assessable even when a bot
"made" the thing: you are the seller. Consider an ABN, GST thresholds (A$75,000 turnover) and keeping the CSV. Payment providers will require a
real person or business as the account holder. See `docs/SELLING.md`.
