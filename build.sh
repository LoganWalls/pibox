#!/usr/bin/env bash
set -euo pipefail

IMAGE_NAME="pi-frontend:latest"
BUILDER_TAG="pi-frontend-builder"

echo ">>> Building Nix image inside builder container..."
docker build -f Dockerfile.builder -t "$BUILDER_TAG" .

echo ">>> Extracting image tarball from builder..."
CONTAINER_ID=$(docker create "$BUILDER_TAG")
docker cp "$CONTAINER_ID:/output/image.tar.gz" ./image.tar.gz
docker rm "$CONTAINER_ID" > /dev/null

echo ">>> Loading image into Docker..."
docker load < ./image.tar.gz
rm -f ./image.tar.gz

echo ">>> Done. Image: $IMAGE_NAME"
