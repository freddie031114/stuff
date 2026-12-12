# Backlog

Standing work order status (see AUTOPILOT_LOG.md for history). Tick = done and live.

- [x] 1 Notifications (ntfy + Web Push)
- [x] 2 Model router with free-tier rotation
- [x] 3 Inner life (goals, moods, reflection, relationships, curiosity/boredom)
- [x] 4 Watching experience (bubble, story feed, recap, camera, highlights, sound)
- [x] 5 World (seasons, weather, wonders, mysteries)
- [x] 6 Approval inbox + tools tiers
- [x] 6b Workstation (reader + real Chromium under Landlock)
- [x] 7 PWA + Web Push
- [x] 8 Migration to OVH box (done rootless by the overseer at 18:08 UTC 2026-12-10; vpn2 copy stopped and disabled, not deleted)

## Ideas
- [x] Learner: when the model is congested, do not journal raw page text as "notes"; retry the question later (2026-12-10).
- [x] Instinct thoughts: more varied, place/weather/season aware; larger pool of naive questions.
- [x] "What it learned" digest line in the daily story feed (junk page text filtered; 2026-12-10).
- [x] Downloads polish (see Round 2 line).
- [x] Measure computer use: 42 actions on its first day on this box, no prompt change needed (2026-12-10).
- [x] Question quality (curious trips now skip abstract words and ask about a concrete thing it holds): vague questions ("what is interesting about discovery") give dictionary pages; have the instinct engine prefer concrete questions (things it has touched or seen).
- [ ] Deploy flow changed: use `npm run bundle` then `ops/resident/deploy.sh` (local). `deploy/ops-deploy.sh` targets vpn2 and would restart the OLD copy; do not use it now.
- [x] Repetition: instinct thoughts that repeat a recent one get a fresh observation in front (musings.ts); mock dreams use six shapes and never the same wording two nights running (2026-12-10 run 20:05).
- [x] (86 entries now; one reflection and one dream per night, so left as is) Journal is thin: consider a short daily 'small thing I noticed' entry from the best episode even when the model is congested.
- [x] Instinct replies to visitors now follow plain intent (how are you / who are you / thanks / question), vary, and always say it is an AI (musings.ts `visitorReply`, 2026-12-10 21:00).
- [x] One unanswered question is no longer announced over and over: per-question lookup cooldown (~70 min); two works never share a title ("Autumn Fog II").
- [x] Lookups open reference pages (Wikipedia, .edu/.gov, BBC etc.) and never shops, maps, video or social pages (`pickHit` in outside/learn.ts; 2026-12-10 22:05). Saw it open a retailer's product page and windy.com before.
- [x] "A afternoon" grammar and "never in snow winter afternoon" wording fixed; hunger/cold thoughts now vary.
- [x] When its questions run out it invents a naive concrete one about what it holds, the weather or the season (`inventQuestion` in musings.ts, no model turn; 2026-12-11).
- [x] Foggy-model retries reuse the page already opened (45 min cache in Learner; 2026-12-11).
- [x] Full hands loop ("My hands are full; I will eat/rest" repeated while needing branches): it now stores surplus in the chest (`stashCandidate` in policy.ts); "5 more branch" now "branches" (2026-12-10 23:10).
- [x] Instinct fetches food, fire wood and needed items back out of the chest (`fetchCandidate` in policy.ts; 2026-12-11).
- [x] Daily read rotated: story feed showed 'read about News: science and environment' eight days running; now science news, ISS, space news, tech/health/world news, weather in a far-off town (`dailyRead`).
- [x] Story line 'Kami a moment.' fixed (gather moments are 'a good haul'; generic titles become sentences).
- [x] Root cause of the starved leisure was a permanent 10-branch fire chore after day 17; now winter 10 / autumn 7 / else 5. Added 'story' as a make option ('tell the fire a story' in winter) (2026-12-11 01:10).
- [x] `freshen` skips the observation when the base thought is urgent (hungry, cold, thirst, tired, full hands) (2026-12-11).
- [x] Season-start lines in the story feed (`seasonOpener` in story.ts; 2026-12-11 02:10).
- [x] Calling out for company ('Is anyone there?') was 3 of 12 thoughts; now at most once per 40 ticks, five varied lines, always says it is an AI (`callOut` in policy.ts).
- [x] 'story' creations show in the gallery, and stories/songs/poems now grow over several days as long works (works.ts, 'Long works' in the Gallery tab; 2026-12-11).

## Round 2 (set 2026-12-11)
- [x] R3 reliability: restore test (`ops/resident/restore-test.sh`), off-box uptime check on vpn2 (`ops/offbox/`), reboot survival (`resident-boot.service`, linger on), housekeeping + backup retention fix, `rollback.sh`, `docs/RUNBOOK.md` (2026-12-11).
- [x] R2 phone first impression: "right now" strip under the header, 3-step quick tour, header overlap fixed, hashed assets cached for a year (2026-12-11). Checked at 360 and 412 px with the workstation's Chromium: no horizontal scroll, no console errors.
- [x] R1 shareable cards: `/moment/:id`, `/day/:n`, `/work/:id` with link previews, Share buttons; long works (story/song/poem over days) with a recurring character.
- [x] R1: home garden flowers that spread with the days and change colour with the season (snow mounds in winter), and a recurring wren (fox at dusk in winter) (client scene.ts, visual only; 2026-12-11).
- [ ] R1 still open: a daily timelapse; a real PNG preview image per card (needs an image library; today the card uses the house icon); (done: the wren/fox is named by year and mentioned about one day in three in the story feed, `critterLine`).
- [ ] The weekly follow habit uses Google News RSS search; if that feed is ever blocked or noisy, fall back to BBC topic feeds. Check `/api/follow` for items after a few days.
- [ ] R2 still open: smoother camera on phones (measure), light theme (the UI is dark by design).
- [x] R4 real-world capability: topic memory (`TopicMemory`), a weekly follow-a-topic habit that reads news on its computer and writes a weekly note, and two drafts a week for the owner (a post and a week-recap email) through the Outbox (`follow.ts`; 2026-12-11).
- [x] Downloads polish: the panel Computer tab lists its files with size and time (committed 2026-12-11, goes live with the next deploy).
- [x] Instinct thoughts name the nearest remembered object, place or piece within 8 tiles (`nearestRemembered`, musings.ts; 2026-12-11). Person still open.
- [ ] Off-box check could also confirm a recent backup exists on vpn2 (the first night's offsite copy arrives at 04:17 UTC 2026-12-11).
- [x] Message 5/6 round: visitor chat via model, AI-disclaimer cleanup, sign-up proposal flow, persistent profile, vault bridge, filmstrip script (2026-12-11).
- [ ] proot fake-root: waiting for the owner to run `ops/workstation/install-proot.sh`, then wire `proot -0` into the machine shell and test isolation.

## Message 9 (set 2026-12-11)
- [x] 1 fake root, 2 workshop, 3 share PNGs + off-box check + restore test (done in earlier runs).
- [x] 4 Watch quality pass at 390 px (`scripts/watch-audit.mjs`; before/after in docs/screenshots/watch-before-* and watch-after-*): text under 12 px and controls under 44 px fixed; the strip says "About to ..." instead of "Idle"; coordinates never shown as a sentence; the look-it-up line has ten shapes (not live until the next deploy).
- [x] 5 Chat quality: answers from real goal/workshop/long work/topic, ask chips on Talk, varied instinct replies (`chatmind.ts`).
- [x] 6 Owner Health view on the panel (`health.ts`, `ops/resident/health-snapshot.sh`, timer `resident-health.timer`).
- [ ] Winter loop: cold -> shelter -> branches -> cold fills most thoughts; give it cosy indoor things to do when warmth is fine (watch with `scripts/watch-audit.mjs`).
- [x] Health view shows the age of the copy on the other server (`backup.sh` touches `data/offsite-ok` after a successful push; 2026-12-11 run 3).
- [ ] A daily timelapse clip is still open (the /day card with a PNG exists).

## Round 14 (2026-12-11)
- [x] Sandbox hard guarantee: scripts run in a worker thread killed by a watchdog (`sandbox-worker.ts`, bundled as `release/sandbox-worker.mjs`).
- [x] Follow habit no longer picks its own everyday words as a news topic (`isFollowable`).
- [x] (fixed 12 UTC: a vague pick is dropped and re-picked) Follow: the current week still says "workshop" (picked before the fix); next week's pick should be a wonder. Check `/api/follow`.

## Round 15 (2026-12-11, 12 UTC)
- [x] Urges (`urges.ts`): ventures and inventions happen without a model turn (3 urges and 1 invention a day max).
- [ ] Watch `/api/wider` and `/api/inventions` fill up; if the scripts feel samey, add more templates or let flash-lite write them in the nightly reflection.
- [x] Marks, beacons and machines are drawn in the 3D scene (`setExtras` in scene.ts; verified present 2026-12-12).
- [ ] Follow topic "drizzle" is weather-ish; consider adding more weather words to OWN_LIFE if headlines are only local forecasts.

## Round 18 (messages 17 and 18)
- [x] Simple creatures (14 kinds, code-only, 3D, story lines, tame hook) and neighbors (Odo, Mira, Pim), wonders ladder (46 rungs), daily episode, audience naming and try-next vote, prune (see docs/WORLD_LIFE.md).
- [ ] Neighbors: let a neighbor remember what Kami said (needs a safe summary); a fourth neighbor who only visits in winter; a neighbor's home drawn at camp in 3D (tent, smoke).
- [ ] Creatures: tracks in snow and mud; a creature-spotting wonders rung (every kind met); sound for owl and frogs.
- [ ] Episode: optional once-a-day model polish of the title and joke on the `reflect` chain; weekly recap episode.
- [ ] Audience: show a creature's watcher-given name as a floating label; name suggestions for neighbors' camps.
- [ ] Look at the filmstrip of the new 3D layers on a real phone (the box has no GPU: frame cost is only estimated).
- [x] Make a failing mock/instinct action non-fatal: the turn has a `safe` fallback (wander), counted in `stats.badMocks` (2026-12-12).
- [ ] Teach the instinct engine more recipes by curiosity (only tools and now foods are tried; clay pot, dried fruit, nets are still left to the model).

## Message 20 (2026-12-12)
- [x] Wider internet (places.ts), postcards, daily catch-up trip, meta pages, headline filter; raft project and island (voyage.ts); urge reasons in /api/wider; goals need evidence; episode titles; composed neighbor/Talk replies and notes; chore rationing; Today strip wrap.
- [x] The raft is drawn at the water's edge nearest home (committed 2026-12-12, live at the next deploy). [ ] The island itself is still only a region in the data.
- [ ] More wishes as projects (digging stick is covered by the tool chain; rope, paint, a lantern for Pim could follow the raft pattern in voyage.ts).
- [ ] A small model call for the postcard (cheap routine chain) when quota allows; today it is composed from templates and one noun.
- [ ] Open-Meteo geocoding failed once from the test sandbox; check the live `farsky` window in `/api/sites` and `/api/outing`.

## Round 16 (2026-12-12)
- [x] Message 21 verified live (14 hosts, inventions steady, raft done day 89, island Kettle Isle); small fixes (goal step wording, lowercase i, duplicate region names/features).
- [x] Postcard templates rotate (committed; live at next deploy).
- [ ] Postcards read a little samey ("I read about X and now my pond..."): consider one cheap model call per postcard on the routine chain when quota allows.
- [ ] Inventions made before day 88 have no "invented because" reason (shown as None); backfill a plain reason.

## Round 17 (message 22, 2026-12-12)
- [x] Text-quality sweep with a corpus test (goal lines, postcard nouns, episode beats, website joke, invention reasons).
- [x] Follow topic from interests; entertainment/fraud/health/sport/politics headlines dropped; science-feed fallback; "Latest on ..." card.
- [x] Invention effects (bowl, lamp night sight and home glow, chime glances, creature scenes), five lines each; kite project drawn in the sky.
- [x] Bolder adventures (expedition, tracks, trade, second crossing, fear), fresh places, endings never repeat within ten.
- [x] Shore beacon project and rope bridge project (drawn in 3D); far bank region.
- [ ] Committed, not live: Today goal line shortened, film pages skipped, support/account hosts are meta, old invention reasons backfilled. Deploy next run.
- [ ] The quick-tour card on first visit still covers much of the first screen at 390 px (Skip/Next are reachable, but it is large).
- [ ] The kite should also be flown by Odo and Pim in the 3D scene (today only drawn); a second project after the bridge (a lantern for Pim is already done in the story).
- [ ] Verify live after a few game days: a lamp glow at night, a bowl level, a kite flight, the beacon, the bridge, a new-shape adventure; add the real examples to OUTBOX.


## Message 23 (2026-12-12)
- [x] Tellings fit title, shape, place; computer reader skips banners and sign-up walls; headline cuts at word boundary; `sense()` for invented scripts; trials decided at 3 clean uses or 7 days; act two of the ladder (12 rungs) with a `/map` page; one-row tour and camera framing (deploy a2d0f1a).
- [ ] Committed after that deploy, not live yet (also: the garden quip is limited to once a game day): place in the adventure log agrees with the shape, "The a sparrow" fixed, mid-word title repair for old items ("Ossie’ back i"), feed excerpt without "[10]" and GMT dates, stock-taking verb handles zero places.
- [ ] Watch live over the next game days: a sense verb invented and used (thought + story line), the first act-two rung (bottle, bridge, look-back), a lantern night (invites all three), the verdicts on "mark it on my map" and "join two things".
- [ ] Act two has no model polish yet (bottle replies and the lantern night are templates); a model line for the bottle reply when quota allows.
- [ ] The kite flies with Odo or Pim in the 3D scene (still only drawn), and the lantern night is not drawn as four lights in 3D.
