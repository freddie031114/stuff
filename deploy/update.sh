#!/usr/bin/env bash
# Update the Resident to the latest release. Backs up first; rolls back if the new version does not come up.
set -euo pipefail
BASE=/opt/resident
REPO="${RESIDENT_REPO:-freddie031114/stuff}"; REF="${RESIDENT_REF:-claude/new-session-gpxl57}"
[ "$(id -u)" = 0 ] || { echo "Run as root."; exit 1; }
PORT="$(systemctl show resident -p Environment | tr ' ' '\n' | sed -n 's/^PORT=//p' | head -n1)"; PORT="${PORT:-8088}"
echo "==> Backing up"; "$BASE/bin/backup.sh" || echo "(backup failed; continuing carefully)"
TMP="$(mktemp -d)"; trap 'rm -rf "$TMP"' EXIT
echo "==> Downloading ${REPO}@${REF}"
if [ -n "${RESIDENT_BUNDLE_URL:-}" ]; then curl -fsSL "$RESIDENT_BUNDLE_URL" -o "$TMP/b.tgz"; mkdir -p "$TMP/src"; tar -xzf "$TMP/b.tgz" -C "$TMP/src"; REL="$TMP/src/release"; [ -d "$REL" ] || REL="$TMP/src"
else curl -fsSL "https://codeload.github.com/${REPO}/tar.gz/${REF}" -o "$TMP/b.tgz"; mkdir -p "$TMP/src"; tar -xzf "$TMP/b.tgz" -C "$TMP/src" --strip-components=1; REL="$TMP/src/release"; mkdir -p "$REL/deploy"; cp -r "$TMP/src/deploy/." "$REL/deploy/"; fi
[ -f "$REL/server.mjs" ] || { echo "No built release in that download; nothing changed."; exit 1; }
rm -rf "$BASE/app.new"; cp -r "$REL" "$BASE/app.new"; chown -R resident:resident "$BASE/app.new"
( cd "$BASE/app.new" && su -s /bin/sh resident -c "export PATH=$BASE/node/bin:/usr/local/bin:/usr/bin:/bin NODE_OPTIONS=--max-old-space-size=256; $BASE/node/bin/npm install --omit=dev --no-audit --no-fund --loglevel=error" )
systemctl stop resident
rm -rf "$BASE/app.prev"; mv "$BASE/app" "$BASE/app.prev"; mv "$BASE/app.new" "$BASE/app"
install -m 0755 "$BASE"/app/deploy/{update,uninstall,status,backup,emergency-stop,gen-vapid}.sh "$BASE/bin/" 2>/dev/null || true
systemctl start resident
for _ in $(seq 1 25); do sleep 1; if curl -fsS "http://127.0.0.1:$PORT/api/health" >/dev/null 2>&1; then echo "==> Updated and alive ($(cat "$BASE/app/VERSION" 2>/dev/null || echo '?'))"; exit 0; fi; done
echo "!! The new version did not come up. Rolling back."
systemctl stop resident; rm -rf "$BASE/app"; mv "$BASE/app.prev" "$BASE/app"; systemctl start resident
exit 1
