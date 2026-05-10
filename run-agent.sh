#!/usr/bin/env bash
set -euo pipefail

INTERNAL=pi-sandbox
EGRESS=pi-egress

LLM_PROXY=pi-llm-proxy
TYR_PROXY=pi-tyranitar-proxy
WEB_PROXY=pi-http-proxy

# Proxy images pinned by digest. To bump:
#   docker pull <image:tag>
#   docker inspect --format='{{index .RepoDigests 0}}' <image:tag>
# Pinned 2026-05-09 against alpine/socat:latest and ubuntu/squid:latest.
SOCAT_IMAGE="alpine/socat@sha256:a26f4bcee25ad4a4096ce91e596c0a2fffcbb51f7fd198dd87a5c86eae66f0e1"
SQUID_IMAGE="ubuntu/squid@sha256:6a097f68bae708cedbabd6188d68c7e2e7a38cedd05a176e1cc0ba29e3bbe029"
PI_IMAGE="pi-frontend:latest"

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
SQUID_CONF="${SCRIPT_DIR}/squid.conf"

docker network inspect "$INTERNAL" >/dev/null 2>&1 \
  || docker network create --internal "$INTERNAL"
docker network inspect "$EGRESS" >/dev/null 2>&1 \
  || docker network create "$EGRESS"

# Hardening flags applied to every long-lived proxy container.
proxy_hardening=(
  --restart=unless-stopped
  --cap-drop=ALL
  --security-opt=no-new-privileges
  --pids-limit=128
  --memory=256m --memory-swap=256m
  --log-opt max-size=10m --log-opt max-file=3
)

# Idempotent: leave a healthy container alone, otherwise recreate. We treat
# a container as healthy only if it is running AND has never restarted —
# otherwise --restart=unless-stopped can hide a crash loop behind a brief
# "Up" window in `docker ps` and we'd never apply config changes.
ensure_proxy() {
  local name="$1"; shift
  local state
  state=$(docker inspect --format '{{.State.Status}} {{.RestartCount}}' "$name" 2>/dev/null || echo "missing 0")
  if [ "$state" = "running 0" ]; then return 0; fi
  docker rm -f "$name" >/dev/null 2>&1 || true
  docker run -d --name "$name" "${proxy_hardening[@]}" "$@" >/dev/null
}

# llm-proxy stays on the internal sandbox: host.docker.internal resolves
# to the bridge gateway, which is reachable from --internal networks.
# (If this fails on Docker Desktop, switch --network to "$EGRESS" and add
#  `docker network connect "$INTERNAL" "$LLM_PROXY"` underneath.)
ensure_proxy "$LLM_PROXY" \
  --network "$EGRESS" \
  --read-only \
  --add-host=host.docker.internal:host-gateway \
  "$SOCAT_IMAGE" \
  TCP-LISTEN:1234,fork,reuseaddr TCP:host.docker.internal:1234
docker network connect "$INTERNAL" "$LLM_PROXY" 2>/dev/null || true

# tyr-proxy needs egress to route to the Tailscale CGNAT address via the
# host's tailscale0 interface, so it bridges both networks.
ensure_proxy "$TYR_PROXY" \
  --network "$EGRESS" \
  --read-only \
  --add-host=tyranitar:100.102.242.29 \
  "$SOCAT_IMAGE" \
  TCP-LISTEN:8000,fork,reuseaddr TCP:tyranitar:8000
docker network connect "$INTERNAL" "$TYR_PROXY" 2>/dev/null || true

# Squid forward proxy with destination ACLs that block the host, LAN,
# Tailscale CGNAT, link-local/metadata, multicast, and IPv6 ULA. Squid
# evaluates dst ACLs against the resolved IP, so DNS rebinding to a
# private range is rejected at request time.
ensure_proxy "$WEB_PROXY" \
  --network "$EGRESS" \
  --read-only \
  --user 13:13 \
  --entrypoint=/usr/sbin/squid \
  --tmpfs /var/spool/squid:size=64m,uid=13,gid=13 \
  --tmpfs /var/log/squid:size=16m,uid=13,gid=13 \
  --tmpfs /var/run:size=8m,uid=13,gid=13 \
  -v "${SQUID_CONF}:/etc/squid/squid.conf:ro" \
  "$SQUID_IMAGE" \
  -N
docker network connect "$INTERNAL" "$WEB_PROXY" 2>/dev/null || true

# Per-workspace tools volume keyed by the absolute path of $PWD so each
# project keeps its own dependency caches & global installs across sessions
# without sharing state with other projects.
WORKSPACE_HASH=$(printf '%s' "$PWD" | shasum -a 256 | cut -c1-12)
TOOLS_VOLUME="pi-tools-${WORKSPACE_HASH}"

docker run -it --rm \
  --network "$INTERNAL" \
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
  -v "${TOOLS_VOLUME}":/root/.tools \
  "$PI_IMAGE" "$@"
