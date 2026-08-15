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

# Shared pi config comes straight from the host's ~/.pi, so the same
# settings/models/auth are loaded whether pi runs sandboxed or directly on
# the host. Note this is necessarily read-write (pi writes auth.json,
# run-history.jsonl, agent/npm/) — a hijacked agent could therefore edit
# config that host pi later loads.
PI_CONFIG="${HOME}/.pi"
mkdir -p "$PI_CONFIG"

# Per-workspace volumes keyed by the absolute path of $PWD: tool caches and
# agent sessions stay isolated per project. The sessions volume mounts over
# ~/.pi/agent/sessions so sandbox sessions never mix with the host's and
# one hijacked workspace can't read another's history.
WORKSPACE_HASH=$(printf '%s' "$PWD" | shasum -a 256 | cut -c1-12)
TOOLS_VOLUME="pi-tools-${WORKSPACE_HASH}"
SESSIONS_VOLUME="pi-sessions-${WORKSPACE_HASH}"

# The nix store lives in a volume so the agent can `nix develop` against the
# project's own flake. Docker only seeds a volume from the image on first use,
# so the name is keyed to the image ID: rebuilding the base image gets a fresh
# store that matches it, instead of /bin symlinks dangling into paths the old
# volume never had. Prune stale ones with:
#   docker volume ls -q --filter name=pi-nix- | xargs -r docker volume rm
#
# Unlike the tools and sessions volumes this one is shared across workspaces.
# Store paths are input-addressed and nix trusts its own database, so a hijacked
# agent in one project could plant a path another project later resolves to.
# That's a smaller hole than the read-write ~/.pi mount above, and the
# alternative is re-downloading a multi-GB store per project. Append
# "-${WORKSPACE_HASH}" here if you'd rather pay that.
IMAGE_ID=$(docker image inspect --format '{{.Id}}' "$PI_IMAGE" 2>/dev/null | cut -d: -f2 | cut -c1-12) || true
if [ -z "${IMAGE_ID:-}" ]; then
  echo "image ${PI_IMAGE} not found — run ${SCRIPT_DIR}/build.sh first" >&2
  exit 1
fi
NIX_VOLUME="pi-nix-${IMAGE_ID}"

# Note: nix builds from source under TMPDIR, and the /tmp tmpfs below counts
# against --memory. Most things substitute from cache.nixos.org, but raise it
# if a project's flake actually compiles something large.
#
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
  -e PATH=/root/.tools/pnpm-global:/root/.tools/npm-global/bin:/root/.tools/xdg/state/nix/profile/bin:/bin:/usr/bin \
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
  -v "${NIX_VOLUME}":/nix \
  -v "${PI_CONFIG}":/root/.pi \
  -v "${SESSIONS_VOLUME}":/root/.pi/agent/sessions \
  -v "${TOOLS_VOLUME}":/root/.tools \
  "$PI_IMAGE" "$@"
