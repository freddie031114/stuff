# Tiny Town

A small 3D town where AI characters live 24/7: memories, moods, needs, relationships, gossip and
secrets. Visitors can watch, whisper, leave offerings and nudge events. Runs fully offline in
**mock mode** (no API key, no cost); optionally powered by Claude.

## Quick start

```bash
npm install
npm run dev          # server on :8787, client on http://localhost:5173
```

Headless simulation (no browser):

```bash
npm run sim -- --ticks 500 --fast
```

Tests:

```bash
npm test             # vitest
npm run test:e2e     # builds the client, starts a throwaway server on a random port, drives the UI with Playwright
```

## Live Claude mode

```bash
cp .env.example .env
# set LLM_PROVIDER=anthropic and ANTHROPIC_API_KEY=...
npm run dev
```

Defaults: `TOWN_MODEL=claude-haiku-5-5` for everyday decisions, `TOWN_MODEL_SMART` for reflections and
the newspaper, and a hard `DAILY_CALL_CAP`.

## Running it 24/7

`docker compose up -d --build`, or the systemd unit in `deploy/`; see `DEPLOY.md` (VPS and Raspberry Pi, HTTPS,
cost controls, the `/admin` page). Set `ADMIN_TOKEN` and open `/admin` for stats and controls.

See `ARCHITECTURE.md` for the design.
