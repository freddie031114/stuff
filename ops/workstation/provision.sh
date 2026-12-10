#!/usr/bin/env bash
# One-time (safe to re-run): gives the Resident the address and secret of its workstation. Run on the ops box.
# Appends RESIDENT_WORKSTATION_URL / RESIDENT_WORKSTATION_TOKEN to the server's /etc/resident/resident.env (backup first, mode 600),
# sending the token over stdin so it never shows in a command line, log or chat. Does nothing if both lines already exist.
set -eu
HOST="${WS_TUNNEL_HOST:-root@198.13.43.133}"; WS_HOME="${WS_HOME:-$HOME/workstation}"; PORT="${WS_PORT:-8791}"
TOKEN_FILE="${WS_TOKEN_FILE:-$HOME/.resident-ws-token}"
[ -s "$TOKEN_FILE" ] || { echo "no token yet: run ops/workstation/run.sh start first" >&2; exit 1; }
{ printf 'RESIDENT_WORKSTATION_URL=http://127.0.0.1:%s\nRESIDENT_WORKSTATION_TOKEN=' "$PORT"; cat "$TOKEN_FILE"; printf '\n'; } | ssh -o BatchMode=yes "$HOST" '
set -eu; F=/etc/resident/resident.env; umask 077; cat > /root/.ws-lines
if grep -q "^RESIDENT_WORKSTATION_TOKEN=" "$F"; then
  if grep -q "^RESIDENT_WORKSTATION_TOKEN=$(sed -n "s/^RESIDENT_WORKSTATION_TOKEN=//p" /root/.ws-lines)\$" "$F"; then echo "already configured"; rm -f /root/.ws-lines; exit 0; fi
  echo "a different workstation token is already set: edit it by hand" >&2; rm -f /root/.ws-lines; exit 1
fi
cp -p "$F" "$F.bak-ws-$(date +%s)"; cat /root/.ws-lines >> "$F"; chmod 600 "$F"; rm -f /root/.ws-lines; echo "workstation lines added (restart the resident service to use them)"'
