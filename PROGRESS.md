# Progress: The Resident

**Current stage:** 15 done (growth evaluation + soak) → backlog partly done. Everything below runs offline on fakes; nothing real has been contacted.
(The earlier Tiny Town progress log is kept in `docs/LEGACY_PROGRESS.md`.)

## Stages
- **0** Repo, tooling, mock/real LLM interface, offline-first rule (`TOWN_MODE=legacy` keeps the old town runnable).
- **1** Bare world (56×56 map, day 0 at 06:00, 144 ticks/day, 4 seasons × 7 days), needs, survival actions, deterministic sim with 12 invariants. Seeds 1-6 for 30 days: all invariants hold.
- **2** Resident mind: stable cached prompt prefix + dynamic part, Zod-validated actions (31 types), mock mind, Anthropic and Gemini REST providers with a spend cap and fallback.
- **3** Memory with evidence links; nightly episodes and weekly summaries.
- **4** Tastes (with hysteresis), beliefs (with sources and revisions), skills (with milestones), voice stats, temperament drift (bounded).
- **5** Self-model as numbered versions (`self/vNNNN.md`), at most 4 changes per revision, each citing evidence.
- **6** Building and making: recipes it discovers, its own designs, creations in the world and a gallery.
- **7** Client: 3D scene (day/night, weather, seasons), Journal, How I've changed, Growth charts, Day one vs now, Settlement time-lapse, Know-how, Gallery, Visit, Life story, Things I got wrong, Sound toggle, phone layout.
- **8** Visitors: whispers, gifts, exhibits, screened and rate-limited; red-team tests.
- **9** Safety rules in code (`hardno.ts`): SSRF, adult, gambling, crypto, downloads; approval gate; no claiming to be human.
- **10** Web learning loop (fake + HTTP + Brave search): question → search → read → notes → low-confidence beliefs sourced `web:<host>`.
- **11** Discord gateway + bridge (fake and discord.js), paid-tier withholding of visitor/Discord text from live models.
- **12** Computer gateway (fake / remote) with a Playwright worker for a second machine (real headless-Chromium test passes).
- **13** Accounts, wallet (append-only AUD-cents ledger funded only by sales), fake payments, shop listings and spend requests, all through approvals; kill switch.
- **14** Owner panel `/panel` (password, one-tap approvals, costs, money, accounts, visitors, safety, kill switch, CSV); installer, update, uninstall, status, backup, emergency-stop scripts; release bundle.
- **15** `npm run eval:growth` (12 checks, mock passes), 5,000-tick soak, docs (guides for the human, growth guide, cost, money, perf, architecture).

## Backlog done
Holidays; dream-inspired creations; funnier mock thoughts; "Things I got wrong" page; Life story page; Sound toggle; real-weather mirroring (`RESIDENT_REAL_WEATHER`); replay scrubbing (Settlement tab).

## Measured
- Full suite: 33 test files (~260 tests). 30-day headless sim ≈ 3.5 s. Release server steady RSS ≈ 96 MB. See `docs/PERF.md`.

## Blocked / not built (honest list)
- **Install on a real Vultr box is untested** (no systemd or root VM here). Scripts pass shellcheck, dry-run and structural tests; the Docker test in `deploy/test/` was written but **not run** (no Docker daemon in the sandbox).
- **Real payments**: only a fake provider exists. No real money can move.
- **Real mailbox (IMAP/SMTP)**: only a fake mail gateway.
- **Live LLM**: never exercised (no key supplied tonight). The provider code is tested against local fake APIs only.
- Not built: richer body/home customisation, deeper tech tiers beyond the first few recipes.
- Discord live mode untested against real Discord.

## Overnight round 2 (ops box, live on Gemini)
- **16 Inner life** (`inner.ts`): self-chosen goals (max 3), persistent moods that blend day to day, boredom/curiosity drivers, nightly reflection that can set goals, revise beliefs and write private notes, per-visitor relationships with stages.
- **17 Wonders** (`wonders.ts`): rare sky events (aurora, meteors, fireflies, rainbow, bloom, gold mist, comet, snow), hidden discoverable things that spawn over time, five three-clue mysteries.
- **18 Watching experience**: thought bubble with typing and next intent, story feed, "while you were gone" recap, highlights timeline with replay, cinematic follow camera (auto / follow / free), mood visuals, button-only nudges and polls, Inner life / Wonders / Watch-it-think pages, ambient sound + chimes, first-visit intro card.
- **19 Public presence**: `/blog` and `/blog.rss` (AI disclosure banner, private notes never shown), optional ntfy alerts (off unless `RESIDENT_NTFY_TOPIC` set).
- **20 Tools policy** (`outside/tools.ts`): auto / ask / off per tool, activity log, `publish` action, keyless Wikipedia search. Spending always asks.
- **21 Panel**: big phone-friendly approval inbox with badge, Tools tab, private notes tab.
- Privacy: visitor ids are hashed in public views; tested.
- Deploy without GitHub credentials: `deploy/ops-deploy.sh`.
- Measured: 36 test files, 276 passing; 40-day sims on 4 seeds hold all invariants.

## Overnight round 3 (ops box, live on Gemini)
- **22 Model router** (`router.ts`, `llm.ts`): chains per job, per-model quotas/cooldowns/breaker in SQLite, Pacific-midnight reset, Retry-After, paced flash-lite fallback, per-model timeouts, Gemma quirks (skip thought parts, system prompt fallback), brains view in `/api/stats`, panel Brains tab, model label in the thought bubble. 28 tests.
- **23 Notifications** (`alerts.ts`, `push.ts`): ntfy + Web Push, rate limit, dedupe, quiet hours, history, panel card with QR; PWA (manifest, icons, service worker, install, notify-me). 17+ tests.
- **24 Voice**: human-like way of talking, still honest that it is an AI.
- Fix: visitor-derived beliefs no longer reach the nightly prompt on a free key.
- Blocked: migration to the OVH box (no root). Measured: 38 test files, 322 passing.
- **25 Workstation** (`server/src/resident/workstation/`, `ops/workstation/`): the Resident's own sandboxed computer. Policy + safe GET + egress proxy + reader and Chromium browsers + worker with approval tokens, STOP file, limits; Resident-side client, `workstation` approval kind, `computer` action, panel Computer tab, public Its-computer tab. Live in reader mode on vpn2 via reverse tunnel. 354 tests passing.
