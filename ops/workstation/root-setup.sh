#!/usr/bin/env bash
# OPTIONAL, for the owner to run ONCE with root on the ops box. It upgrades the workstation from "reader" mode (no scripts) to
# real Chromium by giving it an account that owns nothing: the browser then runs as `resident-ws`, which cannot read the
# ops user's ssh keys, tokens or files. Until this has been run, the workstation refuses Chromium (it checks).
#   sudo bash ops/workstation/root-setup.sh
set -eu
[ "$(id -u)" = 0 ] || { echo "run as root (sudo)"; exit 1; }
OPS="${1:-ops}"
id resident-ws >/dev/null 2>&1 || useradd --create-home --shell /usr/sbin/nologin --home-dir /home/resident-ws resident-ws
chmod 700 /home/resident-ws
# the ops user may start/stop the workstation as resident-ws, and nothing else
cat > /etc/sudoers.d/resident-ws <<EOT
$OPS ALL=(resident-ws) NOPASSWD:SETENV: ALL
EOT
chmod 440 /etc/sudoers.d/resident-ws; visudo -cf /etc/sudoers.d/resident-ws
# Chromium + libs for that user (playwright browsers)
sudo -u resident-ws -H bash -c 'cd ~ && mkdir -p pw && cd pw && (command -v npm >/dev/null && npm init -y >/dev/null && npm i playwright >/dev/null && npx playwright install chromium)' || echo "install Playwright + Chromium for resident-ws by hand (see docs)"
# optional belt and braces: this user may only talk to the local egress proxy port, nothing else on the network
if command -v iptables >/dev/null; then
  iptables -C OUTPUT -m owner --uid-owner resident-ws -j REJECT 2>/dev/null || {
    iptables -A OUTPUT -m owner --uid-owner resident-ws -o lo -j ACCEPT
    iptables -A OUTPUT -m owner --uid-owner resident-ws -j REJECT; }
fi
echo "done. Then, as $OPS:  WS_MODE=chromium WS_RUN_AS=resident-ws ops/workstation/run.sh stop && ops/workstation/run.sh start"
