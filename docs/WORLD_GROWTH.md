# How the Resident's world grows (messages 10 to 13)

**Interests** (`interests.ts`): it finds, deepens, drops and revives interests from what it sees and does. Two strong ones can collide into a project. The day's intention comes from the strongest interest, not from needs. Shown on the watch page under "What it is into right now".

**Boldness and adventures** (`adventures.ts`): a trait that moves with outcomes. Outings (edge of the map, storm, night, dig, climb, dares) end in a short telling in its journal. Always recoverable (health never below 25). Visitors can send a dare (`POST /api/dare`, 3 an hour per visitor, 40 a day); it is data, it may refuse.

**Wider world** (`worldverbs.ts`): one cheap action `venture` with a verb: explore (new regions beyond the edge, visitors from elsewhere), dig, fish, boat (needs a raft), carve/paint (persistent marks), tame (per-creature trust), beacon, trap, specimen cabinet, shrine, climb, machine (windmill, water wheel, music box, kite), name, capsule. Daily cap 12. State in `flags.verbs`, public view `/api/wider`. **Not done yet:** drawing marks, beacons and machines as 3D objects in the scene (they show in the story feed and the watch page only).

**Inventions** (`inventions.ts`, `sandbox.ts`):
1. Data: item, creature, machine, recipe with validated properties (warmth, light, food, sound, sturdy 0-5). Trying one reveals what it really does.
2. Verbs: a script of at most 2000 characters run in QuickJS (WebAssembly). It has no files, network, process, modules or clock. Limits: 50 ms, 2 MB, 256 KB stack, 12 requests per run. The script can only *ask* (say, give an allowed item, nudge a feeling, note); the host validates and caps every request. Flow: proposed, dry run, trial (3 careful runs), kept; two failures switch it off. 20 script runs a day. A source screen refuses names of built-ins that do heavy work in native code (array fill, repeat, concat and so on), because the CPU deadline cannot interrupt those.
3. Owner controls (panel, Inventions tab): switch any invention off, roll the list back one step (6 snapshots), review wishes (seen, done, declined).
4. Public gallery on the watch page (Inner tab), API `/api/inventions`.

**Known limits:** the bridge from its computer to its world (message 13, layer 3) is not built. The sandbox runs in the server process, not a separate one: a hard wall-clock kill would need a worker thread. The source screen is the stand-in; the engine itself still has no way out.
