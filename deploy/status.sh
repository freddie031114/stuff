#!/usr/bin/env bash
# A plain-language health check. Read-only.
BASE="${RESIDENT_BASE:-/opt/resident}"
PORT="$(systemctl show resident -p Environment 2>/dev/null | tr ' ' '\n' | sed -n 's/^PORT=//p' | head -n1)"; PORT="${PORT:-8088}"
echo "Service:   $(systemctl is-active resident 2>/dev/null || true)   (enabled: $(systemctl is-enabled resident 2>/dev/null || true))"
MEM="$(systemctl show resident -p MemoryCurrent --value 2>/dev/null || echo 0)"
if [ "$MEM" != "[not set]" ] && [ -n "$MEM" ]; then echo "Memory:    $((MEM / 1048576)) MB of the 450 MB limit"; fi
free -m | awk 'NR==2 {printf "Machine:   %d MB used of %d MB", $3, $2} NR==3 {printf "  | swap %d MB used of %d MB\n", $3, $2}'
echo "Uptime:    $(uptime -p 2>/dev/null)"
if curl -fsS "http://127.0.0.1:$PORT/api/health" 2>/dev/null; then echo; else echo "Health:    NOT answering on port $PORT"; fi
[ -f "$BASE/data/resident.db" ] && echo "Database:  $(du -h "$BASE/data/resident.db" | cut -f1)"
LAST="$(find "$BASE/backups" -maxdepth 1 -name "resident-*.db.gz" -printf "%T@ %p\n" 2>/dev/null | sort -rn | head -n1 | cut -d" " -f2-)"; echo "Backup:    ${LAST:-none yet}"
echo "Other things listening (for your information; not touched): $(ss -ltnH 2>/dev/null | awk '{print $4}' | sed 's/.*://' | sort -n | uniq | tr '\n' ' ')"
echo "--- last log lines ---"; journalctl -u resident -n 8 --no-pager 2>/dev/null | cut -c1-160
