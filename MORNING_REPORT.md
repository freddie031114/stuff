# Tiny Town: morning report

_Updated at every commit. Currently: **Stages 0-14 complete**; now working through the improvement backlog._

## (a) What the town can do now
- Six AI villagers (Mira, Odd, Juniper, Fenn, Pip, Bea; newcomers move in over time) live on a simulated clock (5 game minutes per tick) with needs, moods,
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
docker compose up -d --build        # or see DEPLOY.md (systemd / Raspberry Pi)
# admin page: ADMIN_TOKEN=xyz npm run dev, then http://localhost:8787/admin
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

![Town Crier](docs/screenshots/stage-10-paper.png)
![timeline](docs/screenshots/stage-10-timeline.png)
![diary](docs/screenshots/stage-10-diary.png)

![Town life](docs/screenshots/stage-11-town.png)
![goals](docs/screenshots/stage-11-goals.png)
![inventions in the workshop](docs/screenshots/stage-11-creations.png)

The town now has a small economy (wages, rent, shop prices that drift, Fenn's dodgy scales), a weekly rhythm (Friday open-mic, Saturday market day, Sunday festival with prizes), goals that progress, get achieved and are replaced, joint projects between friends that leave things standing in town (signs, murals, bunting, benches), things villagers make (Odd's inventions, Juniper's books, Pip's pumpkins, Mira's recipe cards) and occasional newcomers who move into spare houses. Open the **Town** panel to see it all.

Every game-midnight the Town Crier prints a daily paper and each villager writes a private diary entry (mock or LLM); read them in the Crier / History / character panels.

Atmosphere: an optional WebAudio soundscape (muted by default, toggle in the HUD: wind, rain, crickets, birdsong, thunder, bell/sparkle chimes), pond ripples, ducks, butterflies and festival lanterns. The page is keyboard-usable (arrows pan, +/- zoom, skip link, focus rings) and announces important events to screen readers. `npm run test:e2e` drives the real UI with Playwright.

![Festival](docs/screenshots/stage-12-festival.png)
![desktop](docs/screenshots/e2e-desktop-town.png)
<img src="docs/screenshots/e2e-mobile-town.png" width="260">

Ops: `DEPLOY.md` covers Docker, systemd, Raspberry Pi, HTTPS and cost control (daily call cap, cheap/smart model split, slow ticks, sleep when nobody watches, automatic mock fallback on API errors). The `/admin` page shows health and cost and has pause/speed/event/reset controls.

![admin](docs/screenshots/stage-13-admin.png)

**Hardening (stage 14):** `npm run soak -- --ticks 10000` runs 35 game days with no tick errors, a flat heap and a DB that plateaus (old chatter is pruned). Long runs exposed three real problems, all fixed and covered by tests: relationships ratcheting to 100 (everyone best friends, everyone elated), wealth piling up forever, and a conversation deadlock that froze the whole town after a hot restart (now self-healing). The free mock mode also stopped repeating the same greetings (variety test). 83 tests, plus `npm run test:e2e`.

A tour of every view (from `node scripts/gallery.mjs`):

![noon](docs/screenshots/stage-14-town-noon.png)
![dusk](docs/screenshots/stage-14-town-dusk.png)
![night](docs/screenshots/stage-14-town-night.png)
![rain](docs/screenshots/stage-14-town-rain.png)
![bonds](docs/screenshots/stage-14-bonds.png)
![crier](docs/screenshots/stage-14-crier.png)
![history](docs/screenshots/stage-14-history.png)
![character](docs/screenshots/stage-14-character.png)
<img src="docs/screenshots/stage-14-mobile-town.png" width="260"> <img src="docs/screenshots/stage-14-mobile-character.png" width="260">

**Birthdays and festivals:** every villager has a birthday (announced in the feed and timeline, friends chip in a present, people wish them well in chat), and each season has its own festival (Blossom picnic, Midsummer pond party, Apple Day, Midwinter lantern night).

**Weather life:** in rain or snow villagers caught outdoors pop open a little umbrella (colour matches their outfit).

![Umbrellas](docs/screenshots/stage-15-umbrella.png)

**Replay:** press ⏪ *Replay* for a time-lapse of the last ~day (the server keeps the last 300 ticks of positions; it starts empty after a restart).

![Replay](docs/screenshots/stage-15-replay.png)

**New place:** the Orchard (apple trees south of the square); villagers wander over for an apple when hungry or bored.

![Orchard](docs/screenshots/stage-15-orchard.png)

**Tour:** press 🎬 *Tour* and the camera directs itself: it cuts every ~12 s to the most interesting thing happening (big events, chats, newcomers), with a caption, and steps aside when you touch the camera.

![Tour](docs/screenshots/stage-15-tour.png)

**Seasons:** the town lives through a 28-day year (7 days per season, about 5.6 real hours each at the default speed): blossom in spring, deep green summer, copper autumn leaves, snow and a frozen pond in winter, with seasonal weather, an announcement when a season turns and season-aware chatter.

<img src="docs/screenshots/seasons-spring.png" width="48%"> <img src="docs/screenshots/seasons-autumn.png" width="48%">
<img src="docs/screenshots/seasons-winter.png" width="48%">

Visitors can whisper to a villager ("voice in the wind"), leave gifts at a place, pin short notes on the town noticeboard (villagers wander over to read them; ![notice board](docs/screenshots/stage-15-noticeboard.png)), vote for small events, and (optionally, `RSS_URL=`) hear real headlines as gossip; all input is filtered and rate limited (see DECISIONS.md).

## (d) Known issues / next steps
- Backlog ideas: more places (a lookout hill, a bakery with its own queue), richer character animation, per-season festivals, smarter mock gossip. Time-lapse history is in memory only (lost on restart); e2e can flake when run while CPU is busy. The Dockerfile could not be built in the overnight sandbox (no Docker daemon); the same steps were replayed by hand and work, but give `docker compose up --build` a try.
- Draw calls cut from ~1850 to ~550 by merging static geometry (vertex-colour toon); characters (~40 meshes each) are the remaining big cost.

## (e) Notable decisions
See DECISIONS.md.
