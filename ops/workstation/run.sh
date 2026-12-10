#!/usr/bin/env bash
# The Resident's own computer (the "workstation") runs on THIS machine (the ops box), never on the machine that hosts the Resident.
# It is an unprivileged process under cgroup limits (systemd --user), reachable only on loopback with a secret token, and
# the Resident reaches it through a reverse ssh tunnel (ops/workstation/tunnel.sh).
#   ops/workstation/run.sh start|stop|status|ensure|logs|freeze|resume
# Settings (optional env): WS_MODE=fetch|chromium (default fetch), WS_PORT (8791), WS_HOME (~/workstation), WS_DENY (extra blocked ranges)
set -eu
WS_HOME="${WS_HOME:-$HOME/workstation}"; WS_PORT="${WS_PORT:-8791}"; WS_MODE="${WS_MODE:-fetch}"
APP="$WS_HOME/app"; TOKEN_FILE="$WS_HOME/token"; UNIT=resident-workstation
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
NODE="${NODE:-$(command -v node || echo "$HOME/node/bin/node")}"
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"; export DBUS_SESSION_BUS_ADDRESS="${DBUS_SESSION_BUS_ADDRESS:-unix:path=$XDG_RUNTIME_DIR/bus}"
mkdir -p "$WS_HOME"; chmod 700 "$WS_HOME"
ensure_token() { [ -s "$TOKEN_FILE" ] || { umask 077; "$NODE" -e 'process.stdout.write(require("crypto").randomBytes(32).toString("hex"))' > "$TOKEN_FILE"; }; chmod 600 "$TOKEN_FILE"; }
sync_app() { mkdir -p "$APP"; [ -f "$REPO/release/workstation.mjs" ] && cp "$REPO/release/workstation.mjs" "$APP/workstation.mjs"; [ -f "$APP/workstation.mjs" ] || { echo "no workstation.mjs: run npm run bundle first" >&2; exit 1; }; }
running() { systemctl --user is-active --quiet "$UNIT" 2>/dev/null || { [ -f "$WS_HOME/run.pid" ] && kill -0 "$(cat "$WS_HOME/run.pid")" 2>/dev/null; }; }
call() { curl -s -m 8 -H "authorization: Bearer $(cat "$TOKEN_FILE")" "$@"; }
case "${1:-status}" in
  start)
    ensure_token; sync_app
    if running; then echo "already running"; exit 0; fi
    # WS_TOKEN is read from the 600 file inside the unit, so it never appears in a command line or unit definition
    RUN="exec '$NODE' '$APP/workstation.mjs'"
    # WS_RUN_AS=resident-ws (after ops/workstation/root-setup.sh) runs it as that account instead; WS_HOME must then be readable by it. UNTESTED on this box (needs root).
    [ -n "${WS_RUN_AS:-}" ] && RUN="exec sudo -n --preserve-env=WS_TOKEN,WS_HOME,WS_PORT,WS_MODE,WS_DENY -u '$WS_RUN_AS' '$NODE' '$APP/workstation.mjs'"
    CMD="cd '$WS_HOME' && WS_TOKEN=\"\$(cat '$TOKEN_FILE')\" WS_HOME='$WS_HOME' WS_PORT='$WS_PORT' WS_MODE='$WS_MODE' WS_DENY='${WS_DENY:-}' $RUN"
    if systemd-run --user --unit="$UNIT" --collect -p MemoryMax=2G -p MemorySwapMax=0 -p CPUQuota=150% -p TasksMax=300 -p Restart=on-failure -p RestartSec=10 -p Nice=10 \
         bash -c "$CMD" >/dev/null 2>&1; then echo "started under systemd --user with limits (2G memory, 150% CPU, 300 tasks)"
    else echo "systemd --user unavailable: starting with nohup and ulimits only"; ( ulimit -v 4194304 -u 300; nohup setsid bash -c "$CMD" > "$WS_HOME/out.log" 2>&1 & echo $! > "$WS_HOME/run.pid" ); fi
    sleep 2; call "http://127.0.0.1:$WS_PORT/state" | head -c 160; echo ;;
  stop) systemctl --user stop "$UNIT" 2>/dev/null || true; [ -f "$WS_HOME/run.pid" ] && kill "$(cat "$WS_HOME/run.pid")" 2>/dev/null || true; rm -f "$WS_HOME/run.pid"; echo stopped ;;
  ensure) running || "$0" start ;;
  status) if running; then echo "running"; call "http://127.0.0.1:$WS_PORT/state" | head -c 600; echo; else echo "not running"; fi ;;
  logs) journalctl --user -u "$UNIT" -n 60 --no-pager 2>/dev/null || tail -n 60 "$WS_HOME/out.log" ;;
  freeze) touch "$WS_HOME/STOP"; call -X POST "http://127.0.0.1:$WS_PORT/stop"; echo ;;
  resume) rm -f "$WS_HOME/STOP"; call -X POST "http://127.0.0.1:$WS_PORT/resume"; echo ;;
  *) echo "usage: $0 start|stop|status|ensure|logs|freeze|resume"; exit 2 ;;
esac
