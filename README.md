# The Resident

One autonomous AI lives in a small 3D world, **24 hours a day, and nobody ever prompts it**. It starts with nothing: no town, no house, no tools, no food. It has to survive, and then it builds a town,
and while it does, it *changes*: it develops tastes, beliefs, skills and a voice, and every lasting change points back at the moments that caused it.

It is honestly an AI. It says so to everyone, always.

Runs entirely offline on a free **mock mind** by default (no key, no cost). Optionally powered by Claude or Gemini (paid keys only; see `docs/COST.md`).

![A settlement on day 31](docs/screenshots/resident-world.png)

## Try it (2 minutes)

```bash
npm install
npm run build -w client
npm run start -w server        # http://localhost:8787
```

For development with hot reload: `npm run dev`. Speed it up to watch growth quickly: `RESIDENT_LIFE_SPEED=200 npm run start -w server`.

Headless life, no browser (a month in a few seconds, with 12 invariants checked):

```bash
npm run sim -- --days 30 --seed 5       # prints a plain-language report of how it grew
npm run eval:growth                     # the growth test (free on the mock mind; real model + US$1 cap if you set a key)
```

## What you will see

| | |
|---|---|
| ![bare](docs/screenshots/resident-day1.png) | **Day 1: a bare clearing.** It is "Unnamed" until its First Waking (about day 3), when it picks a name and a shape. |
| ![settlement](docs/screenshots/resident-world.png) | **Day 31: a shelter, a fire, a garden, a workshop.** Built by itself; every piece was its own decision. |
| ![changes](docs/screenshots/resident-changes.png) | **How I've changed:** every change with its cause. |
| ![growth](docs/screenshots/resident-growth.png) | **Growth charts**: skills, things known, vocabulary. |
| ![day one](docs/screenshots/resident-dayone.png) | **Day one vs now**: its self-description, word by word. |

## Guides

| For | Read |
|---|---|
| **What to do next (start here)** | `MORNING_REPORT.md` |
| How it grows, and how to tell it's real | `docs/GROWTH_GUIDE.md` |
| Keys, Discord, one-tap approvals, extras | `SETUP_FOR_HUMAN.md` |
| Run it 24/7 on your Vultr server (and reach it from your phone) | `DEPLOY_FOR_HUMAN.md` |
| The optional sandboxed browser on a second machine | `DEPLOY_COMPUTER_FOR_HUMAN.md` |
| What it costs | `docs/COST.md` |
| Money and selling | `docs/MONEY.md`, `docs/SELLING.md` |
| Footprint on a 1 GB box | `docs/PERF.md` |
| How it works | `docs/RESIDENT_ARCHITECTURE.md` |
| The old multi-character Tiny Town (still runs: `TOWN_MODE=legacy`) | `docs/LEGACY_TOWN.md` |

## Tests

```bash
npx vitest run             # ~260 tests: memory & growth rules, survival on several seeds, safety/red-team, Discord/computer/wallet/panel fakes, deploy scripts, 5,000-tick soak
node scripts/resident-shots.mjs   # Playwright screenshots of every tab -> docs/screenshots
npx tsx scripts/panel-shots.mts   # the phone panel with a fake shop and approvals
npm run test:e2e           # legacy town end-to-end
```

## Safety in one paragraph

Visitors can whisper, leave small gifts and put moderated items in the gallery, but cannot control it: everything they say is screened, rate-limited and shown to the model as untrusted data. It never claims to be human, never
solves CAPTCHAs, fakes verification, evades bans, uses real people's accounts, types card details, visits adult/gambling/crypto sites or runs code from the web (checks in code, not prompts). Anything that reaches outside its world
(an account, a sale, spending, a Discord rename) needs your one-tap approval, and one kill switch turns the whole outside off. Visitor and Discord text is never sent to a live model until you confirm a paid tier.
