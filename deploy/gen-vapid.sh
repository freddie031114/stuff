#!/usr/bin/env bash
# Generates the Web Push (VAPID) key pair ON THE SERVER and appends it to /etc/resident/resident.env (mode 600).
# The private key is never printed. Safe to re-run: does nothing if keys already exist.
# Usage (as root on the server):  /opt/resident/bin/gen-vapid.sh   [restart the service afterwards]
set -eu
ENV_FILE="${RESIDENT_ENV_FILE:-/etc/resident/resident.env}"
if grep -q '^RESIDENT_VAPID_PRIVATE=' "$ENV_FILE" 2>/dev/null; then echo "VAPID keys already present: nothing to do."; exit 0; fi
NODE="$(command -v node || true)"
for c in /opt/resident/node/bin/node /opt/resident/runtime/bin/node /usr/local/bin/node; do [ -z "$NODE" ] && [ -x "$c" ] && NODE="$c"; done
[ -n "$NODE" ] || { echo "node not found" >&2; exit 1; }
KEYS="$("$NODE" -e '
const c=require("crypto");const {publicKey,privateKey}=c.generateKeyPairSync("ec",{namedCurve:"prime256v1"});
const j=privateKey.export({format:"jwk"});const u=Buffer.concat([Buffer.from([4]),Buffer.from(j.x,"base64url"),Buffer.from(j.y,"base64url")]);
console.log(u.toString("base64url")+" "+j.d)')"
umask 077
printf 'RESIDENT_VAPID_PUBLIC=%s\nRESIDENT_VAPID_PRIVATE=%s\n' "${KEYS%% *}" "${KEYS##* }" >> "$ENV_FILE"
chmod 600 "$ENV_FILE"
echo "VAPID keys added to $ENV_FILE (public key: ${KEYS%% *})"
