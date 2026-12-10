#!/usr/bin/env bash
# Online backup of the Resident's database and self files (SQLite's own backup API: safe while it runs). Keeps the newest 7.
# Second copy: pushed to the other server (/root/resident-offsite/) over the existing key login, unless called with "local".
#   ops/resident/backup.sh [local]
set -eu
BASE="${RESIDENT_HOME:-$HOME/resident}"; export PATH="$HOME/node/bin:$PATH"
DB="$BASE/data/resident.db"; OUT="$BASE/backups"; HOST="${WS_TUNNEL_HOST:-root@198.13.43.133}"
[ -f "$DB" ] || { echo "no database yet"; exit 0; }
mkdir -p "$OUT"; STAMP="$(date +%Y%m%d-%H%M%S)"; T="$OUT/resident-$STAMP.db"
( cd "$BASE/app" && node -e 'const D=require("better-sqlite3");const db=new D(process.argv[1],{readonly:true});db.backup(process.argv[2]).then(()=>db.close()).catch((e)=>{console.error(e.message);process.exit(1)})' "$DB" "$T" )
gzip -f "$T"; [ -d "$BASE/data/self" ] && tar -czf "$OUT/self-$STAMP.tgz" -C "$BASE/data" self
for pat in 'resident-*.db.gz' 'self-*.tgz'; do find "$OUT" -maxdepth 1 -name "$pat" -printf '%T@ %p\n' | sort -rn | tail -n +8 | cut -d' ' -f2- | while read -r f; do rm -f -- "$f"; done; done
echo "backup ok: $T.gz"
if [ "${1:-}" != local ]; then
  ssh -o BatchMode=yes -o ConnectTimeout=15 "$HOST" 'mkdir -p /root/resident-offsite' && scp -q -o BatchMode=yes "$T.gz" "$OUT/self-$STAMP.tgz" "$HOST:/root/resident-offsite/" && \
  ssh -o BatchMode=yes "$HOST" 'ls -1t /root/resident-offsite/resident-*.db.gz 2>/dev/null | tail -n +15 | xargs -r rm -f; ls -1t /root/resident-offsite/self-*.tgz 2>/dev/null | tail -n +15 | xargs -r rm -f' && echo "second copy on the other server" || echo "(second copy failed)"
fi
