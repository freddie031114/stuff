#!/usr/bin/env bash
# The Resident: one-paste installer for a small Linux VPS (tested design: 1 GB RAM, shares the box with a VPN).
#   curl -fsSL https://raw.githubusercontent.com/OWNER/REPO/BRANCH/deploy/install.sh | sudo bash
# or paste this whole file into the Vultr web console as root.
#
# What it does (and ONLY this):
#   - adds a 2 GB swap file if the box has little swap
#   - puts its OWN private copy of Node in /opt/resident/node (never touches the system Node, apt packages or the VPN)
#   - creates an unprivileged user `resident` and /opt/resident
#   - installs ONE systemd service `resident` (and a backup timer) with memory/CPU limits
#   - listens on 127.0.0.1 only (use a Cloudflare Tunnel to reach it), on a free port (default 8088)
# What it never does: restart, stop, edit or reconfigure Xray/V2Ray/x-ui/WireGuard/OpenVPN, touch the firewall, or change SSH.
#
# Options (environment variables):  DRY_RUN=1 (print the plan, change nothing)  RESIDENT_PORT=8088
#   RESIDENT_REPO=owner/name  RESIDENT_REF=branch  RESIDENT_BUNDLE_URL=https://.../resident.tar.gz  RESIDENT_PUBLIC=1 (listen on all interfaces)
set -euo pipefail

REPO="${RESIDENT_REPO:-freddie031114/stuff}"
REF="${RESIDENT_REF:-claude/new-session-gpxl57}"
PORT="${RESIDENT_PORT:-8088}"
BASE=/opt/resident
ENV_FILE=/etc/resident/resident.env
DRY="${DRY_RUN:-0}"
NODE_MAJOR=22

say()  { printf '\033[1;32m==>\033[0m %s\n' "$*"; }
warn() { printf '\033[1;33m!!\033[0m %s\n' "$*" >&2; }
die()  { printf '\033[1;31mxx\033[0m %s\n' "$*" >&2; exit 1; }
run()  { if [ "$DRY" = 1 ]; then printf '   [dry-run] %s\n' "$*"; else "$@"; fi; }

[ "$DRY" = 1 ] || [ "$(id -u)" = 0 ] || die "Run this as root (in the Vultr console you already are; otherwise use sudo)."

# ---------------------------------------------------------------- 1. look around (read-only)
say "Checking this machine"
. /etc/os-release 2>/dev/null || true
DISTRO="${ID:-unknown}"
case "$DISTRO" in debian|ubuntu|raspbian|fedora|rocky|almalinux|centos|rhel|alpine|arch) ;; *) warn "Unrecognised distro '$DISTRO'; carrying on, since only basic tools are needed." ;; esac
ARCH="$(uname -m)"
case "$ARCH" in x86_64|amd64) NARCH=x64 ;; aarch64|arm64) NARCH=arm64 ;; *) die "Unsupported CPU type: $ARCH" ;; esac
command -v systemctl >/dev/null 2>&1 || die "This machine has no systemd; see DEPLOY_FOR_HUMAN.md for the manual route."
for c in curl tar sha256sum; do command -v "$c" >/dev/null 2>&1 || die "Missing '$c'. Install it first (e.g. apt-get install -y curl)."; done
MEM_MB="$(awk '/MemTotal/ {print int($2/1024)}' /proc/meminfo)"
FREE_KB="$(df -Pk / | awk 'NR==2 {print $4}')"
say "Distro: $DISTRO, CPU: $NARCH, RAM: ${MEM_MB} MB, free disk: $((FREE_KB / 1024)) MB"
[ "$FREE_KB" -gt 1500000 ] || die "Need at least 1.5 GB free disk."

# Pick a free port. We only LOOK at what is listening; we never touch it.
listening() {
  if command -v ss >/dev/null 2>&1; then ss -ltnH 2>/dev/null | awk '{print $4}' | sed 's/.*://' | grep -qx "$1" && return 0; return 1; fi
  awk -v h="$(printf '%04X' "$1")" '$4 == "0A" && toupper(substr($2, index($2, ":") + 1)) == h {f = 1} END {exit !f}' /proc/net/tcp /proc/net/tcp6 2>/dev/null && return 0
  (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null && return 0   # last resort: just try to connect
  return 1
}
if listening "$PORT"; then
  for p in $(seq "$PORT" $((PORT + 20))); do if ! listening "$p"; then PORT="$p"; break; fi; done
  warn "That port was busy; using $PORT instead."
fi
say "The Resident will use port $PORT on 127.0.0.1"
if pgrep -a 'xray|v2ray|x-ui|wg-quick|openvpn|sing-box' >/dev/null 2>&1; then say "A VPN service is running here. It will not be touched."; fi

# ---------------------------------------------------------------- 2. swap (so a 1 GB box survives a memory spike)
SWAP_KB="$(awk '/SwapTotal/ {print $2}' /proc/meminfo)"
if [ "$SWAP_KB" -lt 1000000 ] && [ ! -e /swapfile ]; then
  say "Adding a 2 GB swap file"
  run fallocate -l 2G /swapfile || run dd if=/dev/zero of=/swapfile bs=1M count=2048 status=none
  run chmod 600 /swapfile
  run mkswap /swapfile
  run swapon /swapfile
  if ! grep -q '^/swapfile ' /etc/fstab 2>/dev/null; then [ "$DRY" = 1 ] && echo "   [dry-run] add /swapfile to /etc/fstab" || echo '/swapfile none swap sw 0 0' >> /etc/fstab; fi
  if [ "$DRY" = 1 ]; then echo "   [dry-run] vm.swappiness=10 (only for this app's sysctl file)"; else printf 'vm.swappiness=10\n' > /etc/sysctl.d/99-resident.conf; sysctl -q -p /etc/sysctl.d/99-resident.conf || true; fi
else
  say "Swap looks fine (${SWAP_KB} kB); leaving it alone"
fi

# ---------------------------------------------------------------- 3. user and folders
if ! id resident >/dev/null 2>&1; then say "Creating the unprivileged user 'resident'"; run useradd --system --home-dir "$BASE" --shell /usr/sbin/nologin resident; fi
run mkdir -p "$BASE/app" "$BASE/data" "$BASE/backups" "$BASE/bin" /etc/resident
run chown -R resident:resident "$BASE"

# ---------------------------------------------------------------- 4. a private copy of Node (official tarball, checksum verified)
NODE_BIN="$BASE/node/bin/node"
if [ ! -x "$NODE_BIN" ] || ! "$NODE_BIN" -v 2>/dev/null | grep -q "^v${NODE_MAJOR}\."; then
  say "Installing a private Node ${NODE_MAJOR} LTS (does not touch any Node already on the system)"
  TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
  URL="https://nodejs.org/dist/latest-v${NODE_MAJOR}.x"
  if [ "$DRY" = 1 ]; then echo "   [dry-run] download $URL/node-v${NODE_MAJOR}.x-linux-$NARCH.tar.xz and verify SHASUMS256.txt"; else
    curl -fsSL "$URL/SHASUMS256.txt" -o "$TMP/SHA"
    FILE="$(grep "linux-${NARCH}.tar.xz" "$TMP/SHA" | awk '{print $2}' | head -n1)"
    [ -n "$FILE" ] || die "Could not find a Node download for $NARCH."
    curl -fsSL "$URL/$FILE" -o "$TMP/$FILE"
    (cd "$TMP" && grep " $FILE\$" SHA | sha256sum -c -) || die "Node download failed its checksum. Nothing was installed."
    rm -rf "$BASE/node"; mkdir -p "$BASE/node"; tar -xJf "$TMP/$FILE" -C "$BASE/node" --strip-components=1
  fi
fi

# ---------------------------------------------------------------- 5. the app (prebuilt: no compiling on this small box)
fetch_app() {
  local dest="$1" tmp; tmp="$(mktemp -d)"
  if [ -n "${RESIDENT_BUNDLE_URL:-}" ]; then curl -fsSL "$RESIDENT_BUNDLE_URL" -o "$tmp/b.tgz"; tar -xzf "$tmp/b.tgz" -C "$tmp"; mkdir -p "$tmp/x"; if [ -d "$tmp/release" ]; then cp -r "$tmp/release/." "$tmp/x/"; [ -d "$tmp/deploy" ] && { mkdir -p "$tmp/x/deploy"; cp -r "$tmp/deploy/." "$tmp/x/deploy/"; }; else cp -r "$tmp/." "$tmp/x/"; fi
  else curl -fsSL "https://codeload.github.com/${REPO}/tar.gz/${REF}" -o "$tmp/b.tgz" || die "Could not download ${REPO}@${REF}. If the repository is private, see DEPLOY_FOR_HUMAN.md (upload a bundle instead)."
       mkdir -p "$tmp/src" && tar -xzf "$tmp/b.tgz" -C "$tmp/src" --strip-components=1; mkdir -p "$tmp/x"; cp -r "$tmp/src/release/." "$tmp/x/"; mkdir -p "$tmp/x/deploy"; cp -r "$tmp/src/deploy/." "$tmp/x/deploy/"; fi
  [ -f "$tmp/x/server.mjs" ] || die "The download did not contain a built release (server.mjs)."
  rm -rf "$dest"; mkdir -p "$dest"; cp -r "$tmp/x/." "$dest/"; rm -rf "$tmp"
}
say "Downloading the Resident"
if [ "$DRY" = 1 ]; then echo "   [dry-run] fetch ${REPO}@${REF} release/ into $BASE/app"; else
  fetch_app "$BASE/app.new"
  rm -rf "$BASE/app.prev"; [ -d "$BASE/app" ] && mv "$BASE/app" "$BASE/app.prev"; mv "$BASE/app.new" "$BASE/app"
  chown -R resident:resident "$BASE/app"
  say "Installing the few native packages (this can take a minute)"
  ( cd "$BASE/app" && su -s /bin/sh resident -c "export PATH=$BASE/node/bin:/usr/local/bin:/usr/bin:/bin NODE_OPTIONS=--max-old-space-size=256; $BASE/node/bin/npm install --omit=dev --no-audit --no-fund --loglevel=error" ) \
    || die "npm install failed. On a very small box, add swap and retry; the old version (if any) is in $BASE/app.prev."
  install -m 0755 "$BASE"/app/deploy/{update,uninstall,status,backup,emergency-stop}.sh "$BASE/bin/" 2>/dev/null || warn "Helper scripts were not in the download."
fi

# ---------------------------------------------------------------- 6. settings (secrets stay in one root-only file)
rand() { head -c 64 /dev/urandom | tr -dc 'A-Za-z0-9' | head -c "$1"; }
if [ ! -f "$ENV_FILE" ]; then
  say "Writing $ENV_FILE (mock mind: free, no keys needed)"
  PANEL_PW="$(rand 20)"
  if [ "$DRY" = 1 ]; then echo "   [dry-run] create $ENV_FILE with a random panel password and admin token"; else
    umask 077
    cat > "$ENV_FILE" <<ENV
# The Resident settings. Edit, then: systemctl restart resident
# Everything is optional. With none of the keys below it runs on the free mock mind.
RESIDENT_PROVIDER=mock
# ANTHROPIC_API_KEY=
# GEMINI_API_KEY=
# PAID KEYS ONLY. Free tiers can train on prompts and Discord forbids training on message content.
# RESIDENT_PAID_TIER_CONFIRMED=true
RESIDENT_DAILY_BUDGET_USD=1.50
RESIDENT_LIFE_SPEED=4
RESIDENT_HEARTBEAT_SECONDS=180
RESIDENT_PANEL_PASSWORD=${PANEL_PW}
ADMIN_TOKEN=$(rand 32)
RESIDENT_VAULT_KEY=$(rand 32)
# DISCORD_BOT_TOKEN=
# DISCORD_GUILD_ID=
# DISCORD_ADMIN_USER_IDS=
ENV
    chown root:resident "$ENV_FILE"; chmod 640 "$ENV_FILE"
  fi
  NEW_PW="$PANEL_PW"; [ "$DRY" = 1 ] && NEW_PW="(a random one is generated on the real run)"
else NEW_PW=""; say "Keeping your existing $ENV_FILE"; fi

# ---------------------------------------------------------------- 7. the service (limits keep it from starving the VPN)
HOST_ADDR=127.0.0.1; [ "${RESIDENT_PUBLIC:-0}" = 1 ] && HOST_ADDR=0.0.0.0
UNIT=/etc/systemd/system/resident.service
say "Installing the systemd service"
UNIT_TEXT="[Unit]
Description=The Resident (an autonomous AI living in a small world)
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=resident
Group=resident
WorkingDirectory=$BASE/app
EnvironmentFile=$ENV_FILE
Environment=NODE_ENV=production
Environment=RESIDENT_ROOT=$BASE/app
Environment=RESIDENT_DATA_DIR=$BASE/app/data
Environment=RESIDENT_DB_PATH=$BASE/data/resident.db
Environment=RESIDENT_SELF_DIR=$BASE/data/self
Environment=HOST=$HOST_ADDR
Environment=PORT=$PORT
Environment=NODE_OPTIONS=--max-old-space-size=320
ExecStart=$BASE/node/bin/node $BASE/app/server.mjs
Restart=always
RestartSec=5
TimeoutStopSec=25
MemoryMax=450M
CPUQuota=60%
Nice=10
OOMScoreAdjust=500
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
ReadWritePaths=$BASE/data
LockPersonality=true
RestrictSUIDSGID=true

[Install]
WantedBy=multi-user.target
"
TIMER_SVC="[Unit]
Description=Resident nightly backup

[Service]
Type=oneshot
User=resident
ExecStart=$BASE/bin/backup.sh
Nice=15
"
TIMER="[Unit]
Description=Resident nightly backup timer

[Timer]
OnCalendar=*-*-* 04:17:00
Persistent=true

[Install]
WantedBy=timers.target
"
if [ "$DRY" = 1 ]; then
  echo "   [dry-run] write $UNIT:"; printf '%s\n' "$UNIT_TEXT" | sed 's/^/      /'
  echo "   [dry-run] write resident-backup.service and resident-backup.timer"
else
  printf '%s' "$UNIT_TEXT" > "$UNIT"
  printf '%s' "$TIMER_SVC" > /etc/systemd/system/resident-backup.service
  printf '%s' "$TIMER" > /etc/systemd/system/resident-backup.timer
  systemctl daemon-reload
  systemctl enable --now resident.service
  systemctl enable --now resident-backup.timer
fi

# ---------------------------------------------------------------- 8. check it came up
if [ "$DRY" != 1 ]; then
  for _ in $(seq 1 20); do sleep 1; if curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1; then OK=1; break; fi; done
  if [ "${OK:-0}" = 1 ]; then say "The Resident is alive."; else warn "It did not answer yet. Look: journalctl -u resident -n 50"; fi
fi

cat <<DONE

------------------------------------------------------------------
 Done.  Local address: http://127.0.0.1:$PORT   (private to this machine)
 To open it from your phone, use a Cloudflare Tunnel (DEPLOY_FOR_HUMAN.md, step 3).
 Owner panel:  /panel   password: ${NEW_PW:-(unchanged, see $ENV_FILE)}
 Check on it:  $BASE/bin/status.sh        Stop everything: $BASE/bin/emergency-stop.sh
 Your VPN was not touched.
------------------------------------------------------------------
DONE
