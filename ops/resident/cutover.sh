#!/usr/bin/env bash
# The final step of the migration: make THIS box the home of the Resident and stop (not delete) the old copy on the other server.
# Run only after the trial copy here has been healthy for 30+ minutes. Reversible: see "ROLLBACK" printed at the end.
#   ops/resident/cutover.sh --yes
# Order: stop the old copy -> take a FINAL backup from it -> restore here -> start here with the full settings (alerts, push, computer)
#        -> new public address (the URL watcher announces it by ntfy) -> check. Nothing on the old server except its two Resident
#        services is touched: not the VPN, firewall, sshd or root password.
set -eu
[ "${1:-}" = "--yes" ] || { echo "this stops the Resident on the other server; run with --yes"; exit 1; }
BASE="$HOME/resident"; HOST="${WS_TUNNEL_HOST:-root@198.13.43.133}"; REPO="$(cd "$(dirname "$0")/../.." && pwd)"; export PATH="$HOME/node/bin:$PATH"
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"; export DBUS_SESSION_BUS_ADDRESS="${DBUS_SESSION_BUS_ADDRESS:-unix:path=$XDG_RUNTIME_DIR/bus}"
SSH=(ssh -o BatchMode=yes -o ConnectTimeout=15 "$HOST")
[ "$(curl -s -m 5 -o /dev/null -w '%{http_code}' http://127.0.0.1:8088/api/health)" = 200 ] || { echo "the trial copy here is not healthy"; exit 1; }
echo "==> 1. stop the old copy (stop and disable, nothing deleted)"; "${SSH[@]}" 'systemctl disable --now resident resident-tunnel' >/dev/null 2>&1
echo "==> 2. final backup from the old copy"; "${SSH[@]}" '/opt/resident/bin/backup.sh >/dev/null && ls -1t /opt/resident/backups/resident-*.db.gz | head -1 && ls -1t /opt/resident/backups/self-*.tgz | head -1' > /tmp/cut.$$
DBF=$(sed -n 1p /tmp/cut.$$); SF=$(sed -n 2p /tmp/cut.$$); rm -f /tmp/cut.$$; mkdir -p "$BASE/backups"; scp -q -o BatchMode=yes "$HOST:$DBF" "$HOST:$SF" "$BASE/backups/"
echo "==> 3. restore here"; systemctl --user stop resident-app; mkdir -p "$BASE/data.before-cutover"; cp -a "$BASE/data/." "$BASE/data.before-cutover/"
rm -rf "$BASE/data/resident.db"* "$BASE/data/self"; gunzip -c "$BASE/backups/$(basename "$DBF")" > "$BASE/data/resident.db"; tar -xzf "$BASE/backups/$(basename "$SF")" -C "$BASE/data"
echo "==> 4. full settings (alerts, push, the computer) and start"; cp "$BASE/resident.env" "$BASE/resident.env.trial"; cp "$BASE/resident.env.full" "$BASE/resident.env"; chmod 600 "$BASE/resident.env"
touch "$BASE/ACTIVE"; systemctl --user start resident-app
for i in $(seq 1 30); do sleep 2; [ "$(curl -s -m 4 -o /dev/null -w '%{http_code}' http://127.0.0.1:8088/api/health)" = 200 ] && break; done
curl -s http://127.0.0.1:8088/api/stats | python3 -c "import sys,json;d=json.load(sys.stdin);print('   here now: episodes',d['memory']['episodes'],'beliefs',d['memory']['beliefs'],'provider',d['llm']['provider'],'resting',d['llm']['resting'])"
echo "==> 5. public address (the trial tunnel keeps its address if it already answers; restarting needlessly risks Cloudflare rate limits)"
U0="$("$REPO/ops/resident/run.sh" url)"; if [ -z "$U0" ] || [ "$(curl -s -m 8 -o /dev/null -w '%{http_code}' "$U0/api/health")" != 200 ]; then systemctl --user restart resident-tunnel; fi
for i in $(seq 1 40); do sleep 5; U="$("$REPO/ops/resident/run.sh" url)"; [ -n "$U" ] && [ "$(curl -s -m 8 -o /dev/null -w '%{http_code}' "$U/api/health")" = 200 ] && break; U=""; done
[ -n "${U:-}" ] && echo "   new address: $U" || echo "   !! the tunnel has no address yet (Cloudflare may be rate limiting; the watcher keeps trying and will announce it)"
echo "==> 6. the old reverse tunnel for the computer is no longer needed"; "$REPO/ops/workstation/tunnel.sh" stop || true
echo; echo "ROLLBACK (puts the old copy back): systemctl --user stop resident-app resident-tunnel; rm ~/resident/ACTIVE;"
echo "  ssh $HOST 'systemctl enable --now resident resident-tunnel'; ops/workstation/tunnel.sh start"
