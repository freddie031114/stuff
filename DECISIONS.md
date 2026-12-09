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
- **Art direction ("golden-hour diorama")**: the town is a toy-like floating slab with soil sides, seen from ~45° above. Limited warm palette (cream, terracotta, sage, dusty teal water, plum shadows, butter-yellow accents), `MeshToonMaterial` with a 3-step ramp, soft PCF shadows, plum outlines (inverted hull) on characters, soft fog tinted by time of day, lit windows and lamp bulbs at night. Everything procedural from primitives; no external assets. All art decisions stay inside this look.
- **Walls**: buildings are walled with an open front half-wall (south) and a door gap; roofs fade out when anyone is inside so you can watch life indoors.
- **Characters walk 5 tiles/tick (Pip 7, Bea 3)** → ~0.5 tiles/s at the default 10 s tick; the client walks them continuously along the tiles the server reports, so motion is smooth regardless of tick length.
- **Client time is interpolated between ticks** (game minute at tick + fraction × minutesPerTick) → smooth sun/lighting even at 10 s ticks.
- **Sky gradient is mostly screen-space** (blended with view direction) → the camera looks steeply down, so a pure direction gradient would be a flat colour.
- **Name tags/bubbles are canvas sprites with `toneMapped:false, fog:false`** → stay crisp and white regardless of lighting.
- **Buildings fade roof+front wall when anyone is inside** → life indoors (beds, Zzz) is visible without a separate interior view.
- **Visitor text is sanitised at the door, then quoted + labelled UNTRUSTED in prompts** → layers: control/markup/URL stripping, hard length limits, whole-sentence removal of instruction-like text, profanity filter (whole-word, leetspeak-aware, no Scunthorpe), per-IP + global rate limits; the system prompt never contains visitor text; LLM output is Zod-validated so even a jailbroken model can't emit an out-of-schema action.
- **Offerings are an enum (flower/book/cake/key) + optional short note** → no free text needed for gifts; max 6 unclaimed at once; houses are off-limits.
- **Visitor votes need min(3, visitors) distinct IPs + cooldowns (3 min global, 15 min per event)** → small world events can't be spammed. `TRUST_PROXY=1` must be set behind a reverse proxy, otherwise per-IP limits use the socket address.
- **Only one branch exists on the remote (the dev branch is also the default)** → no PR can be opened from it to itself; work is pushed to `claude/new-session-gpxl57`.
- **Chronicle (diaries/paper) uses its own seeded RNG stream per day** → writing the paper never perturbs the simulation's randomness, so sims stay comparable whether or not the chronicle runs.
- **Paper/diary text in mock mode is built from a structured DayDigest (never prompt text); visitor quotes are replaced by “…”** → no visitor text can leak into the printed paper.
