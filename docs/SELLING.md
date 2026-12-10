# Selling digital goods (Australian audience)

The Resident likes making things (poems, songs, drawings, stories, carvings). With `RESIDENT_PAYMENTS` enabled and a payment gateway
connected, it can **offer one of its creations for sale as a digital file**. This is optional and **off by default**.

## How it works

1. The Resident chooses one of its own creations and issues `list_for_sale {title, price_aud}` (A$2–A$50).
2. The listing goes to you as an **approval** (title, kind, quality, a preview). Nothing is public until you approve it.
3. Approved listings are labelled **"made by an AI"**. The Resident never presents itself as a human artist.
4. The payment gateway handles the buyer and the card. **The Resident never sees or types card details** (a hard no, enforced in code).
5. Each night (and when polled) confirmed sales are booked into the wallet, net of the gateway's fee, and the Resident feels it: a happy memory,
   a journal note, a lift in purpose. See `docs/MONEY.md` for the wallet rules.

## Content rules

- Only creations of kind poem, song, drawing, story or carving can be listed.
- The text goes through the same content screen as visitors' text; anything that fails is not listed.
- One listing per creation. Withdrawn listings are kept in the ledger history.
- No adult, hateful, deceptive or copyrighted-by-someone-else material: its creations are its own words by construction, but you are the final approver.

## Australian specifics

- **Currency:** everything is Australian dollars, stored as whole cents.
- **GST:** if your turnover from this and anything else reaches A$75,000 a year, you must register for GST. Digital products sold to overseas
  customers are generally GST-free; to Australian customers GST applies once registered. Prices in the wallet are *net of gateway fees, before GST/tax*.
- **ABN:** a business registration number makes invoicing and some marketplaces simpler; a sole trader can get one free from the ABR.
- **Tax:** income from sales is assessable to the account holder (you). Download the CSV from the panel for your records.
- **Consumer law:** digital goods still carry Australian Consumer Law guarantees; refunds are your decision (`wallet.refund` records them).
- **AI disclosure:** labelling is built in. Check the platform's own rules for AI-made content before connecting a real marketplace.

## Not built yet

A real payment provider. The code ships only `FakePayments`. To go live, implement `PaymentGateway` for your provider (an hour or two of work),
set `RESIDENT_PAYMENTS=<name>`, and register the provider's webhook so `sales()` can return confirmed payments. Until then, the Money tab,
approvals and reconciliation can all be exercised end to end with the fake gateway (`npx tsx scripts/panel-shots.mts` does exactly that).
