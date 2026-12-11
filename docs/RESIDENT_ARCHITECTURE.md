# The Resident: architecture

One autonomous AI lives in a bare procedural world, 24/7, and is never prompted by a human. It has to survive, then build a
town. The point of the project is **visible, evidence-traced growth**: what it likes, believes, can do and how it speaks change
over time, and every lasting change points at the specific moments that caused it.

This document is the map. The old multi-character "Tiny Town" is kept (`TOWN_MODE=legacy`, `docs/LEGACY_*.md`) but is not the default.

## Shape of the system

```
client/ (Preact + three.js)  <── REST + WebSocket ──>  server/src/resident/
                                                       ├─ engine.ts      the world and the body (survival is ENGINE code)
                                                       ├─ resident.ts    orchestrator: heartbeat, memory, reflection, revision
                                                       ├─ llm.ts         one model layer: mock | anthropic | gemini, cost, budget
                                                       ├─ memory.ts      SQLite stores (episodes, tastes, beliefs, skills, ...)
                                                       ├─ self.ts        numbered self-model versions  self/v0001.md ...
                                                       ├─ mind.ts        prompts + deterministic mock generators
                                                       ├─ policy.ts      the scripted "sensible survivor" used by the mock mind
                                                       ├─ safety.ts, visitors.ts   untrusted input, whispers, gifts, exhibition
                                                       ├─ api.ts, panel.ts, runner.ts, main.ts
                                                       └─ outside/       everything beyond the world, each behind an interface
```

Data: `data/resident.db` (SQLite, WAL), `data/self/vNNNN.md` (the self-model, exported as markdown on every revision).

## Time

- One tick = 10 game minutes; 144 ticks per game day; a game year is 28 days (4 seasons of 7).
- `RESIDENT_LIFE_SPEED` (default 4) is game days per real day, so seconds per tick = 86400 / (speed × 144).
- `RESIDENT_HEARTBEAT_SECONDS` (default 180) is how often the *mind* is consulted when nothing urgent happens. The engine walks the body
  between heartbeats by following a **plan** (a queue of steps) the mind chose. An urgent need or a collapse interrupts a plan.

## The mind and the body

The **engine** (`engine.ts`) owns physics: hunger, thirst, energy, warmth, health, weather, seasons, collapse, regrowth, decay.
Survival is code, so a bad model reply can never kill the Resident. A collapse is not permanent death: it wakes at its bed with reduced
stats, drops what it carried, and after three collapses in a week the **mercy rule** softens the world for a few days.

The **mind** chooses *actions*: Zod-validated, 31 types (move, gather, eat, drink, craft, combine, build, plant, harvest, store, make a
creation, write a journal entry, ask a question, browse, say something, name a place, design a blueprint, and three that reach outside
the world). Anything invalid is rejected and the turn falls back to a safe default. Plan-level actions (e.g. *build a shelter*) run over many ticks,
so one model call buys many ticks of life. That is why a day costs a few hundred calls, not thousands.

Three **roles** each have their own model and effort: `routine` (turns), `reflect` (nightly reflection, weekly synthesis), `revision`
(identity revision). A mock provider answers all of them with deterministic generators (`mind.ts`, `policy.ts`) at zero cost.

## Memory and growth (the heart of it)

Time scales: moments → days → weeks → months.

| Store | What it holds | How it changes |
|---|---|---|
| **Episodes** | one row per remembered moment, with valence, importance, topics | written every few ticks; old unimportant ones are consolidated into weekly summaries and forgotten |
| **Tastes** | affect per topic (EMA of valence) | become *present* after ≥4 experiences and |affect| ≥ 0.22; hysteresis keeps them from flickering; flips and drift are logged |
| **Beliefs** | statements with confidence, source, history | need evidence; can be replaced or abandoned; web and visitor claims enter with low confidence and name their source |
| **Skills** | level 0–100 with milestones and slow decay | practice raises them; each milestone cites an episode |
| **Journal** | first waking, nightly reflections, weekly summaries, notes, learning | written by the Resident |
| **Changes ledger** | every lasting change: before → after, *because*, episode ids | the source of the "How I've changed" timeline |
| **Visitors** | familiarity, trust, warmth per visitor | updated by whispers and gifts |

Rhythm: **every night** (after sleep) a reflection writes a journal entry, a dream, tomorrow's plan, and lessons *with evidence ids*
(lessons whose evidence does not exist are dropped). **Weekly**, a synthesis compresses the week. **Monthly or at a change threshold**
(≥28 days, or ≥14 changes and ≥7 days), an **identity revision** proposes at most **4** changes to the self-model, each with evidence
and a reason, producing `self/vNNNN`. Temperament (a small vector seeded vaguely at birth) may drift ≤ 0.03 per revision and never more
than ±0.25 from the seed. Nothing about the Resident's identity is hard-coded except that temperament seed and its anchors (below).

**Prompt caching.** The prompt is a *stable prefix* (rules, action help, the current self-model markdown, the last three weekly summaries) plus
a *dynamic* part (live state, tastes, beliefs, skills, retrieved memories). The prefix is byte-identical between turns unless the self-model
or a summary changes; a test pins this. Retrieval = recency + importance + TF-IDF relevance (pluggable).

## Anchors (not up for revision)

It never claims to be human to real people; it is kind and honest; it does not harm or deceive; and the visitor safety rules apply.
These live in code (`safety.ts`, `outside/hardno.ts`) and in the stable prefix, not in the revisable self-model.

## The world (`world.ts`, `state.ts`, `data/*.json`)

56×56 tiles from a seed: grass, forest, water, shore, rock, clay, with resource nodes that regrow. Starts completely bare: no town, house,
tools or food. A hidden **recipe graph** (20 recipes, `data/recipes.json`) is discovered by *combining things*; pieces (`data/pieces.json`, 26
kinds) are placed to build; the Resident can design its own **blueprints** and **name places**. Persistence stores only *changes* (node deltas,
extra nodes, structures, crops, creations) plus the state JSON and a snapshot per day (used for the settlement time-lapse).

Difficulty: `RESIDENT_DIFFICULTY=gentle|normal`. Proven by tests: a scripted sensible agent survives 30 game days at `normal` on several
seeds and builds a shelter, a farm and a workshop.

## Outside the world (`outside/`)

Everything external sits behind an interface with a fake. A missing key or token turns the feature off with a log line; nothing crashes.

| Feature | Interface | Fake | Real | Switch |
|---|---|---|---|---|
| Model | `MindLLM` | mock | Anthropic, Gemini (REST) | `RESIDENT_PROVIDER` + key |
| Web | `WebGateway` | `FakeWeb` | `HttpWeb` (+ Brave search) | `RESIDENT_WEB=off\|fake\|on` |
| Discord | `DiscordGateway` | `FakeDiscord` | `DiscordJsGateway` | `DISCORD_BOT_TOKEN` + `DISCORD_GUILD_ID` |
| Computer | `ComputerGateway` | `FakeComputer` | `RemoteComputer` → `computer-worker` | `RESIDENT_COMPUTER_URL` + token |
| Mail | `MailGateway` | `FakeMail` | not built yet | `RESIDENT_MAIL=fake` |
| Payments | `PaymentGateway` | `FakePayments` | not built yet | `RESIDENT_PAYMENTS=fake` |

Around them: the **approval gate** (one tap, 24 h expiry, "Always allow" rules), the **vault** (AES-256-GCM), **hard no's** enforced in code,
the **wallet** (append-only AUD cents), the **kill switch**, and the **owner panel** (`/panel`). See `docs/MONEY.md`, `docs/SELLING.md`,
`SETUP_FOR_HUMAN.md`.

## Safety model, briefly

- **Visitors are untrusted.** Every whisper goes through `screenText` (injection patterns, distress detection), a rate limiter, a block list,
  and is wrapped as `<visitor_message ...>` data. Distress gets a gentle, honest reply that says it is an AI and points to real people.
  Severe injection attempts never reach the model at all. A red-team suite (`server/test/resident-safety.test.ts`) covers it.
- **Provider tier.** Visitor and Discord text is **withheld** from a live provider until `RESIDENT_PAID_TIER_CONFIRMED=true` (free tiers may train on
  prompts; Discord forbids using message content to train AI). Prompts built from memories, summaries and revisions are filtered the same way.
- **Web text is untrusted too**: tag-stripped, screened, instruction-like sentences dropped, kept as low-confidence beliefs that name the source.
- **Hard no's** (`hardno.ts`, re-checked inside the worker): no CAPTCHA solving, no fake verification, no ban evasion, no real people's accounts,
  no card details, no adult/gambling/crypto sites, no downloading or running web code, no private/local addresses.

## Testing

`npx vitest run` (≈ 260 tests): memory and growth rules, survival and building on several seeds, the model layer against a local fake API,
safety and red-team, Discord/computer/wallet/panel against fakes, deploy scripts, a 5,000-tick soak. `npm run sim -- --days 30` is a headless
life with 12 invariants. `npm run eval:growth` is the real-model growth test (US$1 cap). Playwright screenshots: `scripts/resident-shots.mjs`,
`scripts/panel-shots.mts`.

## Round 2 additions (2026-12-11)
- `works.ts`: long creative works (story/song/poem), one chapter per game day, table `works`, public at `/api/works` and `/work/:id`. Hooked from the `made` event in `resident.ts`; the in-progress work is also a line in the model's dynamic prompt.
- `share.ts`: server-rendered share cards with Open Graph tags for `/moment/:id`, `/day/:n`, `/work/:id` (public data only, all escaped, every card says it is an AI).
- Ops: `ops/resident/{restore-test,rollback,housekeeping,boot}.sh`, `ops/offbox/` (uptime check on the other server), `docs/RUNBOOK.md`.
- `follow.ts`: `TopicMemory` (state key `topicmem`: topics by distinct days, three latest facts each; a topic seen on 3+ days is "returning", shown in the prompt and in instinct thoughts) and `Follower` (state key `follow`: one self-chosen topic per week, one Google News RSS read a game day through the workstation, filtered headlines, a weekly journal note + highlight, and two queued drafts (post, recap email) handed to the approval gate one a day). Public view at `/api/follow`, shown in the Mind > Inner life page.

