#!/usr/bin/env bash
# Installs the off-box uptime check on the other server (vpn2) as a small systemd timer (every 2 minutes). Adds two unit files and
# one script under /root/resident-offsite; does not touch the VPN, the firewall, sshd or the old Resident copy. Run from the ops box.
#   ops/offbox/install.sh [install|remove|status]
set -eu
HOST="${WS_TUNNEL_HOST:-root@198.13.43.133}"; HERE="$(cd "$(dirname "$0")" && pwd)"; SSH=(ssh -o BatchMode=yes -o ConnectTimeout=15 "$HOST")
case "${1:-install}" in
  install)
    "${SSH[@]}" 'mkdir -p /root/resident-offsite'
    scp -q -o BatchMode=yes "$HERE/uptime-check.sh" "$HOST:/root/resident-offsite/uptime-check.sh"
    [ -s "$HOME/resident-public-url" ] && scp -q -o BatchMode=yes "$HOME/resident-public-url" "$HOST:/root/resident-offsite/public-url"
    "${SSH[@]}" 'chmod 700 /root/resident-offsite/uptime-check.sh
cat > /etc/systemd/system/resident-uptime.service <<UNIT
[Unit]
Description=Off-box uptime check for the Resident public address

[Service]
Type=oneshot
ExecStart=/root/resident-offsite/uptime-check.sh
Nice=15
UNIT
cat > /etc/systemd/system/resident-uptime.timer <<UNIT
[Unit]
Description=Off-box uptime check every 2 minutes

[Timer]
OnBootSec=3min
OnUnitActiveSec=2min
AccuracySec=15s

[Install]
WantedBy=timers.target
UNIT
systemctl daemon-reload && systemctl enable --now resident-uptime.timer >/dev/null && echo "off-box uptime check installed"' ;;
  remove) "${SSH[@]}" 'systemctl disable --now resident-uptime.timer; rm -f /etc/systemd/system/resident-uptime.timer /etc/systemd/system/resident-uptime.service; systemctl daemon-reload; echo removed' ;;
  status) "${SSH[@]}" 'systemctl is-active resident-uptime.timer; cat /root/resident-offsite/public-url; echo; cat /root/resident-offsite/.uptime-state 2>/dev/null || echo "state: all good"' ;;
esac
