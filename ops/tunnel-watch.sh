#!/usr/bin/env bash
# Keeps the public address painless. The free Cloudflare quick tunnel gets a NEW address whenever it restarts.
# Every minute this (run on the ops box):
#   1. asks where the Resident runs for the current address (read-only: tunnel-url.sh over ssh, or the local tunnel's log),
#   2. checks the site really answers there (/api/health),
#   3. on a change: writes it to ~/resident-public-url, updates the "Public address" lines in MORNING_REPORT.md
#      (working tree only, no commit), and sends the owner one ntfy message with the link (topic read from ~/.ntfy-topic, never printed),
#   4. if the address stops answering for 3 checks in a row: restarts ONLY the resident-tunnel service (at most once per 10 minutes) and says so.
# It never touches the VPN, the firewall or sshd.
#   ops/tunnel-watch.sh once | loop | start | stop | status
set -u
HOST="${WS_TUNNEL_HOST:-root@198.13.43.133}"
REPO="$(cd "$(dirname "$0")/.." && pwd)"
STATE="$HOME/.resident-url-state"; CURRENT="$HOME/resident-public-url"; UNIT=resident-urlwatch
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"; export DBUS_SESSION_BUS_ADDRESS="${DBUS_SESSION_BUS_ADDRESS:-unix:path=$XDG_RUNTIME_DIR/bus}"
SSH=(ssh -o BatchMode=yes -o ConnectTimeout=10 "$HOST")
notify() { # title, message, click
  [ -s "$HOME/.ntfy-topic" ] || return 0
  curl -s -m 15 -o /dev/null -H "Title: $1" -H "Click: ${3:-}" -H "Priority: default" -d "$2" "https://ntfy.sh/$(tr -d '[:space:]' < "$HOME/.ntfy-topic")" || true
}
# keep the off-box uptime check (on the other server) pointed at the current address; best effort, a failed copy is retried next minute
publish() { [ -s "$CURRENT" ] || return 0; [ "$(get published)" = "$(cat "$CURRENT")" ] && return 0
  if "${SSH[@]}" 'test -d /root/resident-offsite' 2>/dev/null && scp -q -o BatchMode=yes -o ConnectTimeout=10 "$CURRENT" "$HOST:/root/resident-offsite/public-url" 2>/dev/null; then put published "$(cat "$CURRENT")"; fi; }
get() { sed -n "s/^$1=//p" "$STATE" 2>/dev/null | head -n1; }
put() { { grep -v "^$1=" "$STATE" 2>/dev/null || true; echo "$1=$2"; } > "$STATE.tmp" && mv "$STATE.tmp" "$STATE"; }
healthy() { [ "$(curl -s -m 20 -o /dev/null -w '%{http_code}' "$1/api/health")" = 200 ]; }
update_report() {
  [ -f "$REPO/MORNING_REPORT.md" ] || return 0
  sed -i -E "s#https://[a-z0-9-]+\.trycloudflare\.com#$1#g" "$REPO/MORNING_REPORT.md"
}
# Where does the Resident live? If ~/resident/ACTIVE exists it runs on THIS box (see ops/resident/run.sh), otherwise on the other server.
local_mode() { [ -f "$HOME/resident/ACTIVE" ]; }
geturl() { if local_mode; then "$REPO/ops/resident/run.sh" url 2>/dev/null; else "${SSH[@]}" /opt/resident/bin/tunnel-url.sh 2>/dev/null; fi; }
restart_tunnel() { if local_mode; then XDG_RUNTIME_DIR="$XDG_RUNTIME_DIR" systemctl --user restart resident-tunnel >/dev/null 2>&1 || true; else "${SSH[@]}" systemctl restart resident-tunnel >/dev/null 2>&1 || true; fi; }
once() {
  url="$(geturl | tr -d '[:space:]')"
  case "$url" in https://*.trycloudflare.com) ;; *) return 0 ;; esac
  known="$(cat "$CURRENT" 2>/dev/null || true)"
  if [ "$url" != "$known" ]; then
    ok=no; for _ in 1 2 3 4 5 6 7 8 9; do if healthy "$url"; then ok=yes; break; fi; sleep 10; done
    echo "$url" > "$CURRENT"; update_report "$url"; put fails 0
    if [ "$ok" = yes ]; then notify "The Resident has a new address" "The public link changed. Tap to open it: $url" "$url"
    else notify "The Resident has a new address (not answering yet)" "New link $url did not answer yet; I will keep checking and restart the tunnel if needed." "$url"; fi
    publish; echo "$(date -Is) address changed to $url (healthy: $ok)"; return 0
  fi
  if healthy "$url"; then put fails 0; publish; return 0; fi
  f=$(( $(get fails) + 1 )); put fails "$f"
  if [ "$f" -ge 3 ]; then
    last="$(get restarted)"; now="$(date +%s)"
    if [ -z "$last" ] || [ $(( now - last )) -ge 600 ]; then
      restart_tunnel
      put restarted "$now"; put fails 0
      notify "Restarted the Resident's tunnel" "The public link stopped answering, so I restarted the tunnel. A new link follows if it changed." "$url"
      echo "$(date -Is) tunnel restarted (link not answering)"
    fi
  fi
}
up() { systemctl --user is-active --quiet "$UNIT" 2>/dev/null; }
case "${1:-once}" in
  once) once ;;
  loop) while true; do once; sleep 60; done ;;
  start) up && { echo "watcher already running"; exit 0; }
    systemd-run --user --unit="$UNIT" --collect -p Restart=always -p RestartSec=30 -p MemoryMax=64M bash "$REPO/ops/tunnel-watch.sh" loop >/dev/null && echo "watcher started" ;;
  stop) systemctl --user stop "$UNIT" 2>/dev/null; echo "watcher stopped" ;;
  ensure) up || "$0" start ;;
  status) up && echo "watcher running" || echo "watcher not running"; echo "current: $(cat "$CURRENT" 2>/dev/null)"; ;;
  *) echo "usage: $0 once|loop|start|stop|ensure|status"; exit 2 ;;
esac
