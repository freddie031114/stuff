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
- **Economy = a ledger, not a market sim** → every coin enters via `earn()` (wages, pension, prizes) or leaves via `spendCoins()` (rent 7/day, 40% of each sale to suppliers), and moves via `transfer()`; prices are a per-shop multiplier (0.8–1.45) nudged nightly by demand and by how badly the shopkeeper needs coins. Keeps money visible/explainable and bounded.
- **Fenn's scales**: when a sly shopkeeper rounds up, it is logged as a private `action` (not `economy`) so the Town Crier cannot report a cheat nobody knows about; only being *caught* creates an `economy` event, a gossip fact, a trust hit and a mood dip, and he lies low for 2 days.
- **Calendar is code, not LLM**: Fri open-mic (Cafe, forced open late), Sat market day (prices ×0.9), Sun festival (rotating highlight, prize coins) → villagers see "title (now on) @place" lines in their context; the mock moves toward and lingers at them.
- **Goals are rule-tracked**: profile goal strings are matched to rules (events like `ate`, `created`, `attendance`, `sold`…) with generic place-based effort for the rest; on achievement the goal is replaced by a new one from an LLM `goal` call (mock = per-character pool) and the profile's goal lists are kept in step so prompts/UI read current goals.
- **Creations are deterministic** (names from small generators, no LLM call) → persistent `WorldItem{kind:'creation'}` capped per maker (older ones go to an "attic" counter), placed on free tiles inside their location; keeps live cost at zero and the world tidy.
- **Newcomers**: at midnight, if below MAX_CHARACTERS and a spare house exists (2 are built), chance NEWCOMER_CHANCE_PER_DAY (min 3 days apart) of an LLM-generated stranger (`newcomer` kind, Zod-validated, text cleaned) arriving at the road edge; the client picks up unknown ids and adds the 3D character live.
- **Chronicle/goal/project RNG**: only the chronicle has its own RNG stream; everything else shares the sim's seeded stream so runs stay deterministic.
- **Static geometry is merged at build time into one vertex-coloured toon mesh per group** (client/src/world/merge.ts) → ~1850 → ~550 draw calls with identical look; materials that animate (windows, lamp bulbs, fading roofs) stay shared so they keep working; roofs/front walls stay a separate fade group per building.
- **Audio is synthesised with WebAudio (no asset files), muted by default** and only starts after a user gesture; ambience layers follow daylight/weather, so there is no licensing or bandwidth cost.
- **Accessibility**: feed announcements go through one aria-live region (only important events); keyboard pan/zoom on the canvas; e2e test is a plain Node/Playwright script (`scripts/e2e.mjs`) rather than a second test runner.
- **Admin page is a single static HTML string served at /admin** (token typed in the browser, data endpoints protected) → no client build coupling, works even if the 3D client is broken.
- **llm_calls table records real calls only**: mock calls are counted in memory, so the table (and DB growth) stays empty in the free default mode.
- **Docker image runs the server via tsx** (moved to server dependencies) instead of a separate compile step: one less build path to keep in sync, negligible runtime cost.
