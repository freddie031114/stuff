# Progress

**Current stage:** 8 done → Stage 9 (visitor interaction) next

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

## Next
- Stage 9: visitor interaction (whisper, offerings, votes) + safety tests.

## Known bugs / debt
- ~1600 draw calls (buildings built from many small meshes) → merge static geometry in the Stage 12 perf pass.
- Dev hooks: `window.__town` exposes the scene (`hourOverride`, `weatherOverride`) for screenshots.

## Blocked
_none_
