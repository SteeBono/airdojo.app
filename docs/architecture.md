# Architecture

AirDojo separates input, authoritative simulation and presentation. React owns page composition and UI; Three.js renders the scene; RocketSim advances physical state through a WebAssembly bridge. Zustand holds settings and UI state, and Dexie-backed persistence stores training results locally.

![Runtime overview](diagrams/overview.svg)

## Frame loop

`src/three/framePriorities.ts` defines the React Three Fiber callback order. `GameCanvas` owns the rendering policy through `RenderFrameLimiter`.

| Priority | Responsibility                |
| -------: | ----------------------------- |
|     -100 | Plan presentation frame       |
|      -30 | Input                         |
|      -20 | Physics                       |
|      -10 | Vehicle synchronization       |
|       -5 | Camera                        |
|     -0.5 | Audio listener                |
|        0 | Visual effects                |
|      0.5 | Scheduled offscreen rendering |
|        1 | Main scene rendering          |
|        2 | Performance statistics        |
|        3 | Adaptive resolution           |

`PhysicsWorldDriver` advances a world on eligible frame callbacks, not only on frames submitted to the GPU. `PhysicsWorldController` uses `FixedTimestep` to run zero or more 120 Hz ticks, subject to the existing simulation speed and catch-up limits. Each tick supplies controls for registered vehicles, steps the native arena once, captures telemetry and runs gameplay callbacks. Respawn directives are applied through the controller. After the tick loop, presentation state is synchronized. Physics interpolation is enabled by default and affects rendering, not authoritative gameplay state.

Do not step a world from an individual vehicle or trigger React state updates for every physics tick. Use runtime refs for per-frame data and throttled publication for HUD values. See [vehicle runtime](../src/vehicle/README.md).

### Performance instrumentation

The optional benchmark probe records lightweight frame, physics and motion
counters independently of detailed CPU/GPU profiling. Detailed timing is opt-in,
with GPU queries collected asynchronously where supported. Normal gameplay does
not collect benchmark samples. See [benchmark methodology](performance-benchmark-phase2.md)
and [resource ownership](performance-audit.md).

## Coordinate boundary

![Coordinate conversion](diagrams/coordinates.svg)

RocketSim uses Z-up coordinates and Unreal units (UU). Three.js uses Y-up scene units, with the vehicle nose facing local -Z. `src/physics/coordinates.ts` maps `(x, y, z)` to `(x, z, -y)` and scales positions and linear velocities by `UU_TO_SCENE = 2.6 / 120.507`. Angular velocity uses radians per second without length scaling. Quaternions are represented as `(x, y, z, w)` in TypeScript. Use the existing conversion helpers instead of converting twice.

## Application layers

`src/routes.tsx` maps pages; `src/ui/shell/GameLayout.tsx` provides the persistent DOM shell. See [Game UI](game-menu.md) for navigation, reusable controls, Settings and Canvas boundaries. Practice modes compose a scene, the world driver and gameplay-specific rules. The isolated air roll trainer does not require a moving RocketSim vehicle. `src/state/settingsStore.ts` persists preferences; `src/analytics/` and `src/persistence/` record and retrieve training data.

## Settings and persistence

`src/state/settings/` owns user preferences. The existing imports from `src/state/settingsStore.ts`
and `src/state/videoSettings.ts` are stable compatibility entry points; both re-export the same implementation.

- `settingsTypes.ts` distinguishes `SettingsPreferences` (persisted data) from `SettingsState` (data and actions).
- `settingsDefaults.ts` creates a fresh default snapshot, including independent binding maps.
- `settingsLimits.ts` defines the numeric ranges and UI slider steps, shared by Settings and session controls.
- `settingsValidation.ts` validates known fields, rejects unsupported choices and clamps finite out-of-range numbers. In-range values retain their original precision.
- `videoSettings.ts` owns video options and resolution policy.
- `settingsMigrations.ts` owns the persisted schema version and historical keyboard/vehicle aliases.
- `settingsPersistence.ts` normalizes restored data and explicitly selects the preference fields to serialize.
- `settingsStore.ts` exposes validated Zustand actions. Avoid using `setState` directly to edit preferences because it bypasses validation.

The localStorage key remains `AirDojo-settings`. The previous implicit Zustand schema version was 0;
version 1 migrates existing preferences without changing the property names. Old vehicle colors and untouched
legacy keyboard profiles are migrated, while customized bindings survive. A downgrade to a version-0 build
may not read a version-1 snapshot; back up the localStorage entry before testing such a rollback.
Training records in IndexedDB and runtime fullscreen/graphics diagnostics are not part of this snapshot.

## Arena attempts and replays

A drill uses the same arena simulation as Free Play. The catalogue supplies the initial car pose, ball position and launch velocity. RocketSim handles the flight and contacts after launch. `DrillAttempt` tracks contact, goal crossings and the attempt deadline in simulation ticks. The shot picker pauses the attempt. The [practice guide](practice.md#shot-lists-and-progression) lists the controls and grading rules.

`ArenaSession` writes completed shot numbers to `AirDojo-shots-v1-<drill-id>` in local storage. Difficulty, Wide and shuffle change the order for the session. They leave the numbers stable. The settings snapshot and IndexedDB records have separate lifecycles.

`GoalHistory` keeps a bounded in-memory history of transforms and the player camera. During the celebration the live car can still move. Playback pauses the world and interpolates the saved samples. Finishing or skipping returns Free Play to kickoff or resolves the current drill attempt. Disabling goals and replays keeps Free Play continuous and retains scoring in drills.
