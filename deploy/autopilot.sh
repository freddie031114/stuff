#!/usr/bin/env bash
# Runs one headless Claude Code work session on the ops box, then exits.
# Cron calls this every hour. If usage is used up, the run ends fast and the
# next hour tries again, so work resumes by itself after the usage limit resets.
#   Stop everything:  touch ~/autopilot/STOP     Resume:  rm ~/autopilot/STOP
set -u
HOME_DIR="${HOME:-/home/ops}"
STATE="$HOME_DIR/autopilot"
REPO="$HOME_DIR/work/stuff"
BRANCH="claude/new-session-gpxl57"
MAX_REAL_RUNS_PER_DAY="${MAX_REAL_RUNS_PER_DAY:-8}"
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
# Make sure the per-minute inbox watcher (messages from the overseer) is scheduled. Idempotent.
[ -x "$REPO/deploy/inbox-install.sh" ] && "$REPO/deploy/inbox-install.sh" >/dev/null 2>&1 || true
exec 9>"$STATE/lock"
flock -n 9 || exit 0 # a run is already going

day="$(date +%F)"
count_file="$STATE/runs-$day"
count="$(cat "$count_file" 2>/dev/null || echo 0)"
[ "$count" -ge "$MAX_REAL_RUNS_PER_DAY" ] && exit 0

cd "$REPO" || exit 1
# Someone (another Claude session or a person) edited the repo in the last 10 minutes: don't collide.
if [ -n "$(find "$REPO" \( -path "$REPO/.git" -o -name node_modules \) -prune -o -type f -mmin -10 -print -quit 2>/dev/null)" ]; then
  exit 0
fi
# Merge anything new from GitHub; if it conflicts, back out and carry on with local work.
if ! git pull --no-rebase --no-edit origin "$BRANCH" >/dev/null 2>&1; then
  git merge --abort >/dev/null 2>&1 || true
fi
[ -f deploy/autopilot-prompt.md ] || exit 1

log="$STATE/logs/run-$(date +%Y%m%d-%H%M%S).log"
start="$(date +%s)"
timeout 5h claude -p "$(cat deploy/autopilot-prompt.md)" \
  --model "$MODEL" --effort "$EFFORT" \
  --dangerously-skip-permissions >"$log" 2>&1
end="$(date +%s)"
summarize_and_notify "hourly work session" "$start" "$end"

# A run shorter than 3 minutes almost certainly hit the usage limit: don't count it.
if [ $((end - start)) -ge 180 ]; then
  echo $((count + 1)) >"$count_file"
fi
find "$STATE/logs" -name 'run-*.log' -mtime +7 -delete 2>/dev/null
exit 0
