#!/usr/bin/env bash
# Lets the Resident (on its server) reach the workstation (on this machine) WITHOUT opening any port to the internet:
# a reverse ssh tunnel binds 127.0.0.1:8791 on the server and points back here. Only the server's own loopback can use it,
# and every call still needs the secret token. It changes nothing about the server's sshd, firewall or VPN.
#   ops/workstation/tunnel.sh start|stop|status|ensure
set -eu
HOST="${WS_TUNNEL_HOST:-root@198.13.43.133}"; PORT="${WS_PORT:-8791}"; UNIT=resident-workstation-tunnel
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"; export DBUS_SESSION_BUS_ADDRESS="${DBUS_SESSION_BUS_ADDRESS:-unix:path=$XDG_RUNTIME_DIR/bus}"
up() { systemctl --user is-active --quiet "$UNIT" 2>/dev/null; }
case "${1:-status}" in
  start) up && { echo "tunnel already up"; exit 0; }
    systemd-run --user --unit="$UNIT" --collect -p Restart=always -p RestartSec=15 -p MemoryMax=64M \
      ssh -N -o BatchMode=yes -o ExitOnForwardFailure=yes -o ServerAliveInterval=20 -o ServerAliveCountMax=3 -o StrictHostKeyChecking=yes -R "127.0.0.1:$PORT:127.0.0.1:$PORT" "$HOST" >/dev/null
    echo "tunnel started" ;;
  stop) systemctl --user stop "$UNIT" 2>/dev/null || true; echo "tunnel stopped" ;;
  ensure) up || "$0" start ;;
  status) if up; then echo "tunnel up"; ssh -o BatchMode=yes -o ConnectTimeout=10 "$HOST" "curl -s -m 5 -o /dev/null -w 'server sees workstation: HTTP %{http_code}\n' http://127.0.0.1:$PORT/state" || true; else echo "tunnel down"; fi ;;
  *) echo "usage: $0 start|stop|status|ensure"; exit 2 ;;
esac
