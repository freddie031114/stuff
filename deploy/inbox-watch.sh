#!/usr/bin/env bash
# Message channel from the overseer (a Claude session in the cloud) to the engineer on the ops box.
# Cron runs this every minute. It does one cheap `git fetch`; only when deploy/INBOX.md on GitHub has
# changed since the last message it handled does it start a headless work session that reads the message.
# The engineer answers by appending to deploy/OUTBOX.md and pushing.
#   Stop everything:  touch ~/autopilot/STOP     Resume:  rm ~/autopilot/STOP
set -u
HOME_DIR="${HOME:-/home/ops}"
STATE="$HOME_DIR/autopilot"
REPO="$HOME_DIR/work/stuff"
BRANCH="claude/new-session-gpxl57"
MAX_PER_DAY="${INBOX_MAX_PER_DAY:-16}"
MODEL="${AUTOPILOT_MODEL:-claude-sonnet-5-5}"
EFFORT="${AUTOPILOT_EFFORT:-high}"
export PATH="$HOME_DIR/.local/bin:/usr/local/bin:/usr/bin:/bin"

# Tell the owner by ntfy what this work session produced (commit subjects since it started). Skipped for runs under 3 minutes.
summarize_and_notify() { # $1=label $2=start epoch $3=end epoch
  [ $(($3 - $2)) -ge 180 ] || return 0
  subjects="$(git -C "$REPO" log --since="@$2" --format='- %s' 2>/dev/null | head -8)"
  [ -n "$subjects" ] || subjects="(no new commits)"
  "$REPO/deploy/notify-owner.sh" "Engineer finished: $1" "$subjects" "https://github.com/freddie031114/stuff/commits/$BRANCH" || true
}

mkdir -p "$STATE/logs"
[ -e "$STATE/STOP" ] && exit 0
cd "$REPO" || exit 1

# Back off for a while after a run that ended fast (usage limit used up).
retry_after="$(cat "$STATE/inbox.retry-after" 2>/dev/null || echo 0)"
[ "$(date +%s)" -lt "$retry_after" ] && exit 0

git fetch -q origin "$BRANCH" >/dev/null 2>&1 || exit 0
want="$(git show FETCH_HEAD:deploy/INBOX.md 2>/dev/null | sha256sum | cut -d' ' -f1)"
[ -n "$want" ] || exit 0
seen="$(cat "$STATE/inbox.seen" 2>/dev/null || echo none)"
[ "$want" = "$seen" ] && exit 0

# Only messages from the overseer's Claude session may start an unattended run: the newest commit that changed INBOX.md must carry a
# `Claude-Session:` trailer. Anything else (a stray edit by someone else) is remembered as seen and ignored, and logged.
if ! git log -1 --format=%B FETCH_HEAD -- deploy/INBOX.md 2>/dev/null | grep -q '^Claude-Session: https\?://'; then
  echo "$want" >"$STATE/inbox.seen"
  echo "$(date -u +%FT%TZ) ignored INBOX.md change: newest commit has no Claude-Session trailer ($(git log -1 --format='%h %an' FETCH_HEAD -- deploy/INBOX.md))" >>"$STATE/logs/inbox-ignored.log"
  exit 0
fi

exec 9>"$STATE/lock"
flock -n 9 || exit 0 # a work session is already going; try again next minute

day="$(date +%F)"
count_file="$STATE/inbox-runs-$day"
count="$(cat "$count_file" 2>/dev/null || echo 0)"
[ "$count" -ge "$MAX_PER_DAY" ] && exit 0

if ! git pull --no-rebase --no-edit origin "$BRANCH" >/dev/null 2>&1; then
  git merge --abort >/dev/null 2>&1 || true
fi
[ -f deploy/autopilot-prompt.md ] && [ -f deploy/INBOX.md ] || exit 1
sha256sum deploy/INBOX.md | cut -d' ' -f1 >"$STATE/inbox.seen"

prompt="$(cat deploy/autopilot-prompt.md)

=== MESSAGE FROM THE OVERSEER (this run was started because deploy/INBOX.md changed) ===
$(cat deploy/INBOX.md)
=== END OF MESSAGE ===
Do what the NEWEST message in INBOX.md asks first, before the normal work order. Then append a short dated
reply (what you did, what you could not do, anything you need) to deploy/OUTBOX.md, commit and push it.
Never edit deploy/INBOX.md yourself. After replying, carry on with the normal work order until you are done."

log="$STATE/logs/inbox-$(date +%Y%m%d-%H%M%S).log"
start="$(date +%s)"
timeout 3h claude -p "$prompt" \
  --model "$MODEL" --effort "$EFFORT" \
  --dangerously-skip-permissions >"$log" 2>&1
end="$(date +%s)"
summarize_and_notify "your message" "$start" "$end"

echo $((count + 1)) >"$count_file"
# Only a log that says the usage limit was hit (a tiny log) means "try again later". A quick, normal run is a normal run.
if [ "$(wc -c <"$log")" -lt 400 ] && grep -qiE "limit|resets" "$log"; then
  rm -f "$STATE/inbox.seen"
  echo $((end + 1800)) >"$STATE/inbox.retry-after"
fi

# Bounce: after a normal builder run, a reviewer run checks the work and writes the next INBOX message, which starts the builder again
# (the next minute's check). Off switch: touch ~/autopilot/REVIEW_OFF. Capped per day, shares the lock and the STOP switch.
rcount_file="$STATE/review-runs-$day"
rcount="$(cat "$rcount_file" 2>/dev/null || echo 0)"
if [ ! -e "$STATE/inbox.retry-after" ] || [ "$(date +%s)" -ge "$(cat "$STATE/inbox.retry-after" 2>/dev/null || echo 0)" ]; then
  if [ ! -e "$STATE/REVIEW_OFF" ] && [ ! -e "$STATE/STOP" ] && [ "$rcount" -lt "${REVIEW_MAX_PER_DAY:-6}" ] && [ -f deploy/reviewer-prompt.md ] && [ $((end - start)) -ge 120 ]; then
    git pull --no-rebase --no-edit origin "$BRANCH" >/dev/null 2>&1 || git merge --abort >/dev/null 2>&1 || true
    rlog="$STATE/logs/review-$(date +%Y%m%d-%H%M%S).log"
    rstart="$(date +%s)"
    timeout 90m claude -p "$(cat deploy/reviewer-prompt.md)" --model "$MODEL" --effort "$EFFORT" \
      --dangerously-skip-permissions >"$rlog" 2>&1
    rend="$(date +%s)"
    echo $((rcount + 1)) >"$rcount_file"
    if [ "$(wc -c <"$rlog")" -lt 400 ] && grep -qiE "limit|resets" "$rlog"; then
      echo $((rend + 1800)) >"$STATE/inbox.retry-after"
    fi
    "$REPO/deploy/notify-owner.sh" "Reviewer finished" "$(git -C "$REPO" log -1 --format=%s -- deploy/INBOX.md 2>/dev/null)" "https://github.com/freddie031114/stuff/blob/$BRANCH/deploy/REVIEW_LOG.md" || true
  fi
fi
find "$STATE/logs" -name 'inbox-*.log' -mtime +7 -delete 2>/dev/null
find "$STATE/logs" -name 'review-*.log' -mtime +7 -delete 2>/dev/null
exit 0
