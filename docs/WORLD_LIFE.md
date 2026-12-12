# Who lives in the world (creatures, neighbors, wonders, episodes, audience)

Added for INBOX messages 17 and 18. All of it is plain code on top of the world; none of it can reach the real world, secrets or the approval tiers.

## Creatures (`creatures.ts`, drawn by `client/src/resident/creatures3d.ts`)
- Not minds. No model calls, no language. Fourteen kinds, each a small state machine (wander, graze, flee, approach, follow, sleep, perch, forage) with a few traits (speed, fear, curiosity).
- Kinds: rabbit, deer, sparrow (flock, perch), fish (water only), frog, butterfly, firefly (summer/autumn nights), beetle, fox (shy, curious), turtle (very slow), owl and bat (night), plus two odd ones: the **lantern moth** (follows any lit fire or lamp, rare by day) and the **pale walker** (only appears in fog).
- Presence depends on season, hour, weather and terrain (`present()` is pure). Randomness comes from (world seed, tick, creature id), so the same world always plays the same way and a restart changes nothing.
- Budget: population cap 36 (`RESIDENT_CREATURE_CAP`), a step takes about 0.15 ms (`/api/creatures` shows `lastMs`), and a safety valve skips two ticks if a step ever exceeds 25 ms.
- They flee a walking Kami, come close to a still one (food helps), follow a friend (trust from the `tame` verb). Observation lines are in Kami's own words; sightings become thoughts and, for first meetings and odd ones, story moments (max 3 a day).
- Watchers can give a creature a name; the name lives on the page and the scene label only, never in a prompt (`nick`).

## Neighbors (`neighbors.ts`, `neighbors3d.ts`)
- Odo (mends things), Mira (nets, fish, gossip), Pim (counts stars). They arrive from elsewhere (walking in from the map edge), stay 5 to 7 days, leave and come back, from day 3 on. They sleep at camp, work, gather at the fire at midday and evening, and sometimes visit Kami.
- Feelings: friendship, rivalry, a crush (Mira on Odo), a debt (Pim owes Kami a lantern, returned after a few talks), a shared project (Odo and Pim's kite, flies after six talks), gossip. Odo and Mira start in a rivalry.
- Talk is scripted, or written by one small model call on the `routine` chain, inside a hard allowance (`RESIDENT_NEIGHBOR_CALLS`, default 24 a day), only when the provider is live and not resting. Replies with outside-world words are thrown away for the script. Conversations show as bubbles over their heads, in the story feed and on the Mind tab.
- They do not know what they are, like Kami.

## Wonders ladder (`ladder.ts`)
- 46 "first time" rungs (first fire, first friend, first boat, a trip to the edge, a mark that lasted a season, the lantern comes home...). Detected from state the world already keeps; old ones found on the first look are filed quietly with their real day, new ones get a moment and a sparkle burst. Shown as "Wonders N of 46" on the Wonders tab, with the next ones hinted, and offered to the mind as a goal.

## Daily episode (`episodes.ts`)
- When a game day ends: title, 3 to 5 beats from the day's real highlights, a funny line (running counts: rain against Kami, how often the fox watched it eat, arguments about the well), a cliffhanger from something still open, and a hook for tomorrow. Pure code. Used by the `/day/N` share page and the picture behind its link preview.

## Audience (`audience.ts`)
- Name a creature or a place (2 to 20 letters, screened, one per person every 3 hours, 24 a day, max 4 waiting); it decides after a few ticks; keepers are credited in the story ("took a name from Sam: Biscuit"). Vote on "What should I try next?" (options written by the server; a winning wonder goes first). Visitor words never reach a model prompt.

## Pruned in the same round (all reversible: git history, and the old links still work)
- Five slow "looking back" pages (life story, how it has changed, growth, day one and now, things it got wrong) are one "Looking back" page with folded parts. Empty sections on the Mind page no longer show "nothing yet" filler. The owner-only "wishes" line is off the public page (still on the panel). Kept: everything safety-related, the owner panel essentials, backups, ops scripts.

## Act two of the wonders ladder (`act2.ts`, message 23)
- Twelve more rungs, shown as "Wonders n of 58 · Act two, n of 12": its own light seen from the water (a `lookback` outing), a night at the beacon (`vigil`), the rope bridge crossed (`bridgewalk`), the kite flown with Odo or Pim, teaching a neighbor an invention (the neighbor says it back once in their talk), a lantern night with all three neighbors, a message in a bottle (written at the shore, answered two or more days later by a neighbor or a traveller), a map of its island (the `/map` page draws marks, shores, beacons and bridges), a creature named by the watchers, a night on another shore (`shorenight`), a third shore, and a storm night at home with the rain catcher full.
- The walking scenes are adventure kinds that are never picked at random: `Act2.launches()` starts one at the right moment (awake, well, idle, one a game day). Their tellings come from `tellings.ts` like any adventure.
- The lantern night: the three neighbors are never all here at once under their usual stay/away cycles, so when the ingredients exist (a returned lantern or a kept light) all three are invited for one day (`invite` in `neighbors.ts`).
- The hook line (`Ladder.next()`) prefers an act-two rung whose ingredients exist now.

## Senses for invented scripts (`sandbox.ts`, `inventions.ts`)
- `world.sense(name)` answers from a fixed list prepared by the host before the run: weather, season, daylength, moon (a 14-day cycle), timeofday, the latest followed headline (cut at a word, plain characters), how many regions and beacons it has, the nearest neighbor's name. Counted: at most 6 questions in one run, 12 per script a day, 40 a day in all. An unknown name throws and the script is stopped (a strike). The owner can still switch any script off; the worker is still killed on a wall clock.
- Three ideas use it: "tell me what the sky is doing", "what is the moon up to", "take stock of my world". Their output returns as a thought and as one story line a day.
- Trials: kept after three clean uses, or decided after seven days (kept if it worked at least once and never bit back, otherwise dropped with a reason). The Inventions list shows the verdict and the number of times it looked at the world.
