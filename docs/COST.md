# What the Resident costs to run

**On the mock mind: nothing.** No network, no key, no money. That is the default.

With a real model the cost is bounded by design:

1. `RESIDENT_DAILY_BUDGET_USD` (default **1.50**) is a hard daily cap. When the day's spend reaches it, the Resident goes **resting**: the
   body keeps living on the safe scripted policy (it eats, sleeps and stays warm) but the model is not called until the next day. A journal note says so.
2. Errors back off (30 s, 1 min, 2 min … up to 15 min) instead of retrying in a loop, and fall back to the mock mind in the meantime.
3. Prompts are size-capped (`RESIDENT_MAX_PROMPT_CHARS`, default 60,000) so they never reach a long-prompt price tier.

## Expected spend

The Resident makes roughly **300–400 model calls per real day** at the defaults (`RESIDENT_HEARTBEAT_SECONDS=180`, `RESIDENT_LIFE_SPEED=4`),
plus one reflection a night, one synthesis a week and one revision a month. About 90 % of every turn's input is the stable prefix, which providers
read from cache at roughly a tenth of the price.

Prices live in `server/src/resident/config.ts` (`DEFAULT_PRICES`, USD per million tokens) and **you can override them without touching code**:

```
RESIDENT_PRICES_JSON={"claude-haiku-5-5":{"in":0.1,"out":0.5,"cached":0.01}}
```

| Model | in | out | cached in |
|---|---|---|---|
| claude-haiku-5-5 (routine, reflect) | 0.10 | 0.50 | 0.01 |
| claude-sonnet-5-5 (revision) | 2.00 | 10.00 | 0.10 |
| gemini-3.1-flash-lite | 0.25 | 1.50 | 0.025 |

Prices change; check your provider's page and update the table. Rough arithmetic with the first two rows: 350 turns × 3,500 input tokens
(of which 3,000 cached) + 150 output tokens ≈ **US$0.05–0.15 a day** for routine turns, plus a few cents for reflections. The US$1.50 default cap is
a ceiling, not an estimate. The real figure is shown live in the owner panel (Costs tab) and by `GET /api/stats`.

## Per-role models and effort

```
RESIDENT_MODEL_ROUTINE=claude-haiku-5-5     # most turns
RESIDENT_MODEL_REFLECT=claude-haiku-5-5     # night reflection, weekly synthesis
RESIDENT_MODEL_REVISION=claude-sonnet-5-5   # identity revision: rare, so the smarter model is affordable
RESIDENT_THINKING=true                      # extended reasoning on reflect/revision only; routine turns use none
```

## Prompt caching

The prompt is `stable prefix + dynamic part`. The prefix (rules, action help, the current self-model, the last three weekly summaries)
changes only when the self-model or a summary changes, so it is byte-identical turn to turn (`server/test/resident-life.test.ts` pins this).
Anthropic requests mark the prefix with `cache_control`; Gemini relies on implicit prefix caching. The cached share of input tokens is
reported in `npm run eval:growth`.

## Using free keys? Don't.

- **Gemini free tier:** Google may use prompts to improve its products (train). The Resident's memories, journal and visitors' words are in
  those prompts.
- **Discord:** the Developer Policy forbids using message content to train AI.

So: **paid API keys only.** The server prints a banner when a live key is in use, and **withholds all visitor and Discord text** from a live provider until you set
`RESIDENT_PAID_TIER_CONFIRMED=true` to confirm the key is on a paid tier. (Mock mode never sends anything anywhere.)

## Trying a real model safely

```
ANTHROPIC_API_KEY=sk-ant-...  RESIDENT_PROVIDER=anthropic  npm run eval:growth -- --days 3 --cap 1.00
```

It stops at the cap and writes a plain-language report. See `docs/GROWTH_GUIDE.md`.


## Visitor chat on the free tier (owner decision, 2026-12-11)
The owner accepted that Google may process visitor **chat** messages on the free tier. `RESIDENT_VISITOR_CHAT_LLM=true` (a systemd drop-in on the ops box, `resident-app.service.d/visitor-chat.conf`) lets the Talk tab use the model; the Talk tab says so in one line. Discord text and every other visitor channel still stay withheld until `RESIDENT_PAID_TIER_CONFIRMED=true`.
