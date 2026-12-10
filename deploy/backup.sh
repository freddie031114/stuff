#!/usr/bin/env bash
# Nightly online backup of the Resident's database and self-model files. Keeps the newest 7.
set -euo pipefail
BASE="${RESIDENT_BASE:-/opt/resident}"
DB="${RESIDENT_DB_PATH:-$BASE/data/resident.db}"
OUT="${RESIDENT_BACKUP_DIR:-$BASE/backups}"
KEEP="${RESIDENT_BACKUP_KEEP:-7}"
NODE="${RESIDENT_NODE:-$BASE/node/bin/node}"
[ -f "$DB" ] || { echo "no database at $DB (nothing to back up)"; exit 0; }
mkdir -p "$OUT"
STAMP="$(date +%Y%m%d-%H%M%S)"
TARGET="$OUT/resident-$STAMP.db"
# SQLite's own online-backup API: safe while the Resident is running
( cd "$BASE/app" 2>/dev/null || true; "$NODE" -e '
  const D = require("better-sqlite3");
  const db = new D(process.argv[1], { readonly: true });
  db.backup(process.argv[2]).then(() => { db.close(); }).catch((e) => { console.error(e.message); process.exit(1); });
' "$DB" "$TARGET" )
gzip -f "$TARGET"
if [ -d "$BASE/data/self" ]; then tar -czf "$OUT/self-$STAMP.tgz" -C "$BASE/data" self; fi
# rotate: keep the newest $KEEP of each kind
for pat in 'resident-*.db.gz' 'self-*.tgz'; do
  find "$OUT" -maxdepth 1 -name "$pat" -printf '%T@ %p\n' | sort -rn | tail -n +"$((KEEP + 1))" | cut -d' ' -f2- | while read -r f; do rm -f -- "$f"; done
done
echo "backup ok: $TARGET.gz"
