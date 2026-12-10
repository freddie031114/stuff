# Morning report: The Resident

_Plain-language summary. Updated at every commit._

## 1. What exists, and how far I got

**All stages 0-15 are built and working on fake services.** You now have one AI "Resident" who lives in a small 3D world, by itself, around the clock, and nobody has to tell it what to do.
It starts with nothing (a bare clearing, no shelter, no food), has to survive, and then builds a settlement. As it lives, it develops tastes, beliefs, skills, a way of speaking and a written
description of itself, and **every lasting change is linked to the moments that caused it**.

It is honest that it is an AI. It never claims to be human, and the rules about what it must never do (no adult / gambling / crypto sites, no fake identities, no CAPTCHA tricks, no card details) are enforced in code, not just in its instructions.

Tonight everything ran **offline on a free "mock mind"**. I did not use any real service and spent no money (no keys were provided). In a 30-day test on six different random worlds it survived all of them; the growth check (12 tests) passes.

**Not finished / not tested for real** (details in section 4): the real install on your server, real payments, real email, live AI thinking, live Discord.

## 2. Your to-do list, in order

1. **Look at it now (2 minutes, free).** On a computer: `npm install`, `npm run build -w client`, `npm run start -w server`, open http://localhost:8787. To watch growth fast: `RESIDENT_LIFE_SPEED=200 npm run start -w server`.
2. **See how it grew, headless.** `npm run sim -- --days 30 --seed 5` prints a plain report. How to read the Growth tab and run the growth test: [docs/GROWTH_GUIDE.md](docs/GROWTH_GUIDE.md).
3. **Get a paid API key so it can really think** (Anthropic or Gemini, prepaid, with a spending limit; the free Gemini tier lets Google train on prompts, so don't use it with visitors). Steps: [SETUP_FOR_HUMAN.md](SETUP_FOR_HUMAN.md) §1. Costs and caps: [docs/COST.md](docs/COST.md).
   Then run `npm run eval:growth` with the key to check real growth (it caps itself at US$1).
4. **Put it on your Vultr server** by pasting one line into the Vultr console: [DEPLOY_FOR_HUMAN.md](DEPLOY_FOR_HUMAN.md). It is built to leave your VPN alone (private Node, memory-capped, low priority, no firewall changes). It prints a panel password at the end.
5. **Reach it from your phone** with a free Cloudflare Tunnel: [DEPLOY_FOR_HUMAN.md](DEPLOY_FOR_HUMAN.md) step 3.
6. **Discord server and bot** (optional): [SETUP_FOR_HUMAN.md](SETUP_FOR_HUMAN.md) §2.
7. **Phone panel at `/panel`**: log in with the panel password; approve or deny what the Resident asks for with one tap; the big kill switch turns off everything that reaches outside its world. [SETUP_FOR_HUMAN.md](SETUP_FOR_HUMAN.md) §4.
8. **Optional extras**: second machine with a sandboxed browser ([DEPLOY_COMPUTER_FOR_HUMAN.md](DEPLOY_COMPUTER_FOR_HUMAN.md)); a mailbox and a domain ([SETUP_FOR_HUMAN.md](SETUP_FOR_HUMAN.md) §5); money and selling rules: [docs/MONEY.md](docs/MONEY.md), [docs/SELLING.md](docs/SELLING.md).

## 3. Best screenshots

| | |
|---|---|
| ![day 1](docs/screenshots/resident-day1.png) | Day 1: a bare clearing |
| ![day 31](docs/screenshots/resident-world.png) | Day 31: shelter, fire, garden, workshop it built itself |
| ![changes](docs/screenshots/resident-changes.png) | Every change with its cause |
| ![growth](docs/screenshots/resident-growth.png) | Growth charts |
| ![day one vs now](docs/screenshots/resident-dayone.png) | Day one vs now, word by word |
| ![story](docs/screenshots/resident-story.png) | Life story |
| ![settlement](docs/screenshots/resident-settlement.png) | Settlement time-lapse |
| <img src="docs/screenshots/resident-mobile.png" width="200"> | On a phone |
| <img src="docs/screenshots/panel-approvals.png" width="200"> | Your phone panel: approvals |

More: `docs/screenshots/` (journal, know-how, gallery, visit, things-I-got-wrong, money and accounts panels).

## 4. Things that went wrong or are untested

- **The server install has never run on a real server.** There was no systemd or Docker in my sandbox. The scripts pass shellcheck and structural tests and I ran the release bundle from a clean folder (it works, ~96 MB RAM), but expect to possibly debug the first install. The container test in `deploy/test/` was written but not run.
- **Live AI was never tried** (no key). The Anthropic/Gemini code is tested against local fake servers only.
- **Real payments and real email are not built** (fake versions only), so it cannot take or send real money or mail yet.
- **Winter is hard.** Early on it sometimes collapsed from cold or hunger (0-3 times in 30 days across test worlds). I fixed the worst case; it always recovers, and the Life story page shows it.
- Not built: richer body/home customisation and deeper tech tiers.
- Everything I hit along the way (and how I fixed it) is in `DECISIONS.md` and `PROGRESS.md`.

## 5. Decisions I made for you

Full one-line list in [DECISIONS.md](DECISIONS.md). The ones that matter most:
- Default mode is the Resident; the old Tiny Town still runs with `TOWN_MODE=legacy` (old docs are in `docs/LEGACY_*`).
- Nothing reaches the outside world without your approval; spending is never "always allowed"; money in the wallet comes only from sales.
- Visitor and Discord text is never sent to a live AI unless you confirm you are on a paid tier.
- Installs privately under `/opt/resident`, listening only on the server itself; public access is through a Cloudflare Tunnel, no open ports.
- No keys, no spending, no real contacts tonight. `.env` is git-ignored; `.env.example` lists every setting.
