#!/usr/bin/env bash
# Run as the `ops` user on the ops box: checks the setup, schedules the hourly
# autopilot and starts the first run right now in a tmux session.
set -u
REPO="$HOME/work/stuff"
cd "$REPO" || exit 1
echo "== repo"; git status --short | head -5; git log --oneline -1
echo "== claude"; "$HOME/.local/bin/claude" --version
echo "== vpn2 over key login"
ssh -o BatchMode=yes -o ConnectTimeout=10 root@198.13.43.133 \
  'systemctl is-active resident; curl -s localhost:8088/api/stats | head -c 300; echo' || echo "VPN2_SSH_FAILED"
echo "== ntfy topic file"; test -s "$HOME/.ntfy-topic" && echo present || echo MISSING
echo "== schedule"
bash deploy/autopilot-install.sh
if tmux has-session -t autopilot-now 2>/dev/null; then
  echo "autopilot-now already running"
else
  tmux new-session -d -s autopilot-now "bash $REPO/deploy/autopilot.sh"
  echo "started autopilot-now"
fi
sleep 5
tmux ls; crontab -l | grep autopilot
echo LAUNCH_DONE
