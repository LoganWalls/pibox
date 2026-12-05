#!/usr/bin/env bash
# pibox: run the pi coding agent in a locked-down Docker sandbox, one per
# project folder. `pb help` lists the commands; README.md gives the overview.
set -euo pipefail

# The repo, found through the ~/.local/bin/pb symlink.
ROOT="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")" && pwd -P)"
SANDBOX="${ROOT}/sandbox"

# Host-side config, which no sandbox ever sees (see check_workspace).
# settings.json and models.json are pi's own files, copied into every
# sandbox at launch; allowed-domains.txt is mounted into squid.
CONFIG_DIR="${XDG_CONFIG_HOME:-${HOME}/.config}/pibox"
SETTINGS="${CONFIG_DIR}/settings.json"
ALLOWED="${CONFIG_DIR}/allowed-domains.txt"

IMAGE="pibox:latest"
LLM_PROXY=pibox-llm-proxy
TYR_PROXY=pibox-tyranitar-proxy
WEB_PROXY=pibox-http-proxy

WORKSPACE="$(pwd -P)"

usage() {
  cat <<'EOF'
pb: run the pi coding agent in a sandbox for the current folder

  pb                           start pi in this folder's sandbox
  pb run <command> [<arg>...]  run another command there, e.g. pb run bash

  pb pkg list                  list the base packages every sandbox loads
  pb pkg add <pkg>[@<ver>]...  add packages (newest usable version if none given)
  pb pkg remove <pkg>...       remove packages
  pb pkg upgrade [<pkg>...]    move packages to the newest usable version (all if none named)

  pb allow                     list the extra domains sandboxes may reach
  pb allow <domain>...         allow these domains and their subdomains
  pb allow --remove <domain>...

  pb build                     build the image, then delete nix volumes of older images
  pb update                    update nixpkgs, pi and the other flake inputs, then build
  pb status                    show the image, proxies, sandboxes and this folder's volumes
  pb stop                      stop the proxies (refused while a sandbox runs)
  pb clean                     delete nix volumes of older images

Config is in ~/.config/pibox: settings.json and models.json are copied into
every sandbox at launch, and allowed-domains.txt holds the extra domains.
EOF
}

die() {
  echo "pb: $*" >&2
  exit 1
}

no_args() { [ "$#" -eq 0 ] || die "unexpected argument: $1 (see pb help)"; }

compose() {
  PIBOX_ALLOWED_DOMAINS="$ALLOWED" docker compose -f "${SANDBOX}/docker-compose.yml" "$@"
}

# Both files are bind-mounted, and Docker would create a missing source as
# a directory.
ensure_config() {
  mkdir -p "$CONFIG_DIR"
  [ -f "$SETTINGS" ] || printf '{}\n' >"$SETTINGS"
  [ -f "$ALLOWED" ] || printf '# Extra domains sandboxes may reach; manage with `pb allow`.\n' >"$ALLOWED"
}

image_id() {
  docker image inspect --format '{{.Id}}' "$IMAGE" 2>/dev/null | cut -d: -f2 | cut -c1-12 || true
}

ensure_image() {
  if [ -z "$(image_id)" ]; then
    echo "pb: ${IMAGE} isn't built yet; building it first." >&2
    cmd_build
  fi
}

# ---------------------------------------------------------------- image

cmd_build() {
  echo ">>> Building ${IMAGE} with nix inside a builder container..."
  # The export stage holds only image.tar.gz: unpack it from the build's tar
  # output straight into docker load.
  docker build -f "${SANDBOX}/Dockerfile.builder" --target export --output type=tar,dest=- "$ROOT" |
    tar -xOf - image.tar.gz | docker load
  clean_nix_volumes
}

cmd_update() {
  echo ">>> Updating the flake inputs..."
  # In a throwaway nix container that sees the flake read-only; the new lock
  # comes back on stdout, and flake.lock changes only if that succeeds.
  local lock
  lock="$(docker run --rm -v "${ROOT}:/src:ro" nixos/nix:latest sh -c '
    mkdir /tmp/flake && cp /src/flake.nix /src/flake.lock /tmp/flake/ && cd /tmp/flake &&
    nix --extra-experimental-features "nix-command flakes" flake update >&2 && cat flake.lock')"
  printf '%s\n' "$lock" >"${ROOT}/flake.lock"
  cmd_build
}

# Each folder gets a nix volume per image (see cmd_launch). Once the image
# changes, the old ones are never used again.
clean_nix_volumes() {
  local current vol found=0
  current="$(image_id)"
  for vol in $(docker volume ls -q --filter name=pibox-nix-); do
    [[ "$vol" == pibox-nix-* ]] || continue
    if [ -n "$current" ] && [[ "$vol" == "pibox-nix-${current}-"* ]]; then continue; fi
    found=1
    if docker volume rm "$vol" >/dev/null 2>&1; then
      echo "deleted  $vol"
    else
      echo "kept     $vol (a running sandbox uses it)"
    fi
  done
  [ "$found" = 1 ] || echo "No nix volumes from older images."
}

# ------------------------------------------------------------- packages

# The `packages` list in settings.json is the base set every sandbox loads:
# pi installs each listed package it doesn't have when it starts. Entries
# are pinned to a version (npm:pi-subagents@0.90.0): pi installs exactly
# that, and installs the new one when the pin changes, so every sandbox runs
# the same code. Unpinned, pi installs whatever is newest on the day each
# sandbox first starts, and a newer package can need a newer pi than the
# image has.
#
# The work runs in a throwaway container (for the image's node and npm)
# that sees only settings.json. npm only resolves versions from registry
# metadata there and never downloads or runs package code, so the container
# uses Docker's default network, not the sandbox proxies.
cmd_pkg() {
  [ "$#" -gt 0 ] || die "usage: pb pkg list|add|remove|upgrade (see pb help)"
  ensure_config
  ensure_image
  docker run --rm -i --read-only --cap-drop=ALL --security-opt=no-new-privileges \
    --tmpfs /tmp:size=256m \
    -e HOME=/tmp \
    -e NPM_CONFIG_CACHE=/tmp/npm-cache \
    -e NPM_CONFIG_UPDATE_NOTIFIER=false \
    -v "${SETTINGS}":/settings.json \
    --entrypoint node "$IMAGE" - "$@" <<'EOF'
const fs = require("fs");
const { spawnSync } = require("child_process");

const USAGE = "usage: pb pkg list|add|remove|upgrade (see pb help)";

const die = (msg) => {
  console.error(`pb: ${msg}`);
  process.exit(1);
};

const settings = JSON.parse(fs.readFileSync("/settings.json", "utf8"));
const packages = Array.isArray(settings.packages) ? settings.packages : [];

// Entries are "npm:name@1.2.3" or { source: "npm:name@1.2.3", ...filters }.
const sourceOf = (entry) => (typeof entry === "string" ? entry : entry?.source);
const withSource = (entry, source) => (typeof entry === "string" ? source : { ...entry, source });

// "@scope/name@1.2.3" -> ["@scope/name", "1.2.3"]; the version may be "".
function splitSpec(spec) {
  const at = spec.indexOf("@", 1);
  return at === -1 ? [spec, ""] : [spec.slice(0, at), spec.slice(at + 1)];
}

// Package name of an npm entry in settings, or null for git/local sources.
function nameOf(entry) {
  const source = sourceOf(entry);
  return typeof source === "string" && source.startsWith("npm:") ? splitSpec(source.slice(4))[0] : null;
}

// Package name and version from a command-line argument.
function parseArg(arg) {
  const spec = arg.startsWith("npm:") ? arg.slice(4) : arg;
  if (!/^(@[\w.-]+\/)?[\w.-]+(@.*)?$/.test(spec)) {
    die(`${arg}: not an npm package name (add git or local packages to settings.json by hand)`);
  }
  return splitSpec(spec);
}

// The exact versions npm picks for [name, version] pairs ("" = newest),
// found the way pi installs packages inside the sandbox: an npm install in
// this container, which has the image's Node. Unless given a version, npm
// skips releases that declare they need a newer Node than that. Only the
// lockfile is written: npm reads registry metadata and runs no package code.
function resolve(specs) {
  const dir = fs.mkdtempSync("/tmp/resolve-");
  fs.writeFileSync(`${dir}/package.json`, "{}");
  const result = spawnSync(
    "npm",
    ["install", "--package-lock-only", "--ignore-scripts", "--legacy-peer-deps", "--no-audit", "--no-fund",
      ...specs.map(([name, version]) => (version ? `${name}@${version}` : name))],
    { cwd: dir, encoding: "utf8" },
  );
  const lines = result.stderr.split("\n");
  if (result.status !== 0) {
    const errors = lines.filter((l) => l.startsWith("npm error") && !l.includes("A complete log"));
    const reason =
      errors.find((l) => /could not be found|is not in this registry|No matching version/.test(l)) ||
      errors.join("\n");
    die(`lookup failed: ${reason.replace(/^npm error (404|notarget)?\s*(The requested resource )?/, "")}`);
  }
  const engineWarnings = lines.filter((l) => l.includes("EBADENGINE"));
  if (engineWarnings.length) {
    console.error(`warning: needs a different Node than the image's ${process.version}:`);
    for (const l of engineWarnings) console.error(`  ${l.replace(/^npm warn EBADENGINE ?/, "")}`);
  }
  const lock = JSON.parse(fs.readFileSync(`${dir}/package-lock.json`, "utf8"));
  return specs.map(([name]) => lock.packages[`node_modules/${name}`].version);
}

const indexOf = (name) => packages.findIndex((entry) => nameOf(entry) === name);
let changed = false;

// Pin `name` to `version`, replacing its entry or adding a new one.
function pin(name, version) {
  const source = `npm:${name}@${version}`;
  const i = indexOf(name);
  if (i === -1) {
    packages.push(source);
    console.log(`added    ${source}`);
  } else if (sourceOf(packages[i]) === source) {
    console.log(`kept     ${source}`);
    return;
  } else {
    console.log(`changed  ${sourceOf(packages[i])} -> ${source}`);
    packages[i] = withSource(packages[i], source);
  }
  changed = true;
}

const [command, ...args] = process.argv.slice(2);
switch (command) {
  case "list":
    if (args.length) die(USAGE);
    if (packages.length === 0) console.log("(no base packages)");
    for (const entry of packages) console.log(sourceOf(entry));
    break;
  case "add": {
    if (args.length === 0) die(USAGE);
    const specs = args.map(parseArg);
    resolve(specs).forEach((version, i) => pin(specs[i][0], version));
    break;
  }
  case "remove":
    if (args.length === 0) die(USAGE);
    for (const [name] of args.map(parseArg)) {
      const i = indexOf(name);
      if (i === -1) {
        console.error(`${name}: not in the list`);
        continue;
      }
      console.log(`removed  ${sourceOf(packages[i])}`);
      packages.splice(i, 1);
      changed = true;
    }
    break;
  case "upgrade": {
    const names = args.length ? args.map((a) => parseArg(a)[0]) : packages.map(nameOf).filter(Boolean);
    for (const name of names) if (indexOf(name) === -1) die(`${name}: not in the list (use pb pkg add)`);
    if (names.length === 0) break;
    resolve(names.map((name) => [name, ""])).forEach((version, i) => pin(names[i], version));
    break;
  }
  default:
    die(USAGE);
}

if (changed) {
  settings.packages = packages;
  fs.writeFileSync("/settings.json", JSON.stringify(settings, null, 2) + "\n");
  console.log("Sandboxes pick this up the next time they start.");
}
EOF
}

# -------------------------------------------------------------- domains

# Squid matches a leading-dot entry against the domain and every subdomain.
cmd_allow() {
  ensure_config
  if [ "$#" -eq 0 ]; then
    local listed
    listed="$(grep -vE '^[[:space:]]*(#|$)' "$ALLOWED" || true)"
    if [ -n "$listed" ]; then
      echo "$listed"
    else
      echo "(no extra domains; the baseline list is sandbox/squid-allowlist.txt)"
    fi
    return
  fi

  local remove=0 changed=0 arg domain
  if [ "$1" = "--remove" ]; then
    remove=1
    shift
    [ "$#" -gt 0 ] || die "usage: pb allow --remove <domain>..."
  fi
  for arg in "$@"; do
    domain="$(printf '%s' "${arg#.}" | tr '[:upper:]' '[:lower:]')"
    [[ "$domain" =~ ^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$ && "$domain" != *..* ]] ||
      die "${arg}: not a domain name (give it like example.com)"
    domain=".${domain}"
    if grep -qxF "$domain" "$ALLOWED"; then
      if [ "$remove" = 1 ]; then
        # Rewrite in place, keeping the file squid has mounted.
        local rest
        rest="$(grep -vxF "$domain" "$ALLOWED" || true)"
        printf '%s\n' "$rest" >"$ALLOWED"
        echo "removed  ${domain}"
        changed=1
      else
        echo "kept     ${domain}"
      fi
    elif [ "$remove" = 1 ]; then
      echo "${domain}: not in the list" >&2
    else
      echo "$domain" >>"$ALLOWED"
      echo "added    ${domain}"
      changed=1
    fi
  done

  [ "$changed" = 1 ] || return 0
  # Restart, not HUP: squid's reconfigure can read a stale view of the
  # bind-mounted file under Docker Desktop. A restart takes about a second
  # and squid holds no state worth keeping.
  if [ "$(docker inspect -f '{{.State.Running}}' "$WEB_PROXY" 2>/dev/null)" = true ]; then
    docker restart "$WEB_PROXY" >/dev/null
    echo "Running sandboxes see the change now."
  else
    echo "Sandboxes see the change the next time one starts."
  fi
}

# ---------------------------------------------------------------- state

running_sandboxes() {
  docker ps --filter label=pibox.workspace --format '{{.Label "pibox.workspace"}}'
}

cmd_status() {
  local id proxies sandboxes hash vols old=0 vol
  id="$(image_id)"
  if [ -n "$id" ]; then
    echo "image        ${IMAGE} (${id}): $(docker run --rm --network none --entrypoint /bin/bash "$IMAGE" \
      -c 'echo "pi $(pi --version), node $(node --version)"')"
  else
    echo "image        not built yet (pb build)"
  fi

  proxies="$(docker ps -a --filter label=com.docker.compose.project=pibox --format '{{.Names}} {{.State}}' | sort)"
  if [ -z "$proxies" ]; then
    echo "proxies      stopped"
  elif [ "$(grep -c ' running$' <<<"$proxies")" = 3 ]; then
    echo "proxies      running"
  else
    echo "proxies      $(tr '\n' ',' <<<"$proxies" | sed 's/,$//; s/,/, /g')"
  fi

  sandboxes="$(running_sandboxes)"
  if [ -z "$sandboxes" ]; then
    echo "sandboxes    none running"
  else
    echo "sandboxes    running in:"
    sed 's/^/               /' <<<"$sandboxes"
  fi

  hash="$(printf '%s' "$WORKSPACE" | shasum -a 256 | cut -c1-12)"
  vols="$(docker volume ls -q --filter "name=-${hash}" | sed -n "s/^pibox-\([a-z]*\)-.*${hash}\$/\1/p" | sort -u | tr '\n' ' ')"
  if [ -n "$vols" ]; then
    echo "this folder  volumes: ${vols% }"
  else
    echo "this folder  no sandbox yet"
  fi

  for vol in $(docker volume ls -q --filter name=pibox-nix-); do
    if [ -z "$id" ] || [[ "$vol" != "pibox-nix-${id}-"* ]]; then old=$((old + 1)); fi
  done
  [ "$old" = 0 ] || echo "old nix      ${old} volume(s) from older images (pb clean deletes them)"
  echo "config       ${CONFIG_DIR}"
}

cmd_stop() {
  local sandboxes
  sandboxes="$(running_sandboxes)"
  if [ -n "$sandboxes" ]; then
    echo "pb: the proxies are these sandboxes' only way out; quit them first:" >&2
    sed 's/^/  /' <<<"$sandboxes" >&2
    exit 1
  fi
  ensure_config
  compose down
}

# --------------------------------------------------------------- launch

within() { # <path> <dir>: is path dir itself or inside it?
  [ "$1" = "$2" ] || case "$1" in "${2%/}/"*) return 0 ;; *) return 1 ;; esac
}

# Never mount pibox's own files into a sandbox: an agent that could edit pb
# or the squid config would escape on the next launch, and one that could
# edit the base settings would put its own code into every other sandbox.
check_workspace() {
  local protected
  for protected in "$ROOT" "$(cd "$CONFIG_DIR" && pwd -P)"; do
    if within "$WORKSPACE" "$protected" || within "$protected" "$WORKSPACE"; then
      die "refusing to run in ${WORKSPACE}: it overlaps pibox's own files in ${protected}"
    fi
  done
}

cmd_launch() {
  ensure_config
  check_workspace
  ensure_image
  compose up -d --wait

  # Everything the agent can write, and the network it sits on, is per
  # folder (keyed by the folder's absolute path). A hijacked agent in one
  # project must not be able to leave behind anything that runs or is read
  # in another project: no shared writable volume, no shared config, no
  # shared network. Sandboxes share only the read-only image and the proxies.
  local hash config_vol sessions_vol tools_vol nix_vol
  hash="$(printf '%s' "$WORKSPACE" | shasum -a 256 | cut -c1-12)"
  NETWORK="pibox-${hash}"
  config_vol="pibox-config-${hash}"
  sessions_vol="pibox-sessions-${hash}"
  tools_vol="pibox-tools-${hash}"

  # The nix store lives in a volume so the agent can `nix develop` against
  # the project's own flake. Docker only seeds a volume from the image on
  # first use, so the name is keyed to the image ID: a rebuilt image gets a
  # fresh store that matches it, instead of /bin symlinks dangling into
  # paths the old volume never had.
  #
  # It must not be shared between folders: the image's own tools (pi, node,
  # bash, git) run from this volume, and root in the container can chmod
  # and rewrite any store path, so one project's agent could otherwise swap
  # out pi for every other project. The cost is a ~1 GB local copy from the
  # image per folder, plus each folder downloading its own dev-shell
  # packages.
  nix_vol="pibox-nix-$(image_id)-${hash}"

  # pi's config dir is the per-folder config volume, not anything on the
  # host. Each launch overwrites models.json and settings.json in it with
  # the copies in CONFIG_DIR, so that is the one place to edit them (changes
  # made inside the sandbox, with /settings or `pi install`, last only until
  # the next launch). Everything else pi keeps there (installed package
  # files, trust decisions, auth) lives only in this folder's volume. The
  # copy runs in a throwaway container so the agent itself never sees the
  # host directory.
  #
  # Two settings survive the overwrite: lastChangelogVersion and
  # extensionChangelogVersions, where pi records which changelogs (its own
  # and each package's) it has already shown. Resetting the first would show
  # the same "What's New" on every launch; resetting the second would make
  # every package look new, so pi would never show a package's changelog
  # after an upgrade. Kept, each folder shows each changelog once.
  docker run --rm -i --network none --read-only --cap-drop=ALL \
    --security-opt=no-new-privileges \
    -v "${CONFIG_DIR}":/src:ro \
    -v "${config_vol}":/dst \
    --entrypoint node "$IMAGE" - <<'EOF'
const fs = require("fs");
const read = (path) => (fs.existsSync(path) ? fs.readFileSync(path, "utf8") : null);

const models = read("/src/models.json");
if (models !== null) fs.writeFileSync("/dst/models.json", models);

const settings = JSON.parse(read("/src/settings.json"));
let sandbox = {};
try {
  sandbox = JSON.parse(read("/dst/settings.json")) ?? {};
} catch {} // no settings.json in the volume yet, or the agent broke it
for (const key of ["lastChangelogVersion", "extensionChangelogVersions"]) {
  if (sandbox[key] !== undefined) settings[key] = sandbox[key];
}
fs.writeFileSync("/dst/settings.json", JSON.stringify(settings, null, 2) + "\n");
EOF

  # One internal network per folder, with the three proxies attached.
  # Docker lets every container on a network reach every other one, so a
  # shared network would let one project's agent connect to whatever
  # another project's agent is serving.
  docker network inspect "$NETWORK" >/dev/null 2>&1 ||
    docker network create --internal "$NETWORK" >/dev/null
  trap cleanup EXIT
  connect_proxy "$LLM_PROXY"
  # `tyranitar` is an alias so models.json's baseUrl
  # (http://tyranitar:8000/v1) resolves to the proxy unchanged.
  connect_proxy "$TYR_PROXY" tyranitar
  connect_proxy "$WEB_PROXY"

  # Hosts that must bypass squid and go straight to a socat proxy; without
  # `tyranitar` here the LLM request is handed to squid, which denies it.
  local no_proxy="${LLM_PROXY},${TYR_PROXY},tyranitar,localhost,127.0.0.1"
  local web="http://${WEB_PROXY}:3128"

  # A terminal only when there is one, so `pb run` also works in scripts.
  local tty=(-i)
  [ -t 0 ] && [ -t 1 ] && tty+=(-t)

  # Note: nix builds from source under TMPDIR, and the /tmp tmpfs below
  # counts against --memory. Most things substitute from cache.nixos.org,
  # but raise it if a project's flake actually compiles something large.
  #
  # --dns 127.0.0.1: Docker's embedded DNS still resolves container names
  # (the proxies), but forwards external lookups to a dead upstream, closing
  # the DNS-exfiltration channel. Proxied tools never resolve locally; they
  # hand hostnames to squid via CONNECT.
  #
  # CARGO_HOME/RUSTUP_HOME: rust comes from a project's own flake, not the
  # image, and cargo's default ~/.cargo is on the read-only rootfs. Point
  # both at the tools volume so the registry cache survives across runs
  # instead of landing in the /tmp tmpfs (which counts against --memory).
  # CARGO_HTTP_PROXY sets cargo's own http.proxy config instead of leaving
  # it to libcurl's env-var parsing; mostly redundant with http_proxy, but
  # it's what cargo documents.
  #
  # agent_browser (the pi-agent-browser-native package) keeps its Chrome
  # profiles, and with them the browser's logins, under ~/.pi/agent-browser
  # by default, on the read-only rootfs. PI_AGENT_BROWSER_PROFILE_ROOT moves
  # them to the tools volume, so they last across runs like the other tool
  # state. The agent-browser binary it drives puts its sockets and lock
  # files in ~/.agent-browser, a tmpfs below: none of it should outlive the
  # container.
  #
  # --hostname: Chrome locks a profile with a SingletonLock link to
  # "<hostname>-<pid>". Killing the container (as quitting pi does) leaves
  # the link behind, and Chrome refuses a profile locked on another host,
  # which Docker's default hostname (the container ID) always is. With a
  # fixed hostname, Chrome finds no Chrome running under the old pid and
  # takes the lock back.
  #
  # The pibox.workspace label lets pb status and pb stop find running
  # sandboxes.
  docker run "${tty[@]}" --rm \
    --init \
    --hostname pibox \
    --label "pibox.workspace=${WORKSPACE}" \
    --network "$NETWORK" \
    --dns 127.0.0.1 \
    -e HTTP_PROXY="$web" \
    -e HTTPS_PROXY="$web" \
    -e http_proxy="$web" \
    -e https_proxy="$web" \
    -e NO_PROXY="$no_proxy" \
    -e no_proxy="$no_proxy" \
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
    -e CARGO_HTTP_PROXY="$web" \
    -e PI_AGENT_BROWSER_PROFILE_ROOT=/root/.tools/agent-browser \
    -e PATH=/root/.tools/pnpm-global:/root/.tools/npm-global/bin:/root/.tools/cargo/bin:/root/.tools/xdg/state/nix/profile/bin:/bin:/usr/bin \
    --read-only \
    --tmpfs /tmp:size=512m \
    --tmpfs /run:size=64m \
    --tmpfs /root/.local:size=64m \
    --tmpfs /root/.cache:size=64m \
    --tmpfs /root/.config:size=16m \
    --tmpfs /root/.agent-browser:size=16m \
    --cap-drop=ALL \
    --security-opt=no-new-privileges \
    --pids-limit=512 \
    --memory=8g --memory-swap=8g \
    --cpus=4 \
    -v "$WORKSPACE":/workspace:cached \
    -v "${nix_vol}":/nix \
    -v "${config_vol}":/root/.pi/agent \
    -v "${sessions_vol}":/root/.pi/agent/sessions \
    -v "${tools_vol}":/root/.tools \
    "$IMAGE" "$@"
}

attached() { docker network inspect -f '{{range .Containers}}{{.Name}} {{end}}' "$NETWORK"; }

connect_proxy() { # <container> [alias]
  case " $(attached) " in *" $1 "*) return 0 ;; esac
  docker network connect ${2:+--alias "$2"} "$NETWORK" "$1"
}

# Remove the folder's network when its last sandbox exits. Another session
# in the same folder may still be using it, so leave it alone if anything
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

# ----------------------------------------------------------------- main

cmd="${1-}"
[ "$#" -eq 0 ] || shift
case "$cmd" in
  "") cmd_launch ;;
  run)
    [ "$#" -gt 0 ] || die "usage: pb run <command> [<arg>...]"
    cmd_launch "$@"
    ;;
  pkg) cmd_pkg "$@" ;;
  allow) cmd_allow "$@" ;;
  build) no_args "$@" && cmd_build ;;
  update) no_args "$@" && cmd_update ;;
  status) no_args "$@" && cmd_status ;;
  stop) no_args "$@" && cmd_stop ;;
  clean) no_args "$@" && clean_nix_volumes ;;
  help | -h | --help) usage ;;
  *) die "unknown command: ${cmd} (see pb help)" ;;
esac
