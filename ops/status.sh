#!/usr/bin/env bash
# One-screen health of everything the Resident needs, for the owner or the overseer (read-only, prints no secrets).
#   ops/status.sh
export PATH="$HOME/node/bin:$PATH"; export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"; export DBUS_SESSION_BUS_ADDRESS="${DBUS_SESSION_BUS_ADDRESS:-unix:path=$XDG_RUNTIME_DIR/bus}"
HOST="${WS_TUNNEL_HOST:-root@198.13.43.133}"; BASE="$HOME/resident"
if [ -f "$BASE/ACTIVE" ]; then WHERE="this box (ops)"; API="http://127.0.0.1:8088"; else WHERE="the other server (vpn2)"; API=""; fi
echo "The Resident lives on: $WHERE"
get() { if [ -n "$API" ]; then curl -s -m 8 "$API$1"; else ssh -o BatchMode=yes -o ConnectTimeout=10 "$HOST" "curl -s -m 8 localhost:8088$1"; fi; }
echo "Public address: $(cat ~/resident-public-url 2>/dev/null)  ->  HTTP $(curl -s -m 10 -o /dev/null -w '%{http_code}' "$(cat ~/resident-public-url 2>/dev/null)/api/health")"
get /api/stats | python3 -c "
import sys,json
d=json.load(sys.stdin);l=d['llm']
print('Mind: %s live=%s resting=%s calls today=%s cost today=\$%s of \$%s' % (l['provider'],l['live'],l['resting'],l['callsToday'],l['costTodayUsd'],l['budgetUsd']))
print('Memory: %s episodes, %s beliefs, %s journal entries' % (d['memory']['episodes'],d['memory']['beliefs'],d['memory']['journal']))
print('Brains: '+', '.join('%s=%s(%s calls,%s errors)' % (m['model'].replace('gemini-','g-').replace('-it',''),m['state'],m['callsToday'],m['errorsToday']) for m in d['brains']['models']))
" 2>/dev/null || echo "Mind: could not read /api/stats"
get /api/computer | python3 -c "
import sys,json
d=json.load(sys.stdin);print('Computer: mode=%s reachable=%s frozen=%s actions today=%s' % (d.get('mode'),d.get('reachable'),d.get('stopped'),d.get('actionsToday')))" 2>/dev/null || echo "Computer: unknown"
for u in resident-app resident-tunnel resident-workstation resident-workstation-tunnel resident-urlwatch; do printf '  %-30s %s\n' "$u" "$(systemctl --user is-active $u 2>/dev/null)"; done
ls -1t "$BASE"/backups/resident-*.db.gz 2>/dev/null | head -1 | sed 's/^/Last backup here: /'
ssh -o BatchMode=yes -o ConnectTimeout=10 "$HOST" 'echo "Other server: resident=$(systemctl is-active resident) tunnel=$(systemctl is-active resident-tunnel); VPN-side listeners: $(ss -ltnH | wc -l); newest offsite copy: $(ls -1t /root/resident-offsite/resident-*.db.gz 2>/dev/null | head -1)"' 2>/dev/null
df -h / | tail -1 | awk '{print "Disk here: "$4" free ("$5" used)"}'
