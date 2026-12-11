#!/usr/bin/env bash
# Deploy the locally built release (./release after `npm run bundle`) to the Resident that runs on THIS box.
# Backs up the database first, keeps the previous app for rollback, restarts, checks health, and rolls back if it does not come up.
#   ops/resident/deploy.sh
set -eu
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"; export DBUS_SESSION_BUS_ADDRESS="${DBUS_SESSION_BUS_ADDRESS:-unix:path=$XDG_RUNTIME_DIR/bus}"
BASE="${RESIDENT_HOME:-$HOME/resident}"; PORT="${RESIDENT_PORT:-8088}"
REPO="$(cd "$(dirname "$0")/../.." && pwd)"; export PATH="$HOME/node/bin:$PATH"
[ -f "$REPO/release/server.mjs" ] || { echo "run npm run bundle first"; exit 1; }
"$REPO/ops/resident/backup.sh" local deploy || echo "(backup skipped)"
rm -rf "$BASE/app.new"; mkdir -p "$BASE/app.new"; cp -r "$REPO/release/." "$BASE/app.new/"
( cd "$BASE/app.new" && npm install --omit=dev --no-audit --no-fund >/dev/null 2>&1 ) || { echo "npm install failed"; exit 1; }
# The tunnel keeps running so the public address does not change. If resident-app.socket is active, systemd holds the listening port
# and visitors' requests wait in its queue during the restart (no 502); otherwise there is a short gap.
systemctl --user is-active --quiet resident-app.socket && echo "(graceful: systemd socket is holding the port)" || echo "(no socket unit: short gap expected)"
rm -rf "$BASE/app.prev"; [ -d "$BASE/app" ] && mv "$BASE/app" "$BASE/app.prev"; mv "$BASE/app.new" "$BASE/app"
systemctl --user restart resident-app; systemctl --user start resident-tunnel
# the Resident's computer (worker) is a separate process that only reads its program at start: refresh it when the release carries a newer build
if [ -f "$REPO/release/workstation.mjs" ] && [ -f "$HOME/workstation/app/workstation.mjs" ] && ! cmp -s "$REPO/release/workstation.mjs" "$HOME/workstation/app/workstation.mjs"; then
  echo "(refreshing the computer's worker: new build)"; "$REPO/ops/workstation/run.sh" stop >/dev/null 2>&1 || true; sleep 2; "$REPO/ops/workstation/run.sh" start >/dev/null 2>&1 || echo "(worker did not start; run ops/workstation/run.sh ensure)"
fi
for i in $(seq 1 30); do sleep 2; [ "$(curl -s -m 4 -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/api/health")" = 200 ] && { echo "==> Updated and alive ($(cat "$BASE/app/VERSION"))"; exit 0; }; done
echo "!! did not come up: rolling back"
rm -rf "$BASE/app.failed"; mv "$BASE/app" "$BASE/app.failed"; mv "$BASE/app.prev" "$BASE/app"; systemctl --user restart resident-app; exit 1
