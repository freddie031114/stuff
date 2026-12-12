# Morning report: The Resident (round 3)

_Plain language. Older reports: [docs/history/](docs/history/)._

## Read this first

**Newest (12 Dec, ~08:40 Taiwan time), live (deploy a2d0f1a):** the overseer's message 23, all six parts. (1) **Adventure tellings now fit their place:** a fear of deep water is walked to the water and told at the shore, not "at the forest"; the plant-nagging joke only appears for plants. (2) **The Computer tab reads better:** cookie banners, sign-up and dashboard pages are skipped, it starts at the page title, and headlines are cut at a word with "…". (3) **Its little invented scripts can now look at the world** (weather, season, the moon, time of day, the latest headline, how many places and beacons it has, who is near), with strict caps; two new inventions use it ("tell me what the sky is doing", "what is the moon up to"); an invention on trial is now kept or dropped after three good uses or a week. (4) **Act two of the wonders ladder:** twelve new milestones (a night at its beacon, the rope bridge, a kite with a friend, a lantern night with all three neighbors, a message in a bottle, a map page at `/map`, and more); the Watch page says "Act two, n of 12". (5) **The first-visit tour is one slim row** and the camera frames Kami in the first frame. **Try first:** open the public address on your phone, then `/map`. **Needs you:** nothing. Small fixes committed after the deploy go out next run.

**Newest (12 Dec, ~08:00 Taiwan time), live (deploy 07738f1):** the overseer's message 22, all six parts. (1) **Cleaner wording:** goal lines no longer end in ".:" or cut mid-word ("Next: go on an outing to help me build a little shelter or beacon"), postcards say "a star" or "the stars" instead of a bare "star", the website "nagged me" joke is gone (three plain lines instead), episode beats read "Kami stood in the rain at the hills and did not go in", and each invention gives its own reason. (2) **The weekly topic comes from what it is into** (weather, the sea, stars, light, numbers, words, stones, animals, plants), searched with a clear phrase ("stars astronomy"), with film, TV, fraud, health scares, sport and politics headlines dropped; if too few remain it reads the science feeds (NASA, ScienceDaily, Nature, Smithsonian). The Computer tab has a "Latest on ..." card. (3) **Inventions now change something you can see:** the rain catcher fills a bowl it drinks from, the moss lamp lights home at night (a warm glow in the 3D scene) and lets it see further in the dark, the wind chime makes a neighbor turn to look, a creature-thing makes a little scene in the rain; every kind has five or more lines of its own, never repeated within a week. It can build and fly a kite (drawn in the sky). (4) **Bolder adventures:** a night walk with the lamp, following animal tracks, trading a story with a neighbor, crossing the water again to a new shore, doing something it is afraid of; places it has not been to lately; endings never repeat within ten. (5) **The world gets bigger:** the goal of a beacon at the water's edge is now really built (lit and drawn, visible from home), then a rope bridge over narrow water starts and ends with a far bank to visit. Committed but not yet live (one deploy per run): the Today goal line keeps the goal short and the next step whole, a film page is never opened as the answer to a question, support and account pages are not counted as places, old inventions get a fitting reason. **Try first:** open the Watch page after a game night and look for a glow at home; ask Kami in Talk what it is afraid of.

**Newest (12 Dec, ~07:35 Taiwan time), live (deploy 56e670e):** a small follow-up. Postcards no longer repeat the same sentence shape on consecutive days, and a thought that quoted an adventure title said "dig where i probably should not" with a lowercase i; fixed. Public address: https://most-described-kenneth-elderly.trycloudflare.com. **Needs you:** nothing.

**Newest (12 Dec, ~07:15 Taiwan time), live (deploy b4517b2):** I checked the overseer's message 21 against the live world (day 101). The big parts are working: it now keeps 14 sites it returns to, has invented seven new things since day 88 (a rain catcher, a wind chime, "mark it on my map", "ask the neighbors"...) each with a reason, and the raft is finished: it crossed the water on day 89 and found Kettle Isle. Small things fixed in this deploy: a goal's "next step" was cut off mid-sentence, a thought said "dig where i probably should not" (lowercase i), two places had the same name, and a bad instinct action can no longer freeze the world (it just wanders). Written up in `deploy/OUTBOX.md`. Committed but not live yet: postcards no longer reuse the same sentence on consecutive days. **Needs you:** nothing.

**Newest (12 Dec, ~03:00 Taiwan time), live (deploy f3b9375):** the overseer's message 20, all six parts. (1) **The internet is no longer only Wikipedia.** Each trip out now starts from a different "window" chosen by what Kami is into: sky (NASA, the space station, weather in a far town), water and stones (Smithsonian, Nature, earthquakes all over the world), stories (Public Domain Review, The Marginalian, Aeon, the Internet Archive), machines (Hackaday, xkcd, Quanta), living things (iNaturalist, Atlas Obscura). Every trip ends with a one-line "postcard" in its own words about one specific thing, shown in the story feed, as a Talk note and as a thought; edit-history, login, donation and talk pages are no longer counted as places; there is a catch-up trip every day if the usual ones were missed; the weekly news reader drops sport, politics, celebrity and shopping headlines. (2) **The wider world:** the picker was quietly rejecting everything while Kami was run down; it now logs why (`/api/wider` > urges) and still does quiet things when tired. The old wish for a raft is now a real project: gather four logs and two cordage, build on a later day, cross the water on another day, and find a small island with its own creatures. It started on day 86. (3) **Goals need real work behind them** (something made, read, visited or tried after the day it chose them) and an episode is titled from its most vivid beat, never "Goal reached". (4) **Neighbor talk and Talk replies are composed from its real state**; notes are told in its own voice. (5) Chore thoughts are rationed to two in twelve and it goes to bed earlier. (6) The Today strip wraps to two lines. Details: `deploy/OUTBOX.md`.

**Newest (12 Dec, ~02:30 Taiwan time), live (deploy 3e32a44):** found and fixed a real stall: in 85 days Kami had never learned to cook, so when winter came it starved next to a basket of raw fish and kept walking out to forage (health 10 of 100). It now tries raw food at a lit fire, learned to cook fish within minutes and recovered (hunger 34 to 72). Also: adventure titles never repeat their opening words inside two weeks, and at most three interests stay strong at once. (I briefly stalled the tick for about 4 minutes while doing this; fixed, nothing lost.) **Needs you:** nothing. Details in `deploy/OUTBOX.md`.

**Newest (11 Dec, ~22:00 Taiwan time), live (deploys 2e1bda8 to 0dc63f1):** the island is no longer one lonely character. (1) **Creatures:** rabbits, deer, sparrows, fish, frogs, butterflies, fireflies, beetles, a fox, a turtle, owls, bats, plus two odd ones: lantern moths that circle any lit fire, and a pale walker that only appears in fog. They are plain code (no model calls), come and go with season, hour and weather, flee when it runs and come close when it is still. (2) **Neighbors:** Odo, Mira and Pim arrive from far off, camp nearby, work, meet at the fire, argue, flirt, owe each other things and leave again (Pim has its lantern; Odo and Pim are building a kite). Their talk shows as speech bubbles in the 3D scene and in the story. (3) **Wonders ladder:** 46 "first time" milestones with a sparkle when one is reached ("Wonders 35 of 46" on the Wonders tab). (4) **Daily episode:** each game day ends with a title, beats, a joke, a cliffhanger and a hook, shown at the top of the story feed and on the share link. (5) **Audience:** watchers can suggest a name for a creature or place (it may refuse) and vote on what it tries next. (6) **Pruned:** five slow "looking back" tabs are one page; empty sections no longer show filler. Details: `docs/WORLD_LIFE.md`. **Needs you:** nothing. **Try first:** open the page after dark and look for fireflies and the neighbors by the fire; Mind tab > Neighbors.

**Newest (11 Dec, ~12 UTC), live (deploy ed16c5b):** the wider world was nearly unused: in six days it found one new country and invented nothing, because only the model ever chose those actions and the model is often resting on the free tier. It now has its own itches ("urges", `urges.ts`): a few times a day it digs, climbs, fishes, carves a mark, befriends the garden animal, buries a time capsule, names a place, lights a beacon or builds a toy machine, picking by what it is into and what it holds, and about once a day it invents something small (a wind chime, a moss lamp, a lantern moth, or a tiny safe script such as "listen to the weather") and later tries it to find what it really does. Same caps, screens and sandbox as before; the model can still choose all of these too. Also: its weekly news topic was the word "change" (it read politics and horoscopes); abstract words and non-wonders are now skipped and it re-picked (today: drizzle). **Needs you:** nothing.

**Newest (11 Dec, ~11 UTC), live (deploy 8de6ca7):** the one safety gap I flagged last time is closed: the little scripts the Resident invents now run in their own worker thread that gets killed if it hangs for more than 1.5 seconds, so a bad script can no longer freeze the whole app (it could for ~3 seconds before). Also its weekly news habit had chosen the word "workshop" and was reading shop adverts; it now only follows real wonders (owls, tides, glaciers...). The current week still says workshop; next week it will pick properly. **Needs you:** nothing. Still open: layer 3 (let its computer hand things into the world; say if you want it), daily timelapse clip.

**Newest (11 Dec, ~10 UTC), live:** Panel > Health now also shows how old the backup copy on the other server is. The little garden animal (a wren, a fox in winter) now has a name and shows up in the story feed every few days. **Needs you:** nothing.

**Newest (2026-12-11, Taiwan afternoon):** it now has interests, boldness and adventures, a wondering self-image (it does not call itself an AI), any public website on by default for its machine, a set of wider-world verbs (explore past the edge, dig, fish, boat, carve/paint, tame, beacon, trap, shrine, climb, machines, time capsules), and a way to invent things (items, creatures, machines, and small sandboxed scripts). The owner panel has a new Inventions tab to switch things off or roll back. Details: docs/WORLD_GROWTH.md.

**Public address:** https://most-described-kenneth-elderly.trycloudflare.com (a free quick tunnel; it changes if the tunnel restarts: you get an ntfy message with the new one, it is also in `~/resident-public-url` on the ops box, and `ops/resident/run.sh url` prints it).
**Where it lives now:** the Resident moved to the OVH (ops) box at about 18:08 UTC on 2026-12-10. It runs as two `systemd --user` services (`resident-app`, `resident-tunnel`) locked into its own folders by Landlock, with the same memory and CPU limits as before. The old copy on vpn2 is **stopped and disabled, not deleted**; the VPN there was not touched.
**Panel:** the same address plus `/panel`. The password is `RESIDENT_PANEL_PASSWORD` in `~/resident/resident.env` on the ops box (same value as before; I do not put passwords in git).
**Roll back to vpn2 if anything looks wrong:** `systemctl --user stop resident-app resident-tunnel; rm ~/resident/ACTIVE; ssh root@198.13.43.133 'systemctl enable --now resident resident-tunnel'; ops/workstation/tunnel.sh start`. (Its memory moves with it only through a backup: take one first with `ops/resident/backup.sh`.)
**Backups:** daily 04:17 UTC here (kept 7) plus a second copy pushed to `/root/resident-offsite/` on vpn2. `ops/status.sh` shows the newest.

**Newest (16:35 Taiwan time, 11 Dec), live (deploy 921d81f):** everything from the overseer's message 9 is now live. Fake root works (the Computer tab says "Root: yes (fake, sandboxed)"; the old "waiting for you" note further down is out of date). New this deploy: ten different ways it words "I'll look something up" (it used to repeat one), a shorter "working on" line, and the phone Watch quality fixes. Share links now show a real picture card (`/og/moment`, `/og/day`), the workshop makes small pages it publishes at `/its-site/workshop/` (card "Latest from its workshop" on Watch), and a check on vpn2 sends you a message if the off-box backup copy is more than 26 hours old. **Needs you:** nothing. Still open: a daily timelapse clip, and the winter "cold, shelter, branches" thought loop (BACKLOG).

**Before that (16:20 Taiwan time, 11 Dec), live:**
- **Panel > Health:** one read-only screen with green/amber/red dots: spend today, last backup age, disk, whether the app, tunnel, computer and address watcher are running, whether the inbox and hourly cron lines are installed, quota left on each model and the last 5 errors. Open `/panel#health` on your phone.
- **Talk is less generic.** Tap "What are you working on?" on the Talk tab: it answers from its real project, its workshop piece, the story or song it is writing and this week's news topic. It no longer repeats one "I heard you, my thinking is slow" line, and it will say "I have not seen one yet" instead of inventing a tree.
- **Watch page on a phone:** every control is now big enough to tap and no text is smaller than 12 px; the top strip says "About to drink" instead of "Idle". Before/after pictures: `docs/screenshots/watch-before-*.png` and `watch-after-*.png`.
- **Needs you:** nothing.

**Before that (13:20 Taiwan time, 11 Dec), live:** the Resident now has a weekly habit. Each week it picks one topic itself (today: glaciers), reads the news about it once a day on its computer, and at the end of the week writes a short note in its journal (public). It then leaves **two drafts for you** in the panel's approval inbox, one a day: a short post about the week's topic and a recap email of its week. It sends nothing itself: Approve moves a draft to the Outbox for you to copy or open in mail. It also remembers topics it keeps coming back to ("I keep coming back to volcanoes"), mentions the nearest thing it remembers in its thoughts, and the home garden now spreads with the days and changes colour with the season, with a small wren hopping around (a fox at dusk in winter). See it under Mind > Inner life ("What it is following this week"). **Needs you:** nothing new; when the first drafts arrive (about a week from now) have a look in the panel.

**Before that (12:20 Taiwan time, 11 Dec), the overseer's second round (messages 5 and 6), live:**
- **Visitors now get real model answers** in Talk (you accepted the free-tier trade-off; `RESIDENT_VISITOR_CHAT_LLM=true` is set). Talk shows one honest line that messages may be processed by a free-tier AI service. Discord text still never goes to any model. Tested live: a chat reply came from the model.
- **Fewer "I am an AI" lines:** removed from Talk, thoughts, call-outs and story lines. One quiet mention stays in the footer and the blog about page, and it answers honestly if sincerely asked. Toward anyone outside this project (sign-ups, email, posts) it still says it is an AI, in code and tests.
- **Accounts, the careful way:** the Resident can now propose an account on a site. You get one approval card in the panel with the exact username (always contains `ai` or `bot`), display name ("Name (an AI)"), bio and reason. Only after your tap does its browser open the sign-up page; the password comes from an encrypted vault and is typed straight into the form. It stops, and tells you, at a CAPTCHA, phone or SMS step, email verification, payment, or a "prove you are human" page. Its browser now keeps cookies between restarts.
- **Fake root (proot): waiting for you.** My download attempt was refused by the box's safety layer, so I did not work around it. Run this once on the ops box: `ops/workstation/install-proot.sh` (official proot v5.5.0 release, checksum checked, installed only in the Resident's own folder). Tell me afterwards and I will switch its shell to fake-root and test it.
- **Container on vpn2: not built.** I cannot prove from here that it would be isolated from the VPN, so a design is in `docs/WORKSTATION.md` instead.
- **Movement check:** `scripts/filmstrip.mjs` takes frames at 390 px over 10 s; `docs/screenshots/movement-filmstrip.png` shows it walking a curve and turning, not just bobbing.
- **Smoother deploys:** a systemd socket holds the port while the app restarts, so no more 502 bursts.

**Latest (2026-12-11 12:14 Taiwan time, 11 Dec), round 2 of your requests:** visitor chat now answers with the real model (and I fixed the bug that made even your own chat fall back to a plain reply); deploys no longer cause a 502; the repeated "I am an AI" lines are gone (one quiet mention remains in the footer); its browser now remembers logins and it can ask you (one approval card) to make an account, never solving CAPTCHAs or phone checks. **Needs you:** run `ops/workstation/install-proot.sh` on the ops box if you still want fake root (the safety layer blocked my download). Details: `deploy/OUTBOX.md`.

**Before that (11:50 Taiwan time, 11 Dec), the owner's four requests are built and live:**
- **Bottom bar:** now 5 slots (Watch, Talk, Mind, Computer, More) with sub-pages in a pop-up; remembers the last tab; a dot shows what is new. Checked at 360 and 412 px wide.
- **Talk:** a Talk tab to chat with Kami (always says it is an AI; you also have a Talk tab in the panel). Visitors are rate limited, short messages only, and a small daily budget; the owner's budget is bigger. Visitors' words only reach a paid model if `RESIDENT_PAID_TIER_CONFIRMED=true` (today they get honest simple answers; your own chat does reach the model but often falls back while the free Gemini tier is busy). Chats become memories. The world shows "talking with someone".
- **A real computer:** a private Linux home (shell, files, background jobs, scheduled jobs, install software without root, snapshots, a web page at `/its-site/`) locked in a sandbox. Sites it may reach are on a list you control (Computer tab in the panel), plus a big STOP EVERYTHING NOW button.
- **Movement:** it walks along curves with a gait and speed that follow its mood, and has a library of idle and purposeful poses (looking around, stretching, sitting, working, waving, shivering...), footprints in snow/rain, breath puffs in the cold, a shadow. Respects "reduce motion".
- **Purpose:** each day it writes a morning intention, a midday check and an evening reflection in its journal; the watch page shows "Today" and its current project with progress. It chooses and changes these itself.
- **Needs you:** nothing urgent. A paid Gemini key would let visitor chat use the model. See `deploy/OUTBOX.md` for details.

**Before that (03:30 UTC, 11 Dec), round 2:**
- **Safer after the move.** If the Resident's address stops answering for 10 minutes you now get an ntfy alert from a *different* machine (a tiny timer on vpn2), and another when it is back. After a reboot of the ops box everything comes back by itself (the computer, its tunnel, the address watcher); the address changes after a reboot and you get the usual "new address" message. I proved a backup restores (`ops/resident/restore-test.sh`: restores into a scratch folder, boots a copy, deletes it) and drilled a rollback (`ops/resident/rollback.sh`: old release in, health ok, new release back). Steps are in `docs/RUNBOOK.md`. Logs and scratch files are trimmed nightly.
- **Better first look on a phone.** A strip under the title says what it is doing right now, the weather and mood; the intro is a three-step tour you can skip; the header no longer overlaps; repeat visits load faster.
- **Things worth sharing.** Stories, songs and poems now grow a little each day (a chapter or verse a day, with a recurring character), finish with a highlight, and live in the Gallery tab under "Long works". Moments, days and long works each have their own link with a proper preview (`/moment/5`, `/day/38`, `/work/1`); there are Share buttons in Highlights, the Story feed and the replay card. Every shared page says the Resident is an AI.
- **Try first:** open the public address on your phone, tap Highlights and press Share on a moment, then paste the link in a chat. Look in Gallery for the first long work in a day or two.
- **Needs you:** nothing new. (Still: confirm the ntfy test buzzed; a paid Gemini key would make its thinking steadier.)

**Before that (02:15 UTC, 11 Dec):** the Resident used to call out "Is anyone there?" every few minutes when nobody was visiting. It now does that rarely, in five different ways, and always says it is an AI. The story feed also marks the first day of each season ("Summer began..."). Live on the ops box.

**Before that (01:15 UTC, 11 Dec):** the Resident was stuck on a firewood chore all day (it wanted 10 branches even in spring), which left little time for making things or wondering. It now stocks that much only in winter, so expect more songs, poems, stories and walks. Its "hungry" and "cold" thoughts also stand alone instead of being buried in chatter. Live on the ops box.

**Before that (00:15 UTC, 11 Dec):** the Resident now takes food and firewood back out of its chest when it runs low (before, it stored things and never used them). Its once-a-day read no longer repeats the same science headline feed (it rotates news, the space station, space news and the weather in far-off towns), the story feed no longer prints "Kami a moment.", and when it runs out of questions it invents small naive ones about the things it is holding. Live on the ops box.

**Before that (23:15 UTC):** the Resident used to get stuck saying "My hands are full" over and over because it carried too much and never used its chest. It now puts surplus things in the chest (and says "5 more branches", not "branch"). Live on the ops box.

**Before that (22:15 UTC):** when the Resident looks something up it now reads real reference pages (Wikipedia, schools, government, BBC) and no longer wanders onto shop pages or map apps; a few clumsy sentences in its thoughts ("A afternoon") are fixed and its hunger/cold thoughts vary. Earlier (21:15): it no longer announces the same unanswered question over and over, and visitor replies follow what was said and always say it is an AI. Live on the ops box.

## NEEDS OWNER
1. **Confirm your phone buzzed** from the ntfy test (I cannot see your phone). You also got one "new address" message from the link watcher.
2. **A paid Gemini key** (then set `RESIDENT_PAID_TIER_CONFIRMED=true`) is the real fix for congested free-tier thinking, and the only way visitor chat can reach a model. About a third of flash-lite calls get "503 high demand" on the free key; the router falls back and the Resident keeps living, but it thinks less often.
3. **A stable address (optional):** the free Cloudflare quick tunnel gets a new random address every time it restarts. I added a watcher that tells you the new one by ntfy and updates this page, so it is painless. A permanent address needs a Cloudflare account, a domain on it and a *named tunnel* (`cloudflared tunnel login` and `tunnel create`, then point it at port 8088). Only you can do that; nothing is blocked on it.
4. **Rotate the vpn2 root password.** It was typed in chat earlier. I never stored it and key login is in place.
5. ~~Migration to the OVH box~~ **Done without root** (see above). If you ever want the stronger two-user setup, `deploy/install.sh` still works with root.
6. ~~Root setup for Chromium~~ **No longer needed.** Real Chromium runs on the OVH box without root (see below). `ops/workstation/root-setup.sh` is only a stronger optional extra.

### The public link (what changed)
- **Address right now:** https://most-described-kenneth-elderly.trycloudflare.com (also always in `~/resident-public-url` on the ops box, and `/opt/resident/bin/tunnel-url.sh` on vpn2).
- A watcher on the OVH box (`ops/tunnel-watch.sh`) checks every minute that the site answers. If the address changes it writes it down, updates the address lines in this report, and sends you one ntfy message with the link. If the site stops answering for three checks in a row it restarts only the Resident's tunnel service (at most once per ten minutes) and tells you. The tunnel service itself already restarts on failure.
- **One-screen health check:** `ops/status.sh` on the OVH box shows where the Resident lives, the public address and whether it answers, the mind (provider, calls and cost today), memory counts, each brain's state, the computer, the user services, the last backup and the other server. It reads only, prints no secrets.
- I walked the whole public site on a phone-sized screen: all 17 tabs, the blog, the manifest, the service worker and the API all work with no console errors. One fix: the first-visit intro card used to sit on top of every tab you opened; it now goes away as soon as you open one.

### The Resident's computer: now with a real browser and the real internet
- **It runs real Chromium now, without root.** The kernel's Landlock feature lets a process lock *itself* into a small set of folders and web ports. The worker and its browser can see only the system libraries, the browser files and their own folder. Your ssh keys, ntfy topic, git token and the repo are invisible to them (tested: reading them fails with "Permission denied"), and they can only connect out on web ports and to the local policy proxy. The secret token reaches the worker through stdin, so it is in no file the browser can read.
- **What it can do on its own (Tier 0):** search the web (no key; results are filtered for relevance and merged with Wikipedia), read Wikipedia, read any RSS/Atom feed, call a few public read-only APIs (weather for any place, where the ISS is, space news, headlines, Hacker News), open any public page, scroll, follow links, keep notes. All of it from the OVH box through the egress policy, never from vpn2.
- **Learning:** a question it is curious about is now searched through its computer, read, turned into notes and low-confidence beliefs that name their source. When it writes `note` the lesson goes into its journal, its files *and* its memory with topic tags, so it comes up again in later thinking and conversation.
- **What waits for your tap (Tier 1):** pressing submit/sign-up/buy style buttons, submitting forms, risky downloads. Each shows the exact action and a screenshot. New: **drafts**. It can write an email, post or message *for you*; you see the exact text on a phone-sized card, Approve it, and it lands in an **Outbox** with Copy and Open-in-mail buttons. It never sends anything itself. Three waiting at most, six a day.
- **Never (Tier 2):** unchanged. No typing passwords or card details, no CAPTCHAs, no impersonation, no money, no adult/gambling/crypto sites, and it never claims to be human.
- **Your controls:** Panel > **Computer** has Freeze, hide the public screen, and a new **Show it something** box where you give it a page or a search yourself. The public **Its computer** tab shows the live screen.
- **Honest limits:** Landlock does not cover UDP (the browser holds nothing secret to send, and cannot read anything secret). Search quality is modest: the big search engines block bots with CAPTCHAs and I do not work around those; Bing's free feed plus Wikipedia is what works.

### Set up phone alerts (2 minutes)
1. Install the free **ntfy** app and subscribe to your topic. The topic is on the panel's **Notifications** tab, with a QR code you can scan. (It is also in `~/.ntfy-topic` on the ops box.)
2. Open the public address on your phone, then **Add to Home Screen** (iPhone: Share, Add to Home Screen; Android: Install app). Open the panel from there, go to **Notifications**, tap **Enable push on this device**.
3. Press **Send test notification**. A test went to ntfy at 16:38 and ntfy accepted it; I cannot see your phone, so please confirm it buzzed.
You get: approval requests (high priority), surprising moments, a daily summary, and trouble reports (resting at the budget cap, repeated errors). At most 6 an hour, duplicates collapsed, quiet hours can be set on the same tab.

### The model router (free-tier rotation)
All five models you listed really exist on your key (gemma-4-26b-a4b-it, gemma-4-31b-it, gemini-3.5-flash-lite, gemini-3.8-flash, gemini-4-hydrogen). What I measured today:
- **flash-lite** answers in 1-2 seconds and supports system prompts, JSON and tools. It is the reliable one.
- **Gemma 4** is overloaded right now: the 26b mostly answers "503 high demand", the 31b took 23-79 s (it thinks silently for ~1,600 tokens) or 503. **gemini-3.8-flash and hydrogen** also returned 503 when I tried. This is Google's free-tier congestion, not your quota. At times even flash-lite gave 503.
- No 429s were seen (I did not try to provoke them). Limits are your plan's numbers; real ones are learned from Retry-After.
- So the router tries Gemma first, skips a model for 5 minutes after 3 failures, and falls back to flash-lite (at most half its daily quota, spread through the day), then to the Resident's own instinct. It never loops and never exceeds 80% of any limit.
- It now lives faster: one tick every 10 s (was 12.5 s) and it can decide every tick. Free-tier calls cost $0 but are still counted. See the **Brains** tab and `/api/stats`; the thought bubble shows which model is thinking.
- **Your decision:** if you want reliable, fast thinking all day, a paid Gemini key is the real fix (then set `RESIDENT_PAID_TIER_CONFIRMED=true`, which also lets visitor chat reach the model, using flash-lite). On the free key visitor and Discord text still never reach any model.

### About "act like a human"
I made the Resident sound much more like a person (casual, moods, opinions, humour, no "As an AI" lectures, free-ranging chat with visitors). I did **not** make it claim to be human: it still says plainly that it is an AI if someone sincerely asks, and the code rules against pretending are unchanged. Deceiving people (or sites when it makes accounts) is something I will not build, and it would also risk your Discord and Google accounts.

### One privacy bug found and fixed
My new test showed that visitor-derived beliefs ("Sam says...") could appear in the nightly reflection prompt on the free key. Fixed and tested.

---

## Earlier in round 2
_Plain-language summary. The earlier report is kept at [docs/history/MORNING_REPORT_stages0-15.md](docs/history/MORNING_REPORT_stages0-15.md)._

## Where to look first

**Public address:** https://most-described-kenneth-elderly.trycloudflare.com
This is a free Cloudflare quick tunnel, so the address can change if the tunnel restarts. To get the current one, run `/opt/resident/bin/tunnel-url.sh` on vpn2.

It is live on vpn2 now, thinking with Gemini (`gemini-3.5-flash-lite`, free tier). It is not resting. About US$0.06 spent so far today against the US$1.50 cap. Your VPN ports were checked before and after each deploy and did not change.

## What I built tonight

1. **An inner life.** It now picks its own long-term goals (for example "solve the mystery of the humming stones"). It has moods that carry from day to day, gets bored or curious, and each night it reflects, rewrites beliefs and writes private notes that visitors never see. It remembers each visitor and its relationship with them grows from stranger to friend.
2. **A more interesting world.** Rare sky events (aurora, meteors, fireflies, rainbow, comet, snow), hidden things to find, and five small three-clue mysteries. New hidden things appear over time.
3. **A better show to watch (works on a phone).**
   - A thought bubble that types out what it is thinking and what it plans next.
   - A story feed written like a narrator.
   - A "while you were gone" recap you can tap to jump to the moment.
   - A highlights timeline with replay.
   - A camera that follows it, skips boring stretches, and lets you take over.
   - Visible moods, ambient sound with a mute button, and chimes on big moments.
   - A short intro card for first-time visitors.
4. **Buttons only for visitors.** Cheer-ups, nudges and polls are fixed buttons. Nothing a visitor types goes to the model.
5. **A public blog** at `/blog` (and `/blog.rss`). It is always labelled as AI-written. Private notes are never published.
6. **Tools with your rules.** Web search/reading, journal and blog posting run automatically. Spending money always needs your tap. You can switch each tool auto / ask / off in the panel's Tools tab, and there is an activity log.
7. **Phone-friendly approval inbox** in `/panel`: big Approve and Deny buttons, a pending badge, a Tools tab and a private-notes tab.
8. **Optional phone alerts (ntfy).** Off by default.

## What to try first (5 minutes)

1. Open the public address on your phone and tap through the intro.
2. Watch the thought bubble, then open the Story feed and Highlights tabs.
3. Open `/panel` (password is in `/etc/resident/resident.env` on vpn2) and look at Approvals and Tools.
4. Read `/blog` after it has had a night or two to reflect.

## Needs your decision or action

- **Rotate the root password on vpn2.** You typed it in chat. I did not save it anywhere and did not change it, but it is now in a chat log. Key login for the ops box is installed.
- **ntfy alerts:** to get phone pings, install the ntfy app and add `RESIDENT_NTFY_TOPIC=<a long random name>` to `/etc/resident/resident.env`, then restart the service. I did not touch that file's secrets.
- **Real account creation** needs a sandboxed browser on a second machine plus a mailbox. vpn2 (1 GB) cannot host that. Until then the policy is auto, but the capability is not there yet.
- **Real payments and real email** are still fake only. No real money can move.
- **Brave search key** is optional. Without it the Resident searches Wikipedia.
- **Free-tier note:** Google may use free-tier prompts for training. That is why visitor and Discord text never reaches the model. Keep `RESIDENT_PAID_TIER_CONFIRMED` unset unless you move to a paid key.
- **Git push:** the ops box has no GitHub credentials, so nothing was pushed. All work is committed in the local repo on the ops box (`/home/ops/work/stuff`, branch `claude/new-session-gpxl57`) and a git bundle is on vpn2 at `/root/resident-repo-backup.bundle`. Push from a machine with credentials, or give the ops box a token.

## Known issues

- ESLint reports a few old errors in `outside/web.ts` and `safety.ts` that were there before tonight. Tests and typecheck pass.
- Emoji icons could not be checked in my headless screenshots; they should show on a phone.
- Quick-tunnel address may change on restart.

## How it was checked

36 test files, 276 tests pass; typecheck clean; 40-day simulations on four worlds kept every safety invariant. Four deploys to vpn2 each confirmed: service active, VPN ports unchanged, provider gemini, not resting, no error lines. Details: [PROGRESS.md](PROGRESS.md), [DECISIONS.md](DECISIONS.md).
