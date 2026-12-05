#!/usr/bin/env bash
set -euo pipefail

LLM_PROXY=pi-llm-proxy
TYR_PROXY=pi-tyranitar-proxy
WEB_PROXY=pi-http-proxy
PI_IMAGE="pi-frontend:latest"

# Hosts that must bypass squid and go straight to a socat proxy. `tyranitar`
# is a network alias for pi-tyranitar-proxy (set further down) so the
# host's ~/.pi/agent/models.json baseUrl works unchanged inside the sandbox;
# without it here the LLM request is handed to squid, which denies it.
NO_PROXY_HOSTS="${LLM_PROXY},${TYR_PROXY},tyranitar,localhost,127.0.0.1"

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

IMAGE_ID=$(docker image inspect --format '{{.Id}}' "$PI_IMAGE" 2>/dev/null | cut -d: -f2 | cut -c1-12) || true
if [ -z "${IMAGE_ID:-}" ]; then
  echo "image ${PI_IMAGE} not found — run ${SCRIPT_DIR}/build.sh first" >&2
  exit 1
fi

# Everything the agent can write, and the network it sits on, is per
# workspace (keyed by the absolute path of $PWD). A hijacked agent in one
# project must not be able to leave behind anything that runs or is read in
# another project: no shared writable volume, no shared config, no shared
# network. Workspaces share only the read-only image and the proxies.
WORKSPACE_HASH=$(printf '%s' "$PWD" | shasum -a 256 | cut -c1-12)
NETWORK="pi-sandbox-${WORKSPACE_HASH}"
CONFIG_VOLUME="pi-config-${WORKSPACE_HASH}"
SESSIONS_VOLUME="pi-sessions-${WORKSPACE_HASH}"
TOOLS_VOLUME="pi-tools-${WORKSPACE_HASH}"

# The nix store lives in a volume so the agent can `nix develop` against the
# project's own flake. Docker only seeds a volume from the image on first use,
# so the name is keyed to the image ID: rebuilding the base image gets a fresh
# store that matches it, instead of /bin symlinks dangling into paths the old
# volume never had.
#
# It must not be shared between workspaces: the image's own tools (pi, node,
# bash, git) run from this volume, and root in the container can chmod and
# rewrite any store path, so one project's agent could otherwise swap out pi
# for every other project. The cost is a ~1 GB local copy from the image per
# workspace, plus each workspace downloading its own dev-shell packages.
# Prune volumes from old images or old projects with e.g.:
#   docker volume ls -q --filter name=pi-nix- | xargs -r docker volume rm
NIX_VOLUME="pi-nix-${IMAGE_ID}-${WORKSPACE_HASH}"

# pi's config dir is the per-workspace CONFIG_VOLUME, not the host's ~/.pi.
# Each launch overwrites models.json and settings.json in it with the host's
# ~/.pi/agent copies, so that is the one place to edit them (changes made
# inside the sandbox, with /settings or `pi install`, last only until the
# next launch). Everything else pi keeps there — installed package files,
# trust decisions, auth — lives only in this workspace's volume. The copy
# runs in a throwaway container so the agent itself never sees the host
# directory.
#
# Two settings survive the overwrite: lastChangelogVersion and
# extensionChangelogVersions, where pi records which changelogs (its own and
# each package's) it has already shown. Resetting the first would show the
# same "What's New" on every launch; resetting the second would make every
# package look new, so pi would never show a package's changelog after an
# upgrade. Kept, each workspace shows each changelog once, as pi intends.
#
# The `packages` list in the host's settings.json is the base set of
# packages for every workspace; manage it with pi-packages.sh. pi installs
# each listed package that's missing when it starts, so adding a package to
# the list is all it takes. pi-packages.sh pins each entry to a version
# (npm:pi-subagents@0.90.0): pi installs exactly that version, and installs
# the new one when the pin changes, so every workspace runs the same code.
# Unpinned, pi installs whatever is newest on the day each workspace first
# starts, and a newer package can require a newer pi than the image has
# (pi-subagents 0.90 fails to load on pi 0.84).
PI_TEMPLATE="${HOME}/.pi/agent"
mkdir -p "$PI_TEMPLATE"
docker run --rm -i --network none --read-only --cap-drop=ALL \
  --security-opt=no-new-privileges \
  -v "${PI_TEMPLATE}":/src:ro \
  -v "${CONFIG_VOLUME}":/dst \
  --entrypoint node "$PI_IMAGE" - <<'EOF'
const fs = require("fs");
const read = (path) => (fs.existsSync(path) ? fs.readFileSync(path, "utf8") : null);

const models = read("/src/models.json");
if (models !== null) fs.writeFileSync("/dst/models.json", models);

const hostSettings = read("/src/settings.json");
if (hostSettings !== null) {
  const settings = JSON.parse(hostSettings);
  let workspace = {};
  try {
    workspace = JSON.parse(read("/dst/settings.json")) ?? {};
  } catch {} // no settings.json in the volume yet, or the agent broke it
  for (const key of ["lastChangelogVersion", "extensionChangelogVersions"]) {
    if (workspace[key] !== undefined) settings[key] = workspace[key];
  }
  fs.writeFileSync("/dst/settings.json", JSON.stringify(settings, null, 2) + "\n");
}
EOF

# One internal network per workspace, with the three proxies attached.
# Docker lets every container on a network reach every other one, so a
# shared network would let one project's agent connect to whatever another
# project's agent is serving.
docker network inspect "$NETWORK" >/dev/null 2>&1 \
  || docker network create --internal "$NETWORK" >/dev/null

attached() { docker network inspect -f '{{range .Containers}}{{.Name}} {{end}}' "$NETWORK"; }

# Remove the network when the last agent on it exits. Another session in
# the same workspace may still be using it, so leave it alone if anything
# besides the proxies is attached.
cleanup() {
  local c
  for c in $(attached 2>/dev/null); do
    case "$c" in "$LLM_PROXY" | "$TYR_PROXY" | "$WEB_PROXY") ;; *) return 0 ;; esac
  done
  for c in "$LLM_PROXY" "$TYR_PROXY" "$WEB_PROXY"; do
    docker network disconnect -f "$NETWORK" "$c" >/dev/null 2>&1 || true
  done
  docker network rm "$NETWORK" >/dev/null 2>&1 || true
}
trap cleanup EXIT

connect_proxy() { # <container> [alias]
  case " $(attached) " in *" $1 "*) return 0 ;; esac
  docker network connect ${2:+--alias "$2"} "$NETWORK" "$1"
}
connect_proxy "$LLM_PROXY"
connect_proxy "$TYR_PROXY" tyranitar
connect_proxy "$WEB_PROXY"

# Note: nix builds from source under TMPDIR, and the /tmp tmpfs below counts
# against --memory. Most things substitute from cache.nixos.org, but raise it
# if a project's flake actually compiles something large.
#
# --dns 127.0.0.1: Docker's embedded DNS still resolves container names
# (the proxies), but forwards external lookups to a dead upstream, closing
# the DNS-exfiltration channel. Proxied tools never resolve locally — they
# hand hostnames to squid via CONNECT.
#
# CARGO_HOME/RUSTUP_HOME: rust comes from a project's own flake, not the
# image, and cargo's default ~/.cargo is on the read-only rootfs. Point both
# at the tools volume so the registry cache survives across runs instead of
# landing in the /tmp tmpfs (which counts against --memory). CARGO_HTTP_PROXY
# sets cargo's own http.proxy config instead of leaving it to libcurl's
# env-var parsing; mostly redundant with http_proxy, but it's what cargo
# documents and it costs nothing to be explicit.
docker run -it --rm \
  --init \
  --network "$NETWORK" \
  --dns 127.0.0.1 \
  -e HTTP_PROXY="http://${WEB_PROXY}:3128" \
  -e HTTPS_PROXY="http://${WEB_PROXY}:3128" \
  -e http_proxy="http://${WEB_PROXY}:3128" \
  -e https_proxy="http://${WEB_PROXY}:3128" \
  -e NO_PROXY="$NO_PROXY_HOSTS" \
  -e no_proxy="$NO_PROXY_HOSTS" \
  -e HOME=/root \
  -e NPM_CONFIG_PREFIX=/root/.tools/npm-global \
  -e NPM_CONFIG_CACHE=/root/.tools/npm-cache \
  -e XDG_DATA_HOME=/root/.tools/xdg/data \
  -e XDG_STATE_HOME=/root/.tools/xdg/state \
  -e XDG_CACHE_HOME=/root/.tools/xdg/cache \
  -e XDG_CONFIG_HOME=/root/.tools/xdg/config \
  -e PNPM_HOME=/root/.tools/pnpm-global \
  -e CARGO_HOME=/root/.tools/cargo \
  -e RUSTUP_HOME=/root/.tools/rustup \
  -e CARGO_HTTP_PROXY="http://${WEB_PROXY}:3128" \
  -e PATH=/root/.tools/pnpm-global:/root/.tools/npm-global/bin:/root/.tools/cargo/bin:/root/.tools/xdg/state/nix/profile/bin:/bin:/usr/bin \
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
  -v "${CONFIG_VOLUME}":/root/.pi/agent \
  -v "${SESSIONS_VOLUME}":/root/.pi/agent/sessions \
  -v "${TOOLS_VOLUME}":/root/.tools \
  "$PI_IMAGE" "$@"
