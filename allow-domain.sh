#!/usr/bin/env bash
# Escape hatch: temporarily open an extra domain for the sandbox.
#   ./allow-domain.sh example.com
# Appends to squid-allowlist.local.txt (gitignored) and restarts squid.
# Entries persist until you remove them from the file and restart again.
# (Restart, not HUP: squid's reconfigure can read a stale view of the
# bind-mounted file under Docker Desktop's VirtioFS. A restart takes ~1s
# and squid holds no state worth preserving.)
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
LOCAL_LIST="${SCRIPT_DIR}/squid-allowlist.local.txt"

domain="${1:?usage: allow-domain.sh <domain>}"

echo ".${domain#.}" >> "$LOCAL_LIST"
docker restart pi-http-proxy >/dev/null
echo "allowed .${domain#.} (remove it from ${LOCAL_LIST##*/} and 'docker restart pi-http-proxy' to revoke)"
