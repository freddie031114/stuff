#!/usr/bin/env bash
# Gives the Resident a public https address through a free Cloudflare "quick tunnel" (no account, no domain, no open ports).
# The address looks like https://something-random.trycloudflare.com and CHANGES whenever the tunnel restarts;
# `/opt/resident/bin/tunnel-url.sh` prints the current one. For a permanent address use a named tunnel (DEPLOY_FOR_HUMAN.md, step 3).
#
# Safe on a shared box: its own binary under /opt/resident/bin, its own low-priority service with limits,
# never touches the VPN, firewall or SSH. Undo: systemctl disable --now resident-tunnel && rm /etc/systemd/system/resident-tunnel.service
set -euo pipefail

BASE="${RESIDENT_BASE:-/opt/resident}"
[ "$(id -u)" = 0 ] || { echo "Run this as root."; exit 1; }
[ -d "$BASE/bin" ] || { echo "The Resident is not installed in $BASE."; exit 1; }

PORT="$(systemctl show resident -p Environment 2>/dev/null | tr ' ' '\n' | sed -n 's/^PORT=//p' | head -n1)"; PORT="${PORT:-8088}"

case "$(uname -m)" in
  x86_64) ARCH=amd64 ;;
  aarch64|arm64) ARCH=arm64 ;;
  *) echo "Unsupported CPU: $(uname -m)"; exit 1 ;;
esac

if [ ! -x "$BASE/bin/cloudflared" ]; then
  echo "==> Downloading cloudflared ($ARCH) from Cloudflare's GitHub releases"
  curl -fsSL "https://github.com/cloudflare/cloudflared/releases/latest/download/cloudflared-linux-$ARCH" -o "$BASE/bin/cloudflared.tmp"
  chmod 755 "$BASE/bin/cloudflared.tmp"
  "$BASE/bin/cloudflared.tmp" --version >/dev/null || { rm -f "$BASE/bin/cloudflared.tmp"; echo "The download did not run."; exit 1; }
  mv "$BASE/bin/cloudflared.tmp" "$BASE/bin/cloudflared"
fi
"$BASE/bin/cloudflared" --version

echo "==> Telling the Resident it sits behind a proxy (so visitor rate limits see real addresses)"
ENVF=/etc/resident/resident.env
if [ -f "$ENVF" ] && ! grep -q '^TRUST_PROXY=' "$ENVF"; then echo 'TRUST_PROXY=1' >> "$ENVF"; systemctl restart resident; fi

echo "==> Installing the tunnel service"
cat > /etc/systemd/system/resident-tunnel.service <<EOF
[Unit]
Description=Cloudflare quick tunnel for the Resident
After=network-online.target resident.service
Wants=network-online.target

[Service]
User=resident
ExecStart=$BASE/bin/cloudflared tunnel --no-autoupdate --url http://127.0.0.1:$PORT
Restart=always
RestartSec=10
MemoryMax=150M
CPUQuota=30%
Nice=10
OOMScoreAdjust=500
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
EOF

cat > "$BASE/bin/tunnel-url.sh" <<'EOF'
#!/usr/bin/env bash
# Prints the current public address of the quick tunnel.
journalctl -u resident-tunnel --no-pager -n 200 2>/dev/null | grep -o 'https://[a-z0-9-]*\.trycloudflare\.com' | tail -n1
EOF
chmod 755 "$BASE/bin/tunnel-url.sh"

systemctl daemon-reload
systemctl enable --now resident-tunnel
for _ in $(seq 1 30); do URL="$("$BASE/bin/tunnel-url.sh" || true)"; [ -n "$URL" ] && break; sleep 2; done
echo
echo "------------------------------------------------------------------"
if [ -n "${URL:-}" ]; then
  echo " Open on your phone:  $URL"
  echo " Owner panel:         $URL/panel"
  echo " (the address changes if the tunnel restarts; print it again with $BASE/bin/tunnel-url.sh)"
else
  echo " The tunnel started but no address showed up yet. Try: $BASE/bin/tunnel-url.sh   or   journalctl -u resident-tunnel -n 30"
fi
echo "------------------------------------------------------------------"
