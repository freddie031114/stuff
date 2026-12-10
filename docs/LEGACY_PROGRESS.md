# Progress

**Current stage:** 14 done → backlog (keep improving)

## Done
- Stage 0: monorepo, tooling, docs.
- Stage 1: 40×40 map, A*, clock, SQLite persistence (restart resumes identically; tested).
- Stage 2: six characters, agent loop, Zod-validated LLM layer, MockLLM, conversations.
- Stage 3: memory stream + TF-IDF retrieval (unit tested), reflections, daily plans/re-plans, weekly compression.
- Stage 4: needs, mood, directional relationships, emergent place/object/topic preferences (temperament-driven).
- Stage 5: multi-turn conversations (2–3 people), gossip with mutation + tracing, secrets, confessions, discovery, leak consequences.
- Stage 6: Fastify REST + WebSocket, SimRuntime (pause/speed/idle slowdown), admin endpoints, API tests.
- Stage 7: 3D world — procedural low-poly diorama town (toon shading, soft shadows, fog), chibi characters with
  hair/accessory variety, name tags, speech/thought bubbles, walk/idle/talk/work/eat/sleep(Zzz) animation along the
  server-reported route, day/night cycle with lit windows + lamps + fireflies, weather (rain, fog, storm lightning),
  orbit/pan/zoom, click-to-follow, double-click to release, cut-away interiors, chimney smoke, birds, leaves.

- Stage 8: Preact UI — live feed (colour-coded, filter by character/place/kind, click to jump camera), character panel
  (portrait, mood, needs, plan, goals, bonds with affinity bars, memories/reflections/gossip, diary), force-directed
  relationship graph, clock/weather/visitor HUD, villager roster, responsive layout with bottom sheets on phones.

- Stage 9: visitor whispers (voice in the wind), offerings (flower/book/cake/key dropped at a place, claimed by villagers),
  rate-limited event votes; sanitiser + injection/profanity/rate-limit tests (server/test/visitor.test.ts).

- Stage 10: Town Crier newspaper + per-character nightly diaries written at game-midnight (mock + LLM paths, stored in SQLite), Paper and Timeline panels (server/test/chronicle.test.ts).

- Stage 11: economy ledger + dynamic prices + Fenn's scales, weekly calendar (open-mic, market day, festival with prizes), rule-tracked evolving goals, persistent creations in 3D (inventions, books, pumpkins, recipe cards, signs, murals…), joint projects, newcomers (LLM/mock generated, live-added 3D), Town panel (server/test/emergent.test.ts).

- Stage 12: WebAudio ambience (muted by default; wind/rain/crickets/birds/thunder/chimes), ambient life (pond ripples, ducks, butterflies, lanterns at festivals), draw-call merge, accessibility pass (aria-live feed announcements, keyboard pan/zoom, skip link, focus rings), Playwright e2e (`npm run test:e2e`).

- Stage 13: Dockerfile + compose + systemd unit + Caddyfile (`deploy/`), DEPLOY.md (VPS/RPi, cost controls), `/admin` page + `/api/admin/health`, llm_calls audit table for real calls, LLMService safety-net tests (back-off, cap, repair, fallback). Docker daemon isn't available in the build sandbox: the image steps (npm ci, build, prune --omit=dev, start) were replayed by hand and the server serves the client from a pruned install.

- Stage 14: `npm run soak -- --ticks 10000` (no tick errors, heap +6 MB over 9000 ticks, DB plateaus ~6 MB after pruning), mock dialogue variety test, determinism/restart/self-healing tests, relationship + wealth long-run balance fixes, conversation deadlock fix, final gallery (`node scripts/gallery.mjs`, docs/screenshots/stage-14-*.png).

- Backlog done so far: mock chat gossips about town news; moods calibrated; seasons (28-day year: blossom, summer green, autumn leaves, snow on trees/roofs + frozen pond; seasonal weather and chatter); birthdays (stable per villager, announced, friends chip in a present, wished in chat, age +1 yearly); villagers pop up umbrellas in rain/snow when caught outside; one festival per season (Blossom picnic, Midsummer pond party, Apple Day, Midwinter lantern night); time-lapse Replay of the last ~day (`/api/replay` ring buffer of 300 ticks; client folds 3 ticks per step); Tour mode (auto-director camera with captions); new Orchard location (apple trees, seasonal chatter); weather now flips rain↔snow at a season boundary; optional RSS headlines (`RSS_URL`, sanitised hearsay); visitor notice board (pin notes; villagers walk over and read them; expire after 3 days); stacked speech bubbles; real Anthropic provider code tested against a fake local API.

## Next (backlog)
- Villager animation polish, more locations (orchard added; more to come), hourly/ambient sound design, richer newcomers.

## Known bugs / debt
- Mood: needs now hover 60–80 (was ~90 saturated), so moods vary (happy 38 / content 26 / elated 10 / bored 10 / calm 8 / lonely 6 %).
- Draw calls ~550 (was ~1850). Characters are now the main cost (~40 meshes each incl. outline hulls).
- Dev hooks: `window.__town` exposes the scene (`hourOverride`, `weatherOverride`) for screenshots.

## Blocked
_none_
