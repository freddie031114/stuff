#!/usr/bin/env bash
# Proves the newest backup can really bring the Resident back: restores it into a scratch folder (never touching the live data),
# checks the database, compares it with the live one, boots a throw-away copy of the app on another port with NO API key and
# NO secrets, asks it for /api/health and /api/stats, then deletes the scratch folder.
#   ops/resident/restore-test.sh [backup-file.db.gz]
set -u
BASE="${RESIDENT_HOME:-$HOME/resident}"; export PATH="$HOME/node/bin:$PATH"; PORT="${RESTORE_TEST_PORT:-18088}"
BK="${1:-$(ls -1t "$BASE"/backups/*.db.gz 2>/dev/null | head -1)}"
[ -f "$BK" ] || { echo "FAIL: no backup found"; exit 1; }
SELF="$(ls -1t "$BASE"/backups/self-*.tgz 2>/dev/null | head -1)"
S="$(mktemp -d "${TMPDIR:-/tmp}/resident-restore.XXXXXX")"; PID=""
cleanup() { [ -n "$PID" ] && kill "$PID" 2>/dev/null; sleep 1; rm -rf "$S"; }; trap cleanup EXIT
echo "backup: $(basename "$BK") ($(stat -c %y "$BK" | cut -c1-16)), $(du -h "$BK" | cut -f1)"
mkdir -p "$S/data" "$S/tmp"; gunzip -c "$BK" > "$S/data/resident.db" || { echo "FAIL: cannot unzip"; exit 1; }
[ -n "$SELF" ] && tar -xzf "$SELF" -C "$S/data" 2>/dev/null && echo "self files: restored from $(basename "$SELF")"
cd "$BASE/app" || exit 1
node -e '
const D=require("better-sqlite3");
const a=new D(process.argv[1],{readonly:true}); const ic=a.pragma("integrity_check",{simple:true});
const q=(db,t)=>{try{return db.prepare("select count(*) c from "+t).get().c}catch{return null}};
let live=null; try{live=new D(process.argv[2],{readonly:true})}catch{}
console.log("integrity_check:",ic);
for(const t of ["episodes","beliefs","journal"]){const r=q(a,t);const l=live?q(live,t):null;console.log(t.padEnd(10),"restored",r,"| live now",l)}
if(ic!=="ok")process.exit(1)' "$S/data/resident.db" "$BASE/data/resident.db" || { echo "FAIL: database check"; exit 1; }
# throw-away boot: only these variables, nothing from resident.env
env -i PATH="$PATH" HOME="$S" NODE_ENV=production RESIDENT_ROOT="$BASE/app" RESIDENT_DATA_DIR="$BASE/app/data" RESIDENT_DB_PATH="$S/data/resident.db" \
  RESIDENT_SELF_DIR="$S/data/self" HOST=127.0.0.1 PORT="$PORT" TMPDIR="$S/tmp" RESIDENT_PANEL_PASSWORD=restore-test-only \
  node "$BASE/app/server.mjs" > "$S/app.log" 2>&1 &
PID=$!
ok=no; for _ in $(seq 1 30); do sleep 1; [ "$(curl -s -m 3 -o /dev/null -w '%{http_code}' "http://127.0.0.1:$PORT/api/health")" = 200 ] && { ok=yes; break; }; done
if [ "$ok" != yes ]; then echo "FAIL: restored copy did not answer"; tail -5 "$S/app.log"; exit 1; fi
curl -s -m 5 "http://127.0.0.1:$PORT/api/stats" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{try{const j=JSON.parse(s);console.log("restored copy answers: day",j.day??j.world?.day??"?","| provider",j.provider?.name??j.mind?.provider??"?")}catch{console.log("health ok (stats not JSON)")}})'
echo "PASS: the newest backup restores, checks out and boots"
