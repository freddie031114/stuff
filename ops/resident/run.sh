#!/usr/bin/env bash
# Runs the Resident on THIS (ops) box with no root: systemd --user units, cgroup limits, and a Landlock sandbox that lets the
# process see only its own folders (so the root ssh key to the VPN server, tokens and the repo are invisible to it).
#   ops/resident/run.sh install      writes the user units (once; safe to repeat)
#   ops/resident/run.sh start|stop|restart|status|ensure|logs|url
# Layout (all under ~/resident): app/ (release), app.prev/, data/ (resident.db, self/), backups/, tmp/, bin/, resident.env (mode 600).
set -eu
BASE="${RESIDENT_HOME:-$HOME/resident}"; NODE="${NODE:-$HOME/node/bin/node}"; PORT="${RESIDENT_PORT:-8088}"
REPO="$(cd "$(dirname "$0")/../.." && pwd)"
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"; export DBUS_SESSION_BUS_ADDRESS="${DBUS_SESSION_BUS_ADDRESS:-unix:path=$XDG_RUNTIME_DIR/bus}"
UD="$HOME/.config/systemd/user"
sc() { systemctl --user "$@"; }
LLSYS="--ro /usr --ro /lib --ro /lib64 --ro /bin --ro /sbin --ro /etc --ro /run/systemd/resolve --ro /proc --ro /sys --rw /dev"
install_units() {
  mkdir -p "$UD" "$BASE"/{app,data,backups,tmp,bin}; chmod 700 "$BASE"
  cp "$REPO/ops/workstation/landlock-exec.py" "$BASE/bin/landlock-exec.py"
  cat > "$UD/resident-app.service" <<UNIT
[Unit]
Description=The Resident (ops box, Landlock sandbox)
After=network-online.target
StartLimitIntervalSec=0

[Service]
WorkingDirectory=$BASE/app
EnvironmentFile=$BASE/resident.env
Environment=NODE_ENV=production RESIDENT_ROOT=$BASE/app RESIDENT_DATA_DIR=$BASE/app/data RESIDENT_DB_PATH=$BASE/data/resident.db RESIDENT_SELF_DIR=$BASE/data/self HOST=127.0.0.1 PORT=$PORT NODE_OPTIONS=--max-old-space-size=320 TMPDIR=$BASE/tmp
ExecStart=/usr/bin/python3 $BASE/bin/landlock-exec.py $LLSYS --ro $(dirname "$(dirname "$NODE")") --ro $BASE/app --rw $BASE/data --rw $BASE/tmp --connect 80 --connect 443 --connect 53 --connect 8791 --bind $PORT -- $NODE $BASE/app/server.mjs
Restart=always
RestartSec=10
MemoryMax=450M
CPUQuota=60%
Nice=10
OOMScoreAdjust=500

[Install]
WantedBy=default.target
UNIT
  cat > "$UD/resident-tunnel.service" <<UNIT
[Unit]
Description=Cloudflare quick tunnel for the Resident (ops box)
After=network-online.target resident-app.service
StartLimitIntervalSec=0

[Service]
ExecStart=/usr/bin/python3 $BASE/bin/landlock-exec.py $LLSYS --ro $BASE/bin --connect 443 --connect 7844 --connect 80 --connect 53 --connect $PORT -- $BASE/bin/cloudflared tunnel --no-autoupdate --protocol http2 --url http://127.0.0.1:$PORT
Restart=always
RestartSec=180
MemoryMax=150M
CPUQuota=30%
Nice=10

[Install]
WantedBy=default.target
UNIT
  cp "$REPO/ops/resident/backup.sh" "$BASE/bin/backup.sh"; chmod +x "$BASE/bin/backup.sh"
  cat > "$UD/resident-backup.service" <<UNIT
[Unit]
Description=Nightly backup of the Resident (with a second copy on the other server)

[Service]
Type=oneshot
Environment=RESIDENT_HOME=$BASE
ExecStart=$BASE/bin/backup.sh
UNIT
  cat > "$UD/resident-backup.timer" <<UNIT
[Unit]
Description=Nightly Resident backup

[Timer]
OnCalendar=*-*-* 04:17:00
Persistent=true

[Install]
WantedBy=timers.target
UNIT
  cp "$REPO/ops/resident/health-snapshot.sh" "$BASE/bin/health-snapshot.sh"; chmod +x "$BASE/bin/health-snapshot.sh"
  cat > "$UD/resident-health.service" <<UNIT
[Unit]
Description=Writes the host-side facts the panel Health view shows (no secrets)

[Service]
Type=oneshot
Environment=RESIDENT_HOME=$BASE
ExecStart=$BASE/bin/health-snapshot.sh
UNIT
  cat > "$UD/resident-health.timer" <<UNIT
[Unit]
Description=Resident health snapshot every 5 minutes

[Timer]
OnBootSec=1min
OnUnitActiveSec=5min

[Install]
WantedBy=timers.target
UNIT
  cat > "$UD/resident-boot.service" <<UNIT
[Unit]
Description=After a reboot: bring up the Resident's computer, its tunnel and the address watcher

[Service]
Type=oneshot
RemainAfterExit=yes
ExecStart=$REPO/ops/resident/boot.sh

[Install]
WantedBy=default.target
UNIT
  cat > "$UD/resident-app.socket" <<SOCK
[Unit]
Description=The Resident's listening socket (kept open by systemd while the app restarts, so deploys do not show a 502)
[Socket]
ListenStream=127.0.0.1:$PORT
Backlog=256
[Install]
WantedBy=sockets.target
SOCK
  sc daemon-reload; sc enable resident-boot.service resident-app.service resident-tunnel.service >/dev/null 2>&1 || true; sc enable --now resident-backup.timer >/dev/null 2>&1 || true; sc enable --now resident-health.timer >/dev/null 2>&1 || true; echo "units written to $UD"
}
case "${1:-status}" in
  install) install_units ;;
  start) [ -f "$UD/resident-app.service" ] || install_units; sc enable resident-app resident-tunnel >/dev/null 2>&1 || true; sc start resident-app; sc start resident-tunnel; echo started ;;
  stop) sc stop resident-tunnel resident-app; echo stopped ;;
  restart) sc restart resident-app; echo restarted ;;
  ensure) sc is-active --quiet resident-app || sc start resident-app; sc is-active --quiet resident-tunnel || sc start resident-tunnel ;;
  status) for u in resident-app resident-tunnel; do printf '%s: ' $u; sc is-active $u || true; done; curl -s -m 5 "http://127.0.0.1:$PORT/api/health" || true; echo ;;
  logs) journalctl --user -u "${2:-resident-app}" -n 60 --no-pager ;;
  url) journalctl --user -u resident-tunnel --no-pager -n 300 2>/dev/null | grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' | tail -n1 ;;
  *) echo "usage: $0 install|start|stop|restart|status|ensure|logs [unit]|url"; exit 2 ;;
esac
