#!/usr/bin/env bash
# Sets up a small "ops box": a fresh Ubuntu/Debian VPS where Claude Code runs with Remote Control, so Claude can run
# commands on a computer of yours (for example ssh into the Resident's server) without borrowing your phone.
# Paste it as a Vultr "Startup Script" (see OPS_BOX_FOR_HUMAN.md) or run it as root on a fresh server. Safe to re-run.
#
# It installs: curl git tmux ssh, a 1 GB swap file (if none), a user "ops", Claude Code (official installer), a clone of the repo,
# and /home/ops/start-remote.sh. It does NOT log in to anything: you do that once (OPS_BOX_FOR_HUMAN.md).
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run as root."; exit 1; }
export DEBIAN_FRONTEND=noninteractive
LOG=/root/ops-box-setup.log
exec > >(tee -a "$LOG") 2>&1
echo "== ops box setup: $(date -u)"

apt-get update -y
apt-get install -y curl git tmux openssh-client ca-certificates unzip

if [ "$(swapon --show --noheadings | wc -l)" = 0 ]; then
  fallocate -l 1G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

id ops >/dev/null 2>&1 || adduser --disabled-password --gecos "" ops
loginctl enable-linger ops 2>/dev/null || true

# Claude Code, installed for the ops user only.
# shellcheck disable=SC2016
su - ops -c 'command -v claude >/dev/null 2>&1 || [ -x "$HOME/.local/bin/claude" ] || curl -fsSL https://claude.ai/install.sh | bash'
# shellcheck disable=SC2016
grep -q '.local/bin' /home/ops/.bashrc 2>/dev/null || echo 'export PATH="$HOME/.local/bin:$PATH"' >> /home/ops/.bashrc

# A working folder with the project in it, so Claude has context.
su - ops -c 'mkdir -p ~/work && cd ~/work && { [ -d stuff ] || git clone https://github.com/freddie031114/stuff.git; }'

cat > /home/ops/start-remote.sh <<'EOF'
#!/usr/bin/env bash
# Starts Claude Code Remote Control in a tmux window that keeps running after you disconnect.
export PATH="$HOME/.local/bin:$PATH"
cd "$HOME/work/stuff" || exit 1
if tmux has-session -t remote 2>/dev/null; then echo "Already running. Look at it with: tmux attach -t remote   (leave it with Ctrl+B then D)"; exit 0; fi
tmux new-session -d -s remote "claude remote-control"
echo "Started. Look at it with: tmux attach -t remote   (leave it with Ctrl+B then D)"
EOF
chown ops:ops /home/ops/start-remote.sh && chmod 755 /home/ops/start-remote.sh

echo "== done. Next: log in once (see OPS_BOX_FOR_HUMAN.md)."
