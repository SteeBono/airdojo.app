#!/usr/bin/env bash
# Build the RocketSim WASM bridge with Emscripten in Docker.

set -euo pipefail
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ROCKETSIM_DIR="$REPO_ROOT/native/rocketsim"
OUT_DIR="$REPO_ROOT/src/physics/wasm"
DOCKER_IMAGE="emscripten/emsdk:latest"

"$REPO_ROOT/scripts/physics/fetch-rocketsim.sh"

mkdir -p "$OUT_DIR"
# Mirror scripts/physics/{bridge,common}'s sibling-directory relationship under a single
# AirDojo/ staging root inside the clone, so bridge.cpp's "../common/..." include resolves
# identically to how it resolves in the committed repo tree.
mkdir -p "$ROCKETSIM_DIR/AirDojo/bridge"
mkdir -p "$ROCKETSIM_DIR/AirDojo/common"
cp "$REPO_ROOT/scripts/physics/bridge/bridge.cpp" "$ROCKETSIM_DIR/AirDojo/bridge/bridge.cpp"
cp "$REPO_ROOT/scripts/physics/common/PhysicsWorldSetup.h" "$ROCKETSIM_DIR/AirDojo/common/PhysicsWorldSetup.h"

# MSYS_NO_PATHCONV=1: without it, Git Bash on Windows rewrites the container's /src path
# argument into a Windows path and the volume mount fails silently in confusing ways.
MSYS_NO_PATHCONV=1 docker run --rm \
  -v "$ROCKETSIM_DIR:/src" \
  -w /src \
  "$DOCKER_IMAGE" \
  bash -c '
    set -euo pipefail
    emcmake cmake -S . -B build-wasm -DCMAKE_CXX_FLAGS="-O2"
    emmake cmake --build build-wasm -j4
    em++ AirDojo/bridge/bridge.cpp \
      -I src \
      -std=c++20 -O3 \
      -lembind \
      -s MODULARIZE=1 -s EXPORT_ES6=1 -s ENVIRONMENT=web,node \
      -s ALLOW_MEMORY_GROWTH=1 \
      -s EXPORTED_RUNTIME_METHODS=["HEAPF32"] \
      -L build-wasm -lRocketSim \
      --emit-tsd rocketSim.d.ts \
      -o rocketSim.mjs
  '

cp "$ROCKETSIM_DIR/rocketSim.mjs" "$OUT_DIR/rocketSim.mjs"
cp "$ROCKETSIM_DIR/rocketSim.wasm" "$OUT_DIR/rocketSim.wasm"
if [ -f "$ROCKETSIM_DIR/rocketSim.d.ts" ]; then
  cp "$ROCKETSIM_DIR/rocketSim.d.ts" "$OUT_DIR/rocketSim.d.ts"
fi

echo "WASM module built:"
ls -la "$OUT_DIR"
