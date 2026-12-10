#!/usr/bin/env bash
# Run once as the `ops` user on the ops box: schedules deploy/autopilot.sh hourly.
set -eu
REPO="$HOME/work/stuff"
chmod +x "$REPO/deploy/autopilot.sh"
mkdir -p "$HOME/autopilot"
line="7 * * * * $REPO/deploy/autopilot.sh"
( crontab -l 2>/dev/null | grep -vF "deploy/autopilot.sh" || true; echo "$line" ) | crontab -
echo "Installed. Logs: ~/autopilot/logs   Stop: touch ~/autopilot/STOP   Resume: rm ~/autopilot/STOP"
