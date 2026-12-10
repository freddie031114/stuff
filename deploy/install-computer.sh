#!/usr/bin/env bash
# OPTIONAL: set up the sandboxed "computer" (a headless browser) on a SECOND machine. Never run this on the VPN box.
# The Resident's server talks to it over HTTP with a secret token. It only ever sees what the Resident is allowed to do.
#   curl -fsSL https://raw.githubusercontent.com/OWNER/REPO/BRANCH/deploy/install-computer.sh | sudo bash
# Options: DRY_RUN=1  RESIDENT_WORKER_PORT=8099  RESIDENT_WORKER_HOST=127.0.0.1 (use 0.0.0.0 only behind a private network/tunnel)
set -euo pipefail
REPO="${RESIDENT_REPO:-freddie031114/stuff}"; REF="${RESIDENT_REF:-claude/new-session-gpxl57}"
PORT="${RESIDENT_WORKER_PORT:-8099}"; WHOST="${RESIDENT_WORKER_HOST:-127.0.0.1}"
BASE=/opt/resident-computer; DRY="${DRY_RUN:-0}"; NODE_MAJOR=22
say()  { printf '\033[1;32m==>\033[0m %s\n' "$*"; }
die()  { printf '\033[1;31mxx\033[0m %s\n' "$*" >&2; exit 1; }
run()  { if [ "$DRY" = 1 ]; then printf '   [dry-run] %s\n' "$*"; else "$@"; fi; }
[ "$DRY" = 1 ] || [ "$(id -u)" = 0 ] || die "Run as root."
command -v systemctl >/dev/null 2>&1 || die "Needs systemd."
if pgrep -a 'xray|v2ray|x-ui|wg-quick|openvpn|sing-box' >/dev/null 2>&1; then die "A VPN service runs on this machine. The computer belongs on a SEPARATE machine, so nothing it browses can ever share a box with your VPN."; fi
case "$(uname -m)" in x86_64|amd64) NARCH=x64 ;; aarch64|arm64) NARCH=arm64 ;; *) die "Unsupported CPU." ;; esac
MEM_MB="$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)"; [ "$MEM_MB" -ge 1800 ] || die "A browser needs about 2 GB of RAM (this machine has ${MEM_MB} MB)."
id rcomputer >/dev/null 2>&1 || run useradd --system --home-dir "$BASE" --shell /usr/sbin/nologin rcomputer
run mkdir -p "$BASE"; run chown rcomputer:rcomputer "$BASE"
if [ "$DRY" = 1 ]; then echo "   [dry-run] private Node $NODE_MAJOR, playwright chromium (with system libraries), the worker from ${REPO}@${REF}"; else
  TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
  URL="https://nodejs.org/dist/latest-v${NODE_MAJOR}.x"
  curl -fsSL "$URL/SHASUMS256.txt" -o "$TMP/SHA"; FILE="$(grep "linux-${NARCH}.tar.xz" "$TMP/SHA" | awk '{print $2}' | head -n1)"
  curl -fsSL "$URL/$FILE" -o "$TMP/$FILE"; (cd "$TMP" && grep " $FILE\$" SHA | sha256sum -c -) || die "Node checksum failed."
  rm -rf "$BASE/node"; mkdir -p "$BASE/node"; tar -xJf "$TMP/$FILE" -C "$BASE/node" --strip-components=1
  curl -fsSL "https://codeload.github.com/${REPO}/tar.gz/${REF}" -o "$TMP/b.tgz" || die "Could not download the code."
  mkdir -p "$TMP/src"; tar -xzf "$TMP/b.tgz" -C "$TMP/src" --strip-components=1
  [ -f "$TMP/src/release/computer-worker.mjs" ] || die "No built worker in that download."
  mkdir -p "$BASE/app"; cp "$TMP/src/release/computer-worker.mjs" "$BASE/app/"; printf '{"name":"worker","private":true,"type":"module","dependencies":{"playwright":"^1.49.0"}}\n' > "$BASE/app/package.json"
  chown -R rcomputer:rcomputer "$BASE"
  ( cd "$BASE/app" && su -s /bin/sh rcomputer -c "PATH=$BASE/node/bin:\$PATH $BASE/node/bin/npm install --no-audit --no-fund --loglevel=error" )
  PATH="$BASE/node/bin:$PATH" PLAYWRIGHT_BROWSERS_PATH="$BASE/browsers" "$BASE/node/bin/npx" --prefix "$BASE/app" playwright install --with-deps chromium
  chown -R rcomputer:rcomputer "$BASE"
fi
TOKEN_FILE=/etc/resident-computer.env
if [ ! -f "$TOKEN_FILE" ]; then
  TOKEN="$(head -c 64 /dev/urandom | tr -dc 'A-Za-z0-9' | head -c 40)"
  if [ "$DRY" = 1 ]; then echo "   [dry-run] write $TOKEN_FILE with a random token"; TOKEN="(generated on the real run)"; else umask 077; printf 'RESIDENT_COMPUTER_TOKEN=%s\n' "$TOKEN" > "$TOKEN_FILE"; fi
else TOKEN="(unchanged, see $TOKEN_FILE)"; fi
UNIT="[Unit]
Description=Resident computer worker (sandboxed headless browser)
After=network-online.target

[Service]
User=rcomputer
EnvironmentFile=$TOKEN_FILE
Environment=RESIDENT_WORKER_PORT=$PORT
Environment=RESIDENT_WORKER_HOST=$WHOST
Environment=PLAYWRIGHT_BROWSERS_PATH=$BASE/browsers
Environment=RESIDENT_WORKER_NO_SANDBOX=1
ExecStart=$BASE/node/bin/node $BASE/app/computer-worker.mjs
Restart=always
RestartSec=5
MemoryMax=1400M
CPUQuota=150%
Nice=10
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
ReadWritePaths=$BASE

[Install]
WantedBy=multi-user.target
"
if [ "$DRY" = 1 ]; then echo "   [dry-run] write resident-computer.service"; printf '%s\n' "$UNIT" | sed 's/^/      /'; else printf '%s' "$UNIT" > /etc/systemd/system/resident-computer.service; systemctl daemon-reload; systemctl enable --now resident-computer.service; fi
cat <<DONE

------------------------------------------------------------------
 The computer worker listens on $WHOST:$PORT.
 On the Resident's server add to /etc/resident/resident.env:
     RESIDENT_COMPUTER_URL=http://<this machine's private address>:$PORT
     RESIDENT_COMPUTER_TOKEN=$TOKEN
 and restart it:  systemctl restart resident
 Keep this port off the public internet (private network, WireGuard/Tailscale, or a tunnel). See DEPLOY_COMPUTER_FOR_HUMAN.md.
------------------------------------------------------------------
DONE
