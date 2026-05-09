FROM nixos/nix:latest AS builder

# Enable flakes + the Numtide cache so we don't rebuild pi from source
RUN mkdir -p /etc/nix && \
    echo "experimental-features = nix-command flakes" >> /etc/nix/nix.conf && \
    echo "extra-substituters = https://cache.numtide.com" >> /etc/nix/nix.conf && \
    echo "extra-trusted-public-keys = niks3.numtide.com-1:DTx8wZduET09hRmMtKdQDxNNthLQETkc/yaX7M4qK0g=" >> /etc/nix/nix.conf

WORKDIR /build
COPY . /build

RUN nix build .#dockerImage

RUN mkdir -p /output && cp -L result /output/image.tar.gz
