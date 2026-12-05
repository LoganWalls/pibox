#!/usr/bin/env bash
# Manage the base pi packages that every sandboxed workspace loads: the
# `packages` list in ~/.pi/agent/settings.json (see run-agent.sh).
#
#   ./pi-packages.sh list
#   ./pi-packages.sh add <package>[@<version>]...   (newest usable if none given)
#   ./pi-packages.sh remove <package>...
#   ./pi-packages.sh upgrade [<package>...]         (every package if none given)
#
# Each entry is pinned to an exact version, so every workspace runs the same
# code. Without a version you get the one npm itself would install in the
# sandbox: the newest release that doesn't declare it needs a newer Node
# than the image has. Changes take effect the next time a workspace starts:
# pi installs whatever listed version it doesn't have yet. npm packages
# only; add git or local-path packages to settings.json by hand.
#
# This runs on the host, never inside the sandbox: an agent that could edit
# the base list could put its own code into every workspace. The work runs
# in a throwaway container (for the image's node and npm) that sees only
# settings.json. npm only resolves versions from registry metadata there; it
# never downloads or runs package code, so the container uses Docker's
# default network, not the sandbox proxies.
set -euo pipefail

PI_IMAGE="pi-frontend:latest"
SETTINGS="${HOME}/.pi/agent/settings.json"

# Docker would create a missing bind-mount source as a directory.
mkdir -p "$(dirname "$SETTINGS")"
[ -f "$SETTINGS" ] || printf '{}\n' > "$SETTINGS"

docker run --rm -i --read-only --cap-drop=ALL --security-opt=no-new-privileges \
  --tmpfs /tmp:size=256m \
  -e HOME=/tmp \
  -e NPM_CONFIG_CACHE=/tmp/npm-cache \
  -e NPM_CONFIG_UPDATE_NOTIFIER=false \
  -v "${SETTINGS}":/settings.json \
  --entrypoint node "$PI_IMAGE" - "$@" <<'EOF'
const fs = require("fs");
const { spawnSync } = require("child_process");

const USAGE = `usage: pi-packages.sh list
       pi-packages.sh add <package>[@<version>]...
       pi-packages.sh remove <package>...
       pi-packages.sh upgrade [<package>...]`;

const die = (msg) => {
  console.error(msg);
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
    const reason = errors.find((l) => /is not in this registry|No matching version/.test(l)) || errors.join("\n");
    die(`lookup failed: ${reason.replace(/^npm error (404 |notarget )?\s*/, "")}`);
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
    for (const name of names) if (indexOf(name) === -1) die(`${name}: not in the list (use add)`);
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
  console.log("Workspaces pick this up the next time they start.");
}
EOF
