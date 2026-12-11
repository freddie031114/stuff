#!/usr/bin/env bash
# Idempotent. Run as the `ops` user on the ops box: schedules deploy/inbox-watch.sh every minute.
set -eu
REPO="$HOME/work/stuff"
chmod +x "$REPO/deploy/inbox-watch.sh"
mkdir -p "$HOME/autopilot"
line="* * * * * $REPO/deploy/inbox-watch.sh"
if crontab -l 2>/dev/null | grep -qxF "$line"; then
  echo "inbox watcher already installed"
  exit 0
fi
( crontab -l 2>/dev/null | grep -vF "deploy/inbox-watch.sh" || true; echo "$line" ) | crontab -
echo "Installed inbox watcher (every minute). Stop: touch ~/autopilot/STOP"
