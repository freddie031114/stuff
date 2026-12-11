#!/usr/bin/env bash
# Swap the running app with the previous release (app <-> app.prev) and restart only the app. Running it twice puts things back.
# The database is NOT touched; if a release changed data in a way the old one cannot read, restore a backup instead
# (see docs/RUNBOOK.md: ops/resident/restore-test.sh proves a backup works before you need it).
#   ops/resident/rollback.sh
set -eu
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"; export DBUS_SESSION_BUS_ADDRESS="${DBUS_SESSION_BUS_ADDRESS:-unix:path=$XDG_RUNTIME_DIR/bus}"
BASE="${RESIDENT_HOME:-$HOME/resident}"; PORT="${RESIDENT_PORT:-8088}"
[ -d "$BASE/app.prev" ] || { echo "no previous release to go back to"; exit 1; }
echo "now: $(cat "$BASE/app/VERSION" 2>/dev/null)  ->  going to: $(cat "$BASE/app.prev/VERSION" 2>/dev/null)"
systemctl --user stop resident-app || true
mv "$BASE/app" "$BASE/app.swap"; mv "$BASE/app.prev" "$BASE/app"; mv "$BASE/app.swap" "$BASE/app.prev"
systemctl --user start resident-app
for i in $(seq 1 30); do sleep 2; [ "$(curl -s -m 4 -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/api/health")" = 200 ] && { echo "==> alive on $(cat "$BASE/app/VERSION" 2>/dev/null)"; exit 0; }; done
echo "!! did not come up; run this script again to swap back"; exit 1
