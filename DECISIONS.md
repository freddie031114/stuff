# Decisions

One line each: decision, why.

- **No Python prototype existed** → wrote Mira, Odd, Juniper, Fenn plus two new characters (Pip, Bea) from scratch.
- **Mock-first LLM interface carries a structured `context`** alongside prompts → the mock stays simple and doesn't parse prompt text.
- **One LLM call per conversation** (returns the whole 2-3 person script, played out one line per tick) → cheaper and more coherent than per-line calls; lines are still written in each speaker's voice.
- **Memory held in RAM, persisted write-behind to SQLite** → retrieval over a few thousand rows is fast, restarts reload exactly.
- **Directional relationships** (A's view of B ≠ B's view of A) → richer story material, matches "what I think of them" note.
- **Default tick = 10 s real = 5 game minutes** as specified; `TICK_MS`/admin speed override for demos.
- **Characters move 3 tiles per tick**; server sends the tiles walked each tick and the client animates along them → smooth motion with slow ticks.
- **Preact** for UI panels (light, JSX), plain three.js for the scene.
- **Facts (gossip) are versioned**: each retelling may create a mutated child fact with `parent_id` → gossip can be traced through the town.
- **Seeded PRNG everywhere** → reproducible mock sims, stable tests.
