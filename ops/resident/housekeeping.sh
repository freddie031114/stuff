#!/usr/bin/env bash
# Keeps disk and logs from growing without limit. Run nightly by backup.sh; safe to run by hand. Deletes only old scratch/log files,
# never the database, backups' newest copies, the app or anything in the workspace the Resident created on purpose.
#   ops/resident/housekeeping.sh [--dry]
set -u
BASE="${RESIDENT_HOME:-$HOME/resident}"; WS="${WS_HOME:-$HOME/workstation}"
DRY=0; [ "${1:-}" = --dry ] && DRY=1
act() { if [ "$DRY" = 1 ]; then echo "would remove: $*"; else rm -rf -- "$@"; echo "removed: $*"; fi; }
prune() { # dir, days, name pattern
  [ -d "$1" ] || return 0
  find "$1" -maxdepth 2 -type f -name "$3" -mtime "+$2" 2>/dev/null | while read -r f; do act "$f"; done
}
prune "$WS/log" 30 'actions-*.jsonl'        # computer action log: 30 days
prune "$WS/tmp" 2 '*'                       # screenshots and scratch pages: 2 days
prune "$BASE/tmp" 2 '*'
[ -d "$BASE/app.failed" ] && [ -n "$(find "$BASE/app.failed" -maxdepth 0 -mtime +3 2>/dev/null)" ] && act "$BASE/app.failed"
[ -d "$BASE/data.before-cutover" ] && [ -n "$(find "$BASE/data.before-cutover" -maxdepth 0 -mtime +14 2>/dev/null)" ] && act "$BASE/data.before-cutover"
# the user journal is capped by size (systemd keeps ~10% of disk by default; trim to 100 MB)
[ "$DRY" = 0 ] && journalctl --user --vacuum-size=100M >/dev/null 2>&1 || true
# the SQLite write-ahead log can stay large after a busy spell: ask it to fold back in (harmless if the app is mid-write)
if [ "$DRY" = 0 ] && [ -f "$BASE/data/resident.db-wal" ] && [ "$(stat -c %s "$BASE/data/resident.db-wal")" -gt 67108864 ]; then
  ( cd "$BASE/app" 2>/dev/null && PATH="$HOME/node/bin:$PATH" node -e 'const D=require("better-sqlite3");const d=new D(process.argv[1]);d.pragma("busy_timeout=5000");console.log("wal checkpoint",JSON.stringify(d.pragma("wal_checkpoint(TRUNCATE)")));d.close()' "$BASE/data/resident.db" ) || true
fi
# warn when the disk is getting full (ntfy, using the topic file; the message holds no secrets)
used=$(df --output=pcent "$BASE" 2>/dev/null | tail -1 | tr -dc 0-9)
if [ "${used:-0}" -ge 85 ] && [ -s "$HOME/.ntfy-topic" ] && [ "$DRY" = 0 ]; then
  curl -s -m 15 -o /dev/null -H "Title: The ops box disk is ${used}% full" -d "The Resident lives here. Check ops/status.sh." "https://ntfy.sh/$(tr -d '[:space:]' < "$HOME/.ntfy-topic")" || true
fi
echo "housekeeping done (disk ${used:-?}% used)"
