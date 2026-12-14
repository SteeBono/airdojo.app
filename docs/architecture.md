# Architecture

AirDojo separates input, authoritative simulation and presentation. React owns page composition and UI; Three.js renders the scene; RocketSim advances physical state through a WebAssembly bridge. Zustand holds settings and UI state, and Dexie-backed persistence stores training results locally.

![Runtime overview](diagrams/overview.svg)

## Frame loop

![Frame loop](diagrams/frame-loop.svg)

`src/three/framePriorities.ts` defines the order of React Three Fiber callbacks: input (-30), physics (-20), vehicle (-10), camera (-5), audio listener (-0.5), effects (0). Keep the priorities non-positive so automatic rendering remains active.

`PhysicsWorldDriver` advances a world once per rendered frame. `PhysicsWorldController` uses `FixedTimestep` to run zero or more 120 Hz ticks. Each tick supplies controls for registered vehicles, steps the native arena once, captures telemetry and runs gameplay callbacks. Respawn directives are applied through the controller. After the tick loop, presentation state is synchronized. Physics interpolation is enabled by default and affects rendering, not authoritative gameplay state.

Do not step a world from an individual vehicle or trigger React state updates for every physics tick. Use runtime refs for per-frame data and throttled publication for HUD values. See [vehicle runtime](../src/vehicle/README.md).

## Coordinate boundary

![Coordinate conversion](diagrams/coordinates.svg)

RocketSim uses Z-up coordinates and Unreal units (UU). Three.js uses Y-up scene units, with the vehicle nose facing local -Z. `src/physics/coordinates.ts` maps `(x, y, z)` to `(x, z, -y)` and scales positions and linear velocities by `UU_TO_SCENE = 2.6 / 120.507`. Angular velocity uses radians per second without length scaling. Quaternions are represented as `(x, y, z, w)` in TypeScript. Use the existing conversion helpers instead of converting twice.

## Application layers

`src/routes.tsx` maps pages; `Layout` provides shared UI. Practice modes compose a scene, the world driver and gameplay-specific rules. The isolated air roll trainer does not require a moving RocketSim vehicle. `src/state/settingsStore.ts` persists preferences; `src/analytics/` and `src/persistence/` record and retrieve training data.
