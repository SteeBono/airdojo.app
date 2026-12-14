# Physics and native build

The frontend uses `src/physics/engine.ts` and `rocketSimBridge.ts` as the typed boundary to the Emscripten module. Native C++ lives in `scripts/physics/bridge/bridge.cpp`; shared world configuration is in `scripts/physics/common/PhysicsWorldSetup.h`.

![Physics pipeline](diagrams/physics.svg)

## Build the engine

Run in Linux or WSL with Git, Bash and a running Docker daemon. Ensure the scripts are executable (`chmod +x scripts/physics/*.sh` if needed).

```bash
bash scripts/physics/build-wasm.sh
```

`fetch-rocketsim.sh` checks out RocketSim at `c2baacb8f4b441dd8505e63c2aeb5a1679b60b02` and applies the tracked [native overlay](../scripts/physics/native-overlay/README.md). The build uses `emscripten/emsdk:latest` and writes `rocketSim.mjs`, `rocketSim.wasm` and `rocketSim.d.ts` to `src/physics/wasm/`. The container tag is not pinned, so a byte-identical rebuild is not guaranteed.

## Native reference tests

```bash
bash scripts/physics/build-native-harness.sh
npm run test:run
```

The native harness runs JSON scenarios from `scripts/physics/scenarios/` and writes reference telemetry to `src/physics/__fixtures__/`. Matching WASM scenarios live in `src/physics/__scenarios__/`. Keep scenario copies aligned and review any fixture change rather than regenerating to hide a regression.

When changing native interfaces, update C++ bindings, TypeScript wrappers and telemetry layouts together. Preserve coordinate conversions and units. Test a single vehicle, multiple vehicles, ball enabled/disabled, spawn/reset, collisions and optional geometry. Never advance the arena separately for each car.

RocketSim is a third-party physics implementation. Camera behaviour, visual models, sound and gameplay rules are implemented separately by AirDojo; exact Rocket League parity is not guaranteed. See [third-party notices](../THIRD_PARTY_NOTICES.md).

## Arena and presentation

The active procedural collision shell is generated in `src/physics/arenaGeometry.ts` and `arenaPhysicsGeometry.ts`. Flat native planes remain authoritative. Rendering adds material splits, floor cladding, continuous net UVs and visual effects without adding physical colliders. See the [arena implementation](../src/physics/README.md) and [telemetry methodology](telemetry.md).
