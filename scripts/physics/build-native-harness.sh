#!/usr/bin/env bash
# Build and run the native reference harness in Docker and regenerate golden fixtures.

set -euo pipefail
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
ROCKETSIM_DIR="$REPO_ROOT/native/rocketsim"
SCENARIOS_DIR="$REPO_ROOT/scripts/physics/scenarios"
FIXTURES_OUT="$REPO_ROOT/src/physics/__fixtures__"
DOCKER_IMAGE="emscripten/emsdk:latest"

"$REPO_ROOT/scripts/physics/fetch-rocketsim.sh"

mkdir -p "$FIXTURES_OUT"
# Same AirDojo/{native-harness,common} sibling layout as build-wasm.sh, so
# main.cpp's "../common/..." include resolves identically to the committed repo tree.
mkdir -p "$ROCKETSIM_DIR/AirDojo/native-harness/vendor"
mkdir -p "$ROCKETSIM_DIR/AirDojo/common"
mkdir -p "$ROCKETSIM_DIR/AirDojo/scenarios"
cp "$REPO_ROOT/scripts/physics/native-harness/main.cpp" "$ROCKETSIM_DIR/AirDojo/native-harness/main.cpp"
cp "$REPO_ROOT/scripts/physics/native-harness/vendor/json.hpp" "$ROCKETSIM_DIR/AirDojo/native-harness/vendor/json.hpp"
cp "$REPO_ROOT/scripts/physics/common/PhysicsWorldSetup.h" "$ROCKETSIM_DIR/AirDojo/common/PhysicsWorldSetup.h"
cp "$SCENARIOS_DIR"/*.json "$ROCKETSIM_DIR/AirDojo/scenarios/"

MSYS_NO_PATHCONV=1 docker run --rm \
  -v "$ROCKETSIM_DIR:/src" \
  -w /src \
  "$DOCKER_IMAGE" \
  bash -c '
    set -euo pipefail
    cmake -S . -B build-native -DCMAKE_CXX_FLAGS="-O2"
    cmake --build build-native -j4
    g++ AirDojo/native-harness/main.cpp -I src -std=c++20 -O2 -L build-native -lRocketSim -o AirDojo/native-harness/harness
    cd AirDojo/native-harness
    for scenario in ../scenarios/*.json; do
      echo "--- Running $scenario ---"
      ./harness "$scenario"
    done
  '

for scenario_file in "$SCENARIOS_DIR"/*.json; do
  name="$(basename "$scenario_file" .json)"
  cp "$ROCKETSIM_DIR/AirDojo/native-harness/$name.json" "$FIXTURES_OUT/$name.json"
  echo "Fixture written to $FIXTURES_OUT/$name.json"
done
