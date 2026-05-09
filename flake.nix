{
  description = "Frontend dev container with pi agent";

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
    in {
      devShells.default = pkgs.mkShell {
        packages = with pkgs; [nodejs_22 pnpm ripgrep fd git pi];
      };

      packages.dockerImage = pkgs.dockerTools.buildLayeredImage {
        name = "pi-frontend";
        tag = "latest";

        contents = with pkgs; [
          neovim
          # Frontend runtime
          nodejs_22
          pnpm

          # The agent itself, no npm install needed
          pi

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
        ];

        config = {
          Cmd = ["${pi}/bin/pi"];
          WorkingDir = "/workspace";
          Env = [
            "PATH=/bin:/usr/bin"
            "SSL_CERT_FILE=/etc/ssl/certs/ca-bundle.crt"
            "NODE_EXTRA_CA_CERTS=/etc/ssl/certs/ca-bundle.crt"
            "HOME=/root"
          ];
        };
      };
    });
}
