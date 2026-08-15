#!/usr/bin/env bash
set -euo pipefail

INTERNAL=pi-sandbox
LLM_PROXY=pi-llm-proxy
TYR_PROXY=pi-tyranitar-proxy
WEB_PROXY=pi-http-proxy
PI_IMAGE="pi-frontend:latest"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

# Never mount the sandbox's own config into the sandbox: an agent that can
# edit run-agent.sh / squid.conf escapes on the next launch.
case "${SCRIPT_DIR}/" in
  "${PWD}/"*)
    echo "refusing to run: workspace ${PWD} contains the sandbox config (${SCRIPT_DIR})" >&2
    exit 1
    ;;
esac

# The local allowlist is gitignored, but squid mounts it — make sure it
# exists as a file (Docker would otherwise create it as a directory).
# `.invalid` is an RFC 2606 reserved TLD: valid ACL syntax, matches nothing.
LOCAL_ALLOWLIST="${SCRIPT_DIR}/squid-allowlist.local.txt"
[ -f "$LOCAL_ALLOWLIST" ] || printf '# added by allow-domain.sh\n.invalid\n' > "$LOCAL_ALLOWLIST"

docker compose -f "${SCRIPT_DIR}/docker-compose.yml" up -d --wait

# Per-workspace volumes keyed by the absolute path of $PWD: tool caches and
# agent sessions stay isolated per project, while pi-state (settings/auth)
# is shared. The sessions volume mounts over the sessions dir inside
# pi-state so one hijacked workspace can't read another's history.
WORKSPACE_HASH=$(printf '%s' "$PWD" | shasum -a 256 | cut -c1-12)
TOOLS_VOLUME="pi-tools-${WORKSPACE_HASH}"
SESSIONS_VOLUME="pi-sessions-${WORKSPACE_HASH}"

# --dns 127.0.0.1: Docker's embedded DNS still resolves container names
# (the proxies), but forwards external lookups to a dead upstream, closing
# the DNS-exfiltration channel. Proxied tools never resolve locally — they
# hand hostnames to squid via CONNECT.
docker run -it --rm \
  --init \
  --network "$INTERNAL" \
  --dns 127.0.0.1 \
  -e HTTP_PROXY="http://${WEB_PROXY}:3128" \
  -e HTTPS_PROXY="http://${WEB_PROXY}:3128" \
  -e http_proxy="http://${WEB_PROXY}:3128" \
  -e https_proxy="http://${WEB_PROXY}:3128" \
  -e NO_PROXY="${LLM_PROXY},${TYR_PROXY},localhost,127.0.0.1" \
  -e no_proxy="${LLM_PROXY},${TYR_PROXY},localhost,127.0.0.1" \
  -e HOME=/root \
  -e NPM_CONFIG_PREFIX=/root/.tools/npm-global \
  -e NPM_CONFIG_CACHE=/root/.tools/npm-cache \
  -e XDG_DATA_HOME=/root/.tools/xdg/data \
  -e XDG_STATE_HOME=/root/.tools/xdg/state \
  -e XDG_CACHE_HOME=/root/.tools/xdg/cache \
  -e XDG_CONFIG_HOME=/root/.tools/xdg/config \
  -e PNPM_HOME=/root/.tools/pnpm-global \
  -e PATH=/root/.tools/pnpm-global:/root/.tools/npm-global/bin:/bin:/usr/bin \
  --read-only \
  --tmpfs /tmp:size=512m \
  --tmpfs /run:size=64m \
  --tmpfs /root/.local:size=64m \
  --tmpfs /root/.cache:size=64m \
  --tmpfs /root/.config:size=16m \
  --cap-drop=ALL \
  --security-opt=no-new-privileges \
  --pids-limit=512 \
  --memory=8g --memory-swap=8g \
  --cpus=4 \
  -v "$PWD":/workspace:cached \
  -v pi-state:/root/.pi \
  -v "${SESSIONS_VOLUME}":/root/.pi/agent/sessions \
  -v "${TOOLS_VOLUME}":/root/.tools \
  "$PI_IMAGE" "$@"
