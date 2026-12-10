#!/usr/bin/env bash
# Deploy the locally built release (./release) to the Resident's server over SSH, without needing GitHub.
# Usage (from the repo root, after `npm run bundle`):  deploy/ops-deploy.sh [user@host]
# Backs up first (update.sh does), keeps the VPN/firewall/SSH untouched, and rolls back if the new version does not come up.
set -euo pipefail
HOST="${1:-root@198.13.43.133}"
cd "$(dirname "$0")/.."
[ -f release/server.mjs ] || { echo "No release/server.mjs: run 'npm run bundle' first."; exit 1; }
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
mkdir -p "$TMP/release"; cp -r release/. "$TMP/release/"; mkdir -p "$TMP/release/deploy"; cp deploy/*.sh "$TMP/release/deploy/"
tar -czf "$TMP/rel.tgz" -C "$TMP" release
SSH="ssh -o BatchMode=yes -o ConnectTimeout=15 $HOST"
echo "==> Before: listening ports (VPN check)"; $SSH "ss -ltnH | awk '{print \$4}' | sort | tr '\n' ' '" | tee "$TMP/ports.before"; echo
git bundle create "$TMP/repo.bundle" --all >/dev/null 2>&1 && scp -q -o BatchMode=yes "$TMP/repo.bundle" "$HOST:/root/resident-repo-backup.bundle" || echo "(repo backup skipped)"
scp -q -o BatchMode=yes "$TMP/rel.tgz" "$HOST:/root/rel.tgz"
$SSH "RESIDENT_BUNDLE_URL=file:///root/rel.tgz /opt/resident/bin/update.sh"
echo "==> After: listening ports"; $SSH "ss -ltnH | awk '{print \$4}' | sort | tr '\n' ' '" | tee "$TMP/ports.after"; echo
diff -q "$TMP/ports.before" "$TMP/ports.after" >/dev/null && echo "ports unchanged (VPN untouched)" || echo "NOTE: listening ports differ (the Resident restarted; compare above)"
$SSH 'systemctl is-active resident; curl -s localhost:8088/api/stats | head -c 400; echo; journalctl -u resident -n 40 --no-pager | grep -iE "error|fail|exception" | head -5 || true'
