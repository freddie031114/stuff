#!/usr/bin/env bash
# Removes the Resident's service. Your VPN and everything else are left alone.
#   uninstall.sh           remove the service and timer, keep /opt/resident (your data) and the swap file
#   uninstall.sh --purge   also delete /opt/resident (asks first unless --yes)
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run as root."; exit 1; }
systemctl disable --now resident.service resident-backup.timer 2>/dev/null || true
rm -f /etc/systemd/system/resident.service /etc/systemd/system/resident-backup.service /etc/systemd/system/resident-backup.timer /etc/sysctl.d/99-resident.conf
systemctl daemon-reload
echo "Service removed."
if [ "${1:-}" = "--purge" ]; then
  if [ "${2:-}" != "--yes" ]; then read -r -p "Delete ALL of /opt/resident, including the database and backups? Type DELETE: " a; [ "$a" = DELETE ] || { echo "Kept."; exit 0; }; fi
  rm -rf /opt/resident /etc/resident; userdel resident 2>/dev/null || true
  echo "Everything removed. The 2 GB swap file (/swapfile) was left in place; remove it yourself if you want (swapoff /swapfile; rm /swapfile; delete its line in /etc/fstab)."
else echo "Your data is still in /opt/resident. Use --purge to delete it."; fi
