#!/usr/bin/env bash
# OFF-BOX uptime check. Runs on the OTHER server (vpn2) every 2 minutes, so it still works when the ops box (where the Resident lives) is down.
# It reads the public address that the ops box keeps up to date in $DIR/public-url, asks /api/health, and sends ONE ntfy message when the
# address has failed for 10 minutes in a row, and one more when it answers again. It sends nothing else and touches nothing else.
# It also checks that the offsite backup copy in $DIR is fresh: if the newest resident-*.db.gz is older than 26 h (BACKUP_MAX_HOURS) you get one
# ntfy (repeated at most once a day) and one more when a fresh copy appears.
# The ntfy topic is read from $ENVFILE (RESIDENT_NTFY_TOPIC) at run time; it is never printed or stored in git.
set -u
DIR="${UPTIME_DIR:-/root/resident-offsite}"; ENVFILE="${UPTIME_ENV:-/etc/resident/resident.env}"
STATE="$DIR/.uptime-state"; LIMIT="${UPTIME_LIMIT_SECONDS:-600}"; NTFY="${UPTIME_NTFY_SERVER:-https://ntfy.sh}"
URL="$(tr -d '[:space:]' < "$DIR/public-url" 2>/dev/null || true)"
[ -n "$URL" ] || exit 0
now="$(date +%s)"; first_fail=""; alerted=""
[ -f "$STATE" ] && { first_fail="$(sed -n 's/^first_fail=//p' "$STATE")"; alerted="$(sed -n 's/^alerted=//p' "$STATE")"; }
topic="$(sed -n 's/^RESIDENT_NTFY_TOPIC=//p' "$ENVFILE" 2>/dev/null | head -1 | tr -d "\"' \r")"
send() { [ -n "$topic" ] || return 0; curl -s -m 15 -o /dev/null -H "Title: $1" -H "Click: $URL" -H "Priority: ${3:-high}" -d "$2" "$NTFY/$topic" || true; }
# ---- offsite backup freshness (independent of the health check below)
BSTATE="$DIR/.backup-alert"; MAXH="${BACKUP_MAX_HOURS:-26}"
newest="$(ls -1t "$DIR"/resident-2*.db.gz 2>/dev/null | head -1)"; age_h=""
[ -n "$newest" ] && age_h=$(( (now - $(stat -c %Y "$newest")) / 3600 ))
if [ -z "$newest" ] || [ "${age_h:-999}" -ge "$MAXH" ]; then
  last="$(cat "$BSTATE" 2>/dev/null || echo 0)"
  if [ $(( now - last )) -ge 86400 ]; then
    send "Offsite backup is old" "The newest offsite copy of the Resident is ${age_h:-many} hours old (limit $MAXH). The nightly backup on the ops box may have stopped: check ops/status.sh and resident-backup.timer." high
    echo "$now" > "$BSTATE"
  fi
elif [ -f "$BSTATE" ]; then send "Offsite backup is fresh again" "The newest offsite copy is ${age_h:-0} hours old." default; rm -f "$BSTATE"; fi
code="$(curl -s -m 20 -o /dev/null -w '%{http_code}' "$URL/api/health" 2>/dev/null || true)"
if [ "$code" = 200 ]; then
  [ -n "$alerted" ] && send "The Resident is back" "The public address answers again: $URL" default
  rm -f "$STATE"; exit 0
fi
[ -n "$first_fail" ] || first_fail="$now"
if [ -z "$alerted" ] && [ $(( now - first_fail )) -ge "$LIMIT" ]; then
  send "The Resident is not answering" "The public address has failed for $(( (now - first_fail) / 60 )) minutes (last answer: HTTP ${code:-none}). The ops box or its tunnel may be down. Try ops/status.sh, then the rollback steps at the top of MORNING_REPORT.md." high
  alerted=1
fi
printf 'first_fail=%s\nalerted=%s\n' "$first_fail" "$alerted" > "$STATE"
