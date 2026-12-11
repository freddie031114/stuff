#!/usr/bin/env bash
# Online backup of the Resident's database and self files (SQLite's own backup API: safe while it runs). Keeps the newest 7.
# Second copy: pushed to the other server (/root/resident-offsite/) over the existing key login, unless called with "local".
#   ops/resident/backup.sh [local] [deploy]
# "deploy" marks a pre-deploy copy (kept separately, newest 5) so frequent deploys never push the nightly copies out (newest 10 kept).
set -eu
BASE="${RESIDENT_HOME:-$HOME/resident}"; export PATH="$HOME/node/bin:$PATH"
DB="$BASE/data/resident.db"; OUT="$BASE/backups"; HOST="${WS_TUNNEL_HOST:-root@198.13.43.133}"
KIND=resident; KEEP=10; [ "${2:-}" = deploy ] && { KIND=deploy; KEEP=5; }
[ -f "$DB" ] || { echo "no database yet"; exit 0; }
mkdir -p "$OUT"; STAMP="$(date +%Y%m%d-%H%M%S)"; T="$OUT/$KIND-$STAMP.db"
( cd "$BASE/app" && node -e 'const D=require("better-sqlite3");const db=new D(process.argv[1],{readonly:true});db.backup(process.argv[2]).then(()=>db.close()).catch((e)=>{console.error(e.message);process.exit(1)})' "$DB" "$T" )
gzip -f "$T"; [ -d "$BASE/data/self" ] && tar -czf "$OUT/self-$STAMP.tgz" -C "$BASE/data" self
# self-*.tgz is shared by both kinds, so it keeps the newest 15
for spec in "$KIND-2*.db.gz:$KEEP" "self-2*.tgz:15"; do pat="${spec%%:*}"; n="${spec##*:}"
  find "$OUT" -maxdepth 1 -name "$pat" -printf '%T@ %p\n' | sort -rn | tail -n +$((n + 1)) | cut -d' ' -f2- | while read -r f; do rm -f -- "$f"; done; done
echo "backup ok: $T.gz"
if [ "${1:-}" != local ]; then
  # nightly run: tidy logs and scratch space too
  [ -x "$(dirname "$0")/housekeeping.sh" ] && "$(dirname "$0")/housekeeping.sh" || true
  ssh -o BatchMode=yes -o ConnectTimeout=15 "$HOST" 'mkdir -p /root/resident-offsite' && scp -q -o BatchMode=yes "$T.gz" "$OUT/self-$STAMP.tgz" "$HOST:/root/resident-offsite/" && \
  ssh -o BatchMode=yes "$HOST" 'ls -1t /root/resident-offsite/resident-*.db.gz 2>/dev/null | tail -n +15 | xargs -r rm -f; ls -1t /root/resident-offsite/self-*.tgz 2>/dev/null | tail -n +15 | xargs -r rm -f' && { touch "$BASE/data/offsite-ok"; echo "second copy on the other server"; } || echo "(second copy failed)"
fi
