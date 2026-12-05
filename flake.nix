{
  description = "pibox: the pi coding agent in a sandbox container";

  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    flake-utils.url = "github:numtide/flake-utils";
    llm-agents.url = "github:numtide/llm-agents.nix";
  };

  outputs = {
    self,
    nixpkgs,
    flake-utils,
    llm-agents,
  }:
    flake-utils.lib.eachDefaultSystem (system: let
      pkgs = nixpkgs.legacyPackages.${system};
      pi = llm-agents.packages.${system}.pi;
      agent-browser = llm-agents.packages.${system}.agent-browser;
    in {
      devShells.default = pkgs.mkShell {
        packages = with pkgs; [nodejs_latest pnpm ripgrep fd git pi];
      };

      packages.dockerImage = let
        # /nix is a named volume (see pb). Docker seeds it from the
        # image's /nix, so the store paths are all there but the database that
        # marks them valid is not — without it nix would re-substitute its own
        # closure on first use. Load the baked registration once per volume.
        entrypoint = pkgs.writeShellScriptBin "pibox-entrypoint" ''
          set -e
          if [ ! -e /nix/var/nix/db/db.sqlite ]; then
            mkdir -p /nix/var/nix/db /nix/var/nix/profiles /nix/var/nix/gcroots /nix/var/nix/temproots
            ${pkgs.nix}/bin/nix-store --load-db < /registration
          fi
          exec "$@"
        '';

        nixConf = pkgs.writeTextDir "etc/nix/nix.conf" ''
          experimental-features = nix-command flakes

          # No nixbld users and no CAP_SYS_ADMIN in the sandbox, so builds run
          # single-user as root with nix's own sandbox off. The container is
          # the sandbox here.
          build-users-group =
          sandbox = false

          # $HOME is on the read-only image layer, so ~/.nix-profile can't be
          # created. XDG state lives on the writable tools volume instead.
          use-xdg-base-directories = true

          # Egress goes through squid; be explicit about the CA rather than
          # relying on nix picking up SSL_CERT_FILE.
          ssl-cert-file = /etc/ssl/certs/ca-bundle.crt
        '';

        # Chromium, which agent-browser drives, can't lay out any text
        # without fonts: it fails on every page but a blank one. Fontconfig
        # reads its config from /etc/fonts. Liberation has the same metrics
        # as Arial, Times and Courier, so pages lay out as they would on a
        # desktop.
        fontsConf = pkgs.runCommand "pibox-fonts-conf" {} ''
          mkdir -p $out/etc/fonts
          ln -s ${pkgs.makeFontsConf {
            fontDirectories = [pkgs.dejavu_fonts pkgs.liberation_ttf];
          }} $out/etc/fonts/fonts.conf
        '';

        # Programs built for ordinary Linux distributions start through the
        # glibc loader at a fixed path (/lib/ld-linux-aarch64.so.1, or
        # /lib64/ld-linux-x86-64.so.2 on x86_64), which a nix image doesn't
        # have, so they fail with "required file not found". pnpm is one:
        # when a project's package.json asks for a pnpm version other than
        # the image's (`pnpm init` writes one), pnpm downloads that version
        # and, from pnpm 11 on, that is such a program. Put nix's own glibc
        # loader at the fixed path. It finds glibc's libraries and libgcc,
        # which is all pnpm needs.
        ldso = let
          loader = pkgs.stdenv.cc.bintools.dynamicLinker;
          libDir = pkgs.stdenv.hostPlatform.libDir;
        in
          pkgs.runCommand "pibox-ldso" {} ''
            mkdir -p $out/${libDir}
            ln -s ${loader} $out/${libDir}/${baseNameOf loader}
          '';

        contents = with pkgs; [
          neovim
          # Frontend runtime
          nodejs_latest
          pnpm
          ldso

          # The agent itself, no npm install needed
          pi
          # Pi extras
          agent-browser
          fontsConf

          # Nix at runtime, so the agent can `nix develop` against whatever
          # flake the mounted project brings with it.
          nix
          nixConf
          entrypoint

          # Tools pi expects
          curl
          ripgrep
          fd
          git
          bashInteractive
          coreutils
          gnugrep
          gnused
          gawk
          findutils
          which
          cacert
          dockerTools.fakeNss
          python3
          perl
        ];

        registration = pkgs.closureInfo {rootPaths = contents;};
      in
        pkgs.dockerTools.buildLayeredImage {
          name = "pibox";
          tag = "latest";

          inherit contents;

          # A plain file in the image root, deliberately not a symlink into
          # /nix: the entrypoint reads it before the store is usable.
          extraCommands = ''
            cp ${registration}/registration ./registration
          '';

          config = {
            Entrypoint = ["${entrypoint}/bin/pibox-entrypoint"];
            Cmd = ["${pi}/bin/pi"];
            WorkingDir = "/workspace";
            Env = [
              "PATH=/bin:/usr/bin"
              "SSL_CERT_FILE=/etc/ssl/certs/ca-bundle.crt"
              "NIX_SSL_CERT_FILE=/etc/ssl/certs/ca-bundle.crt"
              "NODE_EXTRA_CA_CERTS=/etc/ssl/certs/ca-bundle.crt"
              "HOME=/root"
            ];
          };
        };
    });
}
