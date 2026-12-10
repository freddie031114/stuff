#!/usr/bin/env bash
# Stops the Resident (and only the Resident) right now. Everything it has done stays saved.
#   emergency-stop.sh            stop it and keep it stopped across reboots
#   emergency-stop.sh --resume   start it again
set -euo pipefail
if [ "${1:-}" = "--resume" ]; then systemctl enable --now resident.service resident-backup.timer; echo "Resident started."; exit 0; fi
systemctl disable --now resident.service
systemctl stop resident-backup.timer 2>/dev/null || true
echo "The Resident is stopped and will stay stopped after a reboot."
echo "Nothing else on this machine (including your VPN) was touched. To start it again: $0 --resume"
