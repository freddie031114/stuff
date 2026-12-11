#!/usr/bin/env bash
# Run once after the ops box boots (by the user unit resident-boot.service; linger is on, so it needs no login).
# Brings up everything that is not a normal enabled unit: the Resident's computer (worker + its tunnel) and the address watcher.
# All steps are the same idempotent `ensure` calls the hourly autopilot uses, so running this twice is harmless.
set -u
REPO="$(cd "$(dirname "$0")/../.." && pwd)"; export PATH="$HOME/node/bin:$PATH"
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"; export DBUS_SESSION_BUS_ADDRESS="${DBUS_SESSION_BUS_ADDRESS:-unix:path=$XDG_RUNTIME_DIR/bus}"
# wait up to ~2 minutes for the network (user units cannot order themselves after the system network target)
for _ in $(seq 1 24); do getent hosts ntfy.sh >/dev/null 2>&1 && break; sleep 5; done
"$REPO/ops/resident/run.sh" ensure
"$REPO/ops/workstation/run.sh" ensure
"$REPO/ops/workstation/tunnel.sh" ensure
"$REPO/ops/tunnel-watch.sh" ensure
echo "$(date -Is) boot ensure done"
