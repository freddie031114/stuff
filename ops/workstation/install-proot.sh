#!/usr/bin/env bash
# OWNER-RUN, once. Installs the official `proot` (fake root without real privileges) for the Resident's computer.
# Pinned: proot v5.5.0 from https://github.com/proot-me/proot/releases (the project's own release, with its SHA256SUMS).
# It goes into the Resident's own area ($WS_HOME/bin), not your home or any secret, and the install stops if the checksum does not match.
#   ops/workstation/install-proot.sh
set -eu
VER=v5.5.0; WS_HOME="${WS_HOME:-$HOME/workstation}"; D="$WS_HOME/bin"; T="$(mktemp -d)"; trap 'rm -rf "$T"' EXIT
mkdir -p "$D"
curl -fsSL -m 60 -o "$T/SHA256SUMS" "https://github.com/proot-me/proot/releases/download/$VER/SHA256SUMS"
curl -fsSL -m 180 -o "$T/proot" "https://github.com/proot-me/proot/releases/download/$VER/proot"
want="$(awk '$2=="proot"||$2=="*proot"{print $1}' "$T/SHA256SUMS")"; got="$(sha256sum "$T/proot" | awk '{print $1}')"
[ -n "$want" ] && [ "$want" = "$got" ] || { echo "CHECKSUM MISMATCH (want '$want', got '$got'): not installed"; exit 1; }
install -m 0755 "$T/proot" "$D/proot"
"$D/proot" --version 2>&1 | head -2 || true
echo "installed $D/proot ($VER, sha256 $got). Tell Claude: it will then switch the Resident's machine to fake-root and test it."
