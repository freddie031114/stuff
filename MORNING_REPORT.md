# Tiny Town: morning report

_Updated at every commit. Currently: **Stage 9 complete** (visitor interaction); Stage 10 (newspaper, diaries, timeline) in progress._

## (a) What the town can do now
- Six AI villagers (Mira, Odd, Juniper, Fenn, Pip, Bea) live on a simulated clock (5 game minutes per tick) with needs, moods,
  memories, reflections, daily plans, relationships, gossip and secrets. Fully deterministic in mock mode, persisted in SQLite.
- Fastify REST + WebSocket API streams every tick.
- A 3D toon-shaded diorama town renders live in the browser: characters walk along real paths, talk (bubbles), work, eat, sleep
  in their houses; sun/moon, lit windows, lamps, fireflies, rain/fog/storm.

## (b) Run it
```
npm install
npm run dev                 # server :8787 + client http://localhost:5173
npm run sim -- --ticks 500 --fast   # headless simulation summary
npm test
# live Claude (optional): LLM_PROVIDER=anthropic ANTHROPIC_API_KEY=... npm run dev   (see .env.example)
```

## (c) Screenshots
![noon](docs/screenshots/stage-7-noon.png)
![dusk](docs/screenshots/stage-7-dusk.png)
![night](docs/screenshots/stage-7-night.png)
![faces](docs/screenshots/stage-7-faces.png)
![desktop UI](docs/screenshots/stage-8-char.png)
![graph](docs/screenshots/stage-8-graph.png)
<img src="docs/screenshots/stage-8-mobile-char.png" width="260">

![gift](docs/screenshots/stage-9-gift.png)

Visitors can whisper to a villager ("voice in the wind"), leave gifts at a place, and vote for small events; all input is filtered and rate limited (see DECISIONS.md).

## (d) Known issues / next steps
- Stage 8+ (panels, visitors, newspaper, economy, atmosphere audio, ops, hardening) still to come.
- Draw-call count is high; will be merged in the performance pass.

## (e) Notable decisions
See DECISIONS.md.
