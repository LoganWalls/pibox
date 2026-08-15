#!/usr/bin/env bash
set -euo pipefail

echo ">>> Building Nix image inside builder container..."
docker build -f Dockerfile.builder --target export --output type=local,dest=. .

echo ">>> Loading image into Docker..."
docker load < ./image.tar.gz
rm -f ./image.tar.gz

echo ">>> Done. Image: pi-frontend:latest"
