# Deploying Tiny Town

Tiny Town is one Node process (sim + REST + WebSocket + the built client) and one SQLite file. It runs happily on a
1 GB VPS or a Raspberry Pi 4/5. **Mock mode is the default and costs nothing**; nothing below requires an API key.

## 1. Docker (easiest)

```bash
cp .env.example .env          # optional; every value has a default
docker compose up -d --build  # http://localhost:8787
docker compose logs -f town
```

The world lives in the `town-data` volume (`/data/town.db`), so rebuilding the image keeps the town. Back it up with
`docker compose cp town:/data/town.db ./town-backup.db` (SQLite WAL is safe to copy while running; copy `-wal` too if present).
Images build for amd64 and arm64 (Raspberry Pi with a 64-bit OS). Compose passes `IDLE_SLOWDOWN=6` by default.

## 2. Plain Node + systemd (VPS or Raspberry Pi)

```bash
# Node 20+ (22 recommended). On Raspberry Pi OS 64-bit: sudo apt install -y nodejs npm  (or use nodesource)
sudo apt install -y build-essential python3     # only needed if better-sqlite3 has no prebuilt binary for your CPU
sudo useradd --system --create-home --home-dir /opt/tiny-town tinytown
sudo -u tinytown git clone <this repo> /opt/tiny-town/app
cd /opt/tiny-town/app && sudo -u tinytown npm ci && sudo -u tinytown npm run build
sudo -u tinytown mkdir -p /opt/tiny-town/data
sudo install -m 600 -o tinytown /dev/null /opt/tiny-town/town.env     # secrets go here (see .env.example)
sudo cp deploy/tiny-town.service /etc/systemd/system/
sudo systemctl enable --now tiny-town && journalctl -fu tiny-town
```

The unit restarts the town on crash/reboot; the sim saves every tick and on SIGTERM so a restart resumes where it left off.

## 3. HTTPS and a domain

Put any reverse proxy in front. `deploy/Caddyfile` is a complete example (automatic certificates, WebSockets work out of
the box). Set `TRUST_PROXY=1` so visitor rate limits see real client IPs. Behind nginx remember the WebSocket upgrade headers on `/ws`.

## 4. Configuration reference

| Variable | Default | Meaning |
|---|---|---|
| `PORT` / `HOST` | 8787 / 0.0.0.0 | listen address |
| `DB_PATH` | `data/town.db` | SQLite file |
| `TICK_MS` | 10000 | real ms per tick (1 tick = 5 game minutes) |
| `IDLE_SLOWDOWN` | 0 | when nobody has watched for 60 s, multiply the tick interval by this (0 = off) |
| `LLM_PROVIDER` | `mock` | `mock` or `anthropic` |
| `ANTHROPIC_API_KEY` | – | only read when `LLM_PROVIDER=anthropic` |
| `TOWN_MODEL` / `TOWN_MODEL_SMART` | `claude-haiku-5-5` / `claude-sonnet-5-5` | cheap model for decisions and chatter, smart model for reflections and the newspaper |
| `DAILY_CALL_CAP` | 2000 | hard limit of real API calls per UTC day; past it the town quietly uses the mock until midnight |
| `PRICE_IN_PER_MTOK` / `PRICE_OUT_PER_MTOK` | 1 / 5 | only used for the cost estimate shown in `/admin` |
| `ADMIN_TOKEN` | – | enables `/admin` and `/api/admin/*`; empty = disabled |
| `RSS_URL` / `RSS_EVERY_MIN` | – / 60 | optional RSS/Atom feed; its headlines become town gossip ("a traveller's newspaper says…") |
| `MAX_CHARACTERS` | 8 | upper bound including newcomers |
| `TRUST_PROXY` | 0 | set `1` behind a reverse proxy |

## 5. Going live with Claude, and keeping the bill small

```bash
LLM_PROVIDER=anthropic ANTHROPIC_API_KEY=sk-... DAILY_CALL_CAP=800 TICK_MS=30000 IDLE_SLOWDOWN=6 npm start
```

What the town does to keep costs bounded (all built in):

1. **Mock fallback for everything**: the cap, API errors, rate limits (429/5xx back off 60 s, other errors 15 s) and
   invalid JSON (one repair attempt, then fallback) all silently route that turn to the mock. The town never stops and never crashes.
2. **Daily cap**: `DAILY_CALL_CAP` counts real calls per UTC day (`/admin` shows `calls / cap` and a progress bar).
3. **Cheap/smart split**: the frequent calls (decisions, conversation lines, plans) use `TOWN_MODEL`; only reflections,
   the newspaper and newcomers use `TOWN_MODEL_SMART`.
4. **Most ticks cost nothing**: a character only calls the model when it genuinely needs a new decision (routine actions
   continue on their own), so roughly 17 % of character-ticks need any call at all.
5. **Sleep when nobody watches** (`IDLE_SLOWDOWN`) and a slower tick (`TICK_MS`) divide the call volume directly.
6. **Audit trail**: every real call is written to the `llm_calls` table (kind, model, tokens, latency) and summarised in `/admin`.

Back-of-the-envelope (six villagers, measured in the mock sim: about 330 calls per *game* day):

| `TICK_MS` | game days per real day | calls/day uncapped | notes |
|---|---|---|---|
| 10000 | 30 | ~10 000 | the cap (2000) is reached after a few hours; fine for demos |
| 30000 | 10 | ~3 300 | with `IDLE_SLOWDOWN=6` and few visitors far less |
| 60000 | 5 | ~1 600 | a quiet, slow-living town |

At Haiku-class prices a decision call is roughly a tenth of a cent, so the default cap bounds spend to a few dollars a
day at worst; lower `DAILY_CALL_CAP` for a hard ceiling. Check `/admin` after the first hour and tune.

## 6. The /admin page

Set `ADMIN_TOKEN=some-long-random-string`, open `https://your-host/admin`, paste the token (kept only in the browser's
session). It shows world and LLM health (calls, fallbacks, errors, back-off, estimated cost), process memory, database
size and row counts, and lets you pause/resume/step, change speed, trigger a world event or reset the town. The page itself is static;
every data endpoint is token protected.

## 7. Operations notes

- **Memory**: ~110 MB RSS for six villagers; the in-memory event log and day log are capped, old events live in SQLite only.
- **Database growth**: dominated by memories and events (a few MB per simulated month); memories are compressed nightly.
  Check the row counts in `/admin`; `sqlite3 town.db 'VACUUM'` while stopped reclaims space.
- **Updating**: `git pull && npm ci && npm run build && sudo systemctl restart tiny-town` (or `docker compose up -d --build`).
- **Reset**: `/admin` → Reset, or stop the service and delete `town.db*`.
