#!/usr/bin/env bash
# Writes a small read-only JSON of host-side facts (backup age, disk, services, cron/watcher) into the Resident's data folder,
# so the app (which is sandboxed and cannot look at the host) can show them on the panel Health view. Holds no secrets.
# Run every 5 minutes by resident-health.timer (installed by `ops/resident/run.sh install`).
#   ops/resident/health-snapshot.sh
set -u
BASE="${RESIDENT_HOME:-$HOME/resident}"; WS="${WS_HOME:-$HOME/workstation}"
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"; export DBUS_SESSION_BUS_ADDRESS="${DBUS_SESSION_BUS_ADDRESS:-unix:path=$XDG_RUNTIME_DIR/bus}"
OUT="$BASE/data/host-health.json"; TMP="$OUT.tmp.$$"
newest() { ls -1t $1 2>/dev/null | head -1; }
age() { [ -n "${1:-}" ] && [ -e "$1" ] && echo $(( $(date +%s) - $(stat -c %Y "$1") )) || echo null; }
svc() { systemctl --user is-active "$1" 2>/dev/null || echo inactive; }
BK=$(newest "$BASE/backups/resident-2*.db.gz")
DISK=$(df --output=pcent,avail "$BASE" 2>/dev/null | tail -1)
USED=$(echo "$DISK" | awk '{gsub("%","",$1); print $1+0}'); FREE=$(echo "$DISK" | awk '{print $2*1024}')
CRON=$(crontab -l 2>/dev/null | grep -c 'inbox-watch.sh'); AP=$(crontab -l 2>/dev/null | grep -c 'autopilot.sh')
LASTRUN=$(newest "$HOME/autopilot/logs/run-*.log")
STOP=false; [ -e "$HOME/autopilot/STOP" ] && STOP=true
WSFROZEN=false; [ -e "$WS/STOP" ] && WSFROZEN=true
# the offsite copy: backup.sh touches data/offsite-ok after a successful push to the other server; its age is shown here
python3 - "$TMP" <<PY
import json,sys,time
d={"at":int(time.time()*1000),"diskUsedPct":$USED,"diskFreeBytes":$FREE,
 "backup":{"newest":"$(basename "${BK:-none}")","ageSeconds":$(age "$BK"),"offsiteAgeSeconds":$(age "$BASE/data/offsite-ok")},
 "services":{"app":"$(svc resident-app)","tunnel":"$(svc resident-tunnel)","computer":"$(svc resident-workstation)","computerTunnel":"$(svc resident-workstation-tunnel)","addressWatch":"$(svc resident-urlwatch)","backupTimer":"$(svc resident-backup.timer)"},
 "watcher":{"inboxCron":$CRON>0,"autopilotCron":$AP>0,"stopFileSet":$( [ "$STOP" = true ] && echo True || echo False ),"lastRunLogAgeSeconds":$(age "$LASTRUN")},
 "computerFrozen":$( [ "$WSFROZEN" = true ] && echo True || echo False )}
open(sys.argv[1],"w").write(json.dumps(d))
PY
mv -f "$TMP" "$OUT"
