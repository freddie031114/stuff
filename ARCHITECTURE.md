# Tiny Town: Architecture

A small 3D town where AI characters live 24/7. The server owns the simulation; the client is a
read-mostly 3D viewer that also lets visitors whisper, leave offerings and vote on events.

```
shared/   TypeScript types + protocol shared by server and client
server/   Fastify + WebSocket + SQLite + simulation + LLM layer
client/   Vite + three.js + Preact panels
```

## Data flow (one tick)

```
 clock.advance ─► world events (weather, calendar, midnight/morning hooks)
      │
      ▼
 needs decay + mood ─► PERCEIVE (who/what is near, events, whispers, offerings)
      │                      │ writes observation memories
      ▼                      ▼
 busy? ──yes──► continue current action (walk step / conversation line / sleep / work)
   │ no
   ▼
 RETRIEVE (recency + importance + TF-IDF relevance) ─► DECIDE (LLM → Zod JSON, heuristic fallback)
   │
   ▼
 ACT (executors mutate world: path, speech, items, coins, conversations)
   │
   ▼
 post-tick: reflection check · gossip transfer · relationship updates · preferences · persist
   │
   ▼
 BROADCAST over WebSocket (positions, routes, speech, actions, events, clock, weather)
```

Only idle characters call the LLM. Walking/sleeping/working/talking characters are "busy", which is
where most of the cost saving comes from (the LLM-call rate is tracked per tick in `/api/stats`).

## Server modules (`server/src`)

| Module | Responsibility |
| --- | --- |
| `config.ts` | env parsing and defaults |
| `world/map.ts` | 40×40 grid, locations, objects, opening hours, walkability |
| `world/pathfinding.ts` | A* on the grid |
| `world/clock.ts` | tick ↔ game time (day, weekday, hour), daylight |
| `world/calendar.ts` | recurring events (market day, open-mic, festival) |
| `world/weather.ts` | weather state machine + visitor-triggered events |
| `llm/provider.ts` | `LLMProvider` interface, budget/cost tracking, retry/back-off, fallback |
| `llm/mock/*` | `MockLLM`: template pools + context-reactive generators (default) |
| `llm/anthropic.ts` | `AnthropicLLM` using `@anthropic-ai/sdk` |
| `llm/schemas.ts` | Zod schema for every LLM output |
| `agent/prompts.ts` | builds system/user prompts (visitor text always wrapped as quoted data) |
| `agent/memory.ts` | memory stream store, importance heuristics |
| `agent/retrieval.ts` | recency × importance × relevance scorer (TF-IDF) |
| `agent/reflection.ts` | reflection trigger + insights |
| `agent/planning.ts` | daily plans, re-planning |
| `agent/needs.ts` / `mood.ts` | needs decay, mood derivation |
| `agent/relationships.ts` / `preferences.ts` | directional relationships, emergent likes |
| `agent/decision.ts` | context assembly, LLM decision, heuristic fallback |
| `agent/actions.ts` | action executors |
| `agent/conversation.ts` | multi-turn conversations, summaries |
| `agent/gossip.ts` | facts, who-knows-what, mutation, secrets |
| `sim/economy.ts` | coins, wages, shop prices, cheating |
| `sim/engine.ts` | the tick loop |
| `sim/state.ts` | serialisable world state |
| `sim/stories.ts` | diaries, newspaper, timeline |
| `sim/visitors.ts` | whisper/offering/vote handling and sanitising |
| `db/db.ts` | SQLite schema and persistence |
| `api/*` | REST, WebSocket, admin, static hosting of the built client |
| `cli/sim.ts` | headless simulation (`npm run sim -- --ticks 500 --fast`) |

## Determinism and persistence

* All randomness flows through a seeded PRNG (`mulberry32`) whose state is persisted, so a headless
  mock simulation with the same seed is reproducible.
* Authoritative state is held in memory as a single JSON-serialisable `WorldState`. It is written to
  SQLite (`state` table) at the end of each tick inside one transaction together with the append-only
  rows (memories, events, diaries, newspapers, timeline). Restart = load `state` + memories.
* In fast/headless mode the state blob is written every N ticks and on exit.

## Database schema (SQLite)

```
meta(key PK, value)                      -- schema version, seed
state(key PK, json, tick)                -- 'world' → WorldState blob
memories(id PK, char_id, tick, type, text, importance, people JSON, place, sources JSON, archived)
events(id PK, tick, day, kind, actor, target, place, text, importance, data JSON)
facts(id PK, parent_id, kind, subject, text, origin, tick, truth)       -- gossip/secrets
knowledge(char_id, fact_id, learned_tick, from_char, text, PRIMARY KEY(char_id, fact_id))
diaries(char_id, day, text, PRIMARY KEY(char_id, day))
newspapers(day PK, headline, json)
timeline(id PK, tick, day, kind, title, text, data JSON)
llm_calls(id PK, tick, kind, model, tokens_in, tokens_out, ms, ok, mocked)
```

## LLM layer

Every call is a typed `LLMRequest { kind, system, prompt, context, schema, smart }`.
`MockLLM` reads the structured `context` (never parses prompts); `AnthropicLLM` sends `system` +
`prompt` and asks for JSON. Output is Zod-validated; one retry, then a deterministic heuristic
fallback so a bad response never stalls the town. A daily call cap and token/cost tracking sit in a
wrapper (`BudgetedLLM`), which falls back to the mock when the cap is reached or the API errors.

## Client

`client/src/world/*` builds the procedural scene; `client/src/net/*` handles REST/WS and
interpolation; `client/src/ui/*` are Preact panels (feed, character, graph, newspaper, admin…).
