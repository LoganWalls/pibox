# pibox

Runs the pi coding agent in a locked-down Docker container, one sandbox per
project folder. `pb` is the only command; `pb help` lists what it does.

## Setup

Needs Docker Desktop and bash (macOS has both).

```bash
ln -s ~/Projects/pibox/pb ~/.local/bin/pb
```

Then `cd` into a project and run `pb`. The first run builds the image, which
takes a few minutes.

## Commands

```
pb                       start pi in this folder's sandbox
pb run <command>         run another command there, e.g. pb run bash

pb pkg list              base packages every sandbox loads
pb pkg add <pkg>         add one, pinned to the newest usable version
pb pkg remove <pkg>
pb pkg upgrade [<pkg>]   move to the newest usable versions

pb allow                 list the extra domains sandboxes may reach
pb allow <domain>        allow a domain and its subdomains
pb allow --remove <domain>

pb build                 rebuild the image
pb update                update nixpkgs, pi and the other flake inputs, then build
pb status                image, proxies, running sandboxes, this folder's volumes
pb stop                  stop the proxies
pb clean                 delete nix volumes left by older images
```

## Config

Everything you edit lives in `~/.config/pibox`:

- `settings.json`: pi's settings, copied into every sandbox each time one
  starts. Its `packages` list is the base set of packages; change it with
  `pb pkg`. Changes made inside a sandbox (pi's `/settings`, `pi install`)
  last only until the next start.
- `models.json`: pi's model providers, copied in the same way.
- `allowed-domains.txt`: domains allowed on top of the baseline in
  `sandbox/squid-allowlist.txt`. Change it with `pb allow`.

## How the sandbox works

- **Network.** Each folder's sandbox sits on its own internal Docker network.
  The only ways out are three proxies: squid, which lets through only the
  allowed domains and blocks private, LAN and Tailscale addresses; and two
  fixed TCP forwards to the LLM servers (port 1234 on the Mac, and
  tyranitar's port 8000). Outside DNS names don't resolve inside.
- **Files.** The container is read-only apart from the project folder
  (`/workspace`), a few small temporary folders, and four Docker volumes per
  folder: pi's config, pi's sessions, tool caches and browser profiles, and a
  nix store (so the agent can `nix develop` against the project's flake).
  Nothing writable is shared between folders.
- **Two sandboxes in one folder.** Running `pb` twice in the same folder
  works: both sandboxes use that folder's network and volumes. They also
  share one browser profile, so don't let both use `agent_browser` at the
  same time. Every sandbox has the hostname `pibox` (so Chrome can reclaim
  its profile lock after a sandbox is killed), and Chrome may then take the
  lock from a browser that is still running in the other sandbox. Two
  browsers writing to one profile can corrupt it. This case hasn't been
  tested.
- **Self-protection.** `pb` refuses to run in a folder that contains, or is
  inside, this repo or `~/.config/pibox`, so an agent can't rewrite its own
  sandbox.

## Files

- `pb`: the CLI.
- `flake.nix`, `flake.lock`: what goes in the image (pi, Node, nix, tools).
- `sandbox/Dockerfile.builder`: builds the image with nix inside Docker.
- `sandbox/docker-compose.yml`: the three proxies.
- `sandbox/squid.conf`, `sandbox/squid-allowlist.txt`: squid's rules and the
  baseline domain list.
