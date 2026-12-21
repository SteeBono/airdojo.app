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

## Free Play ball trajectory prediction

The opt-in **Ball trajectory** switch in the Free Play pause menu enables a
separate, reusable RocketSim world (`src/physics/ballPrediction.ts`). It has
the same bounds, native planes and procedural collision mesh as the live
arena, but no vehicles or boost pads. The existing WASM binary is sufficient.

After the live physics driver advances, the renderer copies the current native
18-float ball snapshot, including orientation, linear velocity and angular
velocity. It clears the prediction ball's previous contact state, restores that
snapshot and by default simulates 360 ticks at 120 Hz. The initial position plus every
fourth simulated tick yields 91 positions over three simulated seconds. The
renderer converts native Z-up uu to scene coordinates and draws orange points
using one reusable dynamic position buffer.

The prediction refreshes at most 10 times per wall-clock second during normal
play (the first available render frame at or after 100 ms), with an immediate
refresh on ball teleport/reset/resume. It is hidden while paused or during
context loss, and suppressed for essentially stationary trajectories. Turning
the option off or leaving Free Play deletes the native prediction world and
unmounts its GPU resources; cancelled asynchronous creation also releases
its world. It never advances the live world, captures gameplay events or counts
prediction ticks as live physics benchmark ticks.

**Scope:** the path assumes no further car contact and reflects the current
arena collision geometry, not an exact clone of Bullet's live contact cache.
It is an estimate, especially when starting from existing contacts or when
the car is about to strike the ball. For a coupled car-ball forecast, use [interception prediction](#free-play-interception-prediction). Explicit bounce markers remain separate follow-up work.

Validation:

```sh
npx vitest run src/physics/ballPrediction.test.ts
npx playwright test -g "free play starts automatically"
```

The native regression covers six motion scenarios, source-world isolation,
reseed determinism, invalid buffers, disabled-ball reads and repeated
creation/disposal. Browser validation additionally checks the option's session
lifecycle. Measure CPU/GPU and memory on real hardware with prediction enabled
before making performance claims.

## Free Play vehicle trajectory prediction

The **Vehicle trajectory** setting is independent of the ball forecast:
Off (default), Passive (white), Current input (cyan) or Comparison (both).
A second reusable forecast arena has the same collision shell and native planes
as Free Play, but contains no ball, other vehicles or boost pads. Both paths use the same authoritative player snapshot. In Comparison,
neutral controls allow the current path to reuse the passive path positions.
Any nonzero native input requires separate forecasts. Neither advances live physics.

By default each path simulates two seconds (240 ticks at 120 Hz) sampled every four ticks
(61 positions); refreshes are throttled to eight per wall-clock second, with
immediate refresh on reset/resume. Physics uses the actual mapped controller or
keyboard controls for the current-input path, the configured dodge deadzone,
current boost amount and the infinite-boost setting. Passive uses neutral
controls. R3F owns two reusable geometry/material buffers (one path in single
mode), hidden when paused, on context loss or when the predicted motion is
negligible. Switching off or changing mode disposes the isolated native arena.

### Native full-state bridge

Rebuild RocketSim using the existing script before validating full-state
prediction:

```sh
bash scripts/physics/build-wasm.sh
```

The two new bindings are:

- `copyCarStateFrom(sourceWorld, sourceId, destinationId)`: copies the native
  `CarState` (including jump/flip state and timers), controls and pending
  velocity impulse to a newly spawned destination car. It follows the existing
  native Arena clone convention, without cloning callbacks or any live objects.
- `spawnPredictionCar()`: exclusively for the empty, isolated prediction arena;
  reuses its single tombstoned bridge slot for a new native car each forecast.
  Normal live car IDs, spawn and removal behavior are unchanged.

The compact 30-float telemetry ABI remains unchanged. The frontend feature
detects the new methods. With an older WASM binary, it offers a clearly marked
approximate preview using a fresh vehicle seeded with rigid-body telemetry; it
suppresses a held jump from an airborne/already-jumping seed to avoid creating
a fictitious additional jump. The legacy arena is rotated at 2048 slots to
bound tombstone storage. This can cause an occasional allocation-time frame
spike, so rebuilding is recommended. With the new bridge the slot count stays
at one and no periodic arena rotation is needed.

Even full-state prediction is conditional on the requested controls remaining
constant (or neutral), without future ball/car contacts, boost pickups, or
perfect copies of Bullet's wheel/manifold solver caches. It is not a guarantee
of an identical future pose in all contact-heavy scenarios.

### Validation

Run the normal focused tests before or after rebuilding:

```sh
npx vitest run src/physics/vehiclePrediction.test.ts src/physics/ballPrediction.test.ts
```

The two full-state tests skip with the old binary. After rebuilding, require
the new bindings instead of allowing a skip (PowerShell):

```powershell
$env:AIRDOJO_REQUIRE_NATIVE_VEHICLE_PREDICTION = "1"
npx vitest run src/physics/vehiclePrediction.test.ts
Remove-Item Env:AIRDOJO_REQUIRE_NATIVE_VEHICLE_PREDICTION
```

These regressions compare real WASM movement, verify the live arena is
unchanged, check mode differences and boost settings, and test active jump
and dodge state after the native rebuild. The browser test exercises mode
selection, live input and ball launch, pause/resume and confirms prediction
batch ticks are not reported as gameplay ticks. Benchmark on real hardware
with Comparison enabled before making performance claims.

## Free Play interception prediction

The independent, opt-in **Interception prediction** switch runs a third isolated
RocketSim arena containing the ball and one player car. It restores both native
snapshots, the current mapped controls, boost setting and dodge deadzone; when
available, the Phase 2 bridge copies complete native car state. The forecast
by default holds those controls for 240 ticks at 120 Hz, sampling every fourth tick (61
positions). It refreshes at most 8 times per second of wall-clock time, with an
immediate refresh after either body is reset, or play resumes.

The existing car-aware ball impact telemetry identifies the first native
chassis contact, ignoring floor and wall impacts. Its tick offset determines
time to contact at native tick precision. A green wireframe marker marks the
contact point on the ball, and green dots show the subsequent **coupled**
ball path, including any later contacts or rebounds within the same configured
horizon. The HUD displays time and normal approach speed (not total relative
speed), or a sampled minimum sphere-to-oriented-Octane-hitbox gap in UU if
there is no contact. Clearance is an estimate sampled at 30 Hz, not a
continuous collision test.

The new opt-in bridge binding `setBallContactCapture(true)` retains gentle
chassis contacts with penetration or applied impulse, even when they would
not pass the usual sound-effect impact thresholds. It is called only in the
isolated prediction arena; gameplay impact capture behavior and the 11-float
impact ABI are unchanged. Older compatible WASM uses the existing filtered
impact stream and warns that softer contacts or jump/dodge estimates may be
missed. Rebuild the WASM for full support:

```sh
bash scripts/physics/build-wasm.sh
```

```powershell
$env:AIRDOJO_REQUIRE_NATIVE_INTERCEPTION = "1"
npx vitest run src/physics/interceptionPrediction.test.ts
Remove-Item Env:AIRDOJO_REQUIRE_NATIVE_INTERCEPTION
```

The feature does not predict future player input changes, boost pad pickups,
or perfectly recreate existing Bullet contact/wheel caches or hidden ball
state. It is conditional, not a shot planner. The separate ball-only and
vehicle-only paths remain available for comparison. Switch-off, pause,
context loss and reset handling prevent stale rendering; unmount disposes
the isolated arena and GPU resources. As with the preceding predictions,
measure CPU and memory on real hardware with all forecasts active.

## Free Play shot prediction

**Shot prediction** uses the same isolated world, current controls and time
horizon as interception. Either toggle starts the predictor. Both toggles
together still run one forecast. With shot prediction enabled, the bridge
steps one tick at a time at 120 Hz until the first goal. It resumes four-tick
batches at the next sample boundary. The default horizon yields 61 samples.
The extra calls expose the outgoing ball velocity immediately after the first
predicted car touch and detect goal crossings between path samples.
Interception alone retains the original four-tick batches. Phase 4 uses the
existing Phase 3 WASM interface.

A score requires the center to move outward beyond the arena half-length plus
the native ball radius. The first such crossing inside the curved goal opening
wins. The algorithm interpolates between consecutive ticks to estimate the time
and projects that center onto the goal plane for the ring. RocketSim resolves
rebounds. Starting beyond the line or moving back onto the pitch does not
produce a new score. The player's native team is blue, so positive native Y
is a goal and negative Y is an own goal.

The HUD gives simulated time from the current snapshot. It also shows ball
speed in km/h at the end of the first forecast car contact tick if that touch
occurs before or on the scoring tick. A ball in flight can score without any
future touch. No historical shot speed is inferred. A miss refers only to the
forecast window. The same assumptions about held inputs, boost pickups and
solver state as interception apply.

Run the geometry, WASM and menu regressions with:

```sh
npx vitest run src/physics/shotPrediction.test.ts src/physics/interceptionPrediction.test.ts
npx playwright test -g "free play starts automatically"
```

## Training assist performance and lifecycle

See [Free Play controls](practice.md#free-play-training-assists) for persisted
settings and shortcuts. Each path keeps the initial state plus 30 samples per
simulated second, from 31 to 91 points. A duration change resizes its buffers.
The renderers share native world cleanup and path conversion. Disabling the
master switch unmounts the predictors while retaining the selected modes.

### Phase 5.1 frame scheduling

Each arena owns one schedule. The car-only and coupled callbacks run after
physics and before the ball-only pass. A callback due on an occupied frame
can move to the next frame, where it reads a fresh live snapshot. No work
is queued across frames. The minimum intervals remain 125 ms for car and
coupled forecasts and 100 ms for ball-only. Display cadence and deferrals
can reduce the effective refresh rate. Resets, teleports, first samples,
resume and clock reversal bypass the wait. If the last frame took longer
than 25 ms the ball can share a frame. Above 40 ms the car passes can also
share a frame to keep the previews current during slow rendering.

### Benchmark

Run the production benchmark from the project root with Chromium installed.
Keep the window focused and avoid other input during the run.

```powershell
npm run build
npx playwright test --config playwright.benchmark.assists.config.ts --headed
```

The benchmark drives with assists hidden and then with all assists enabled,
including Comparison. It checks live drive input and predictor activity,
toggles the forecasts ten times, and exits Free Play with them enabled.
Find `training-assists.json` under `test-results/benchmark-assists`.
The report separates frame times, CPU time per prediction refresh, rendering
CPU time and GPU samples when available. It records post-GC heap, DOM counts,
WASM capacity, Three.js geometries and textures, and active prediction worlds.
WASM capacity is allocated space, not a count of retained objects. Compare
runs on the same renderer. No hardware-dependent FPS threshold is enforced.

The installer runs the same benchmark in a separate output directory,
`test-results/benchmark-assists-phase51`. On Windows it defaults to
headed Edge. To use Edge directly in PowerShell, set
`$env:PLAYWRIGHT_CHANNEL = 'msedge'` before launching Playwright.

Read `on.predictionFrameStats.combinedCpuMs` for the mean, P95, P99 and
maximum sum of predictor callback timings per presented frame. This includes
frames with no updates. `peak.byKind` breaks down the most expensive sample.
`vehicleAndCoupledFrames` counts overlapping car and coupled updates.
`frameIntervalMs` groups intervals by the number of predictor kinds in the
ending frame. It excludes the first sample. Timing associations alone
cannot identify the cause of a slow frame.

The Phase 5 hardware reference used Edge 159 on Intel Iris Xe, 1280 × 720,
100% scale, antialiasing on, two six-second samples and ten toggle cycles.

| Phase 5 metric          |   Hidden | Comparison + all assists |
| ----------------------- | -------: | -----------------------: |
| Mean FPS                |    59.83 |                    59.97 |
| Frame interval P95      | 18.10 ms |                 24.60 ms |
| Predictor CPU per frame |     0 ms |                  1.09 ms |
| GPU P95                 |  9.46 ms |                  9.51 ms |

That run measured 45 vehicle and 45 coupled refreshes with assists on.
It did not record individual frame overlaps. Repeat on the same hardware
to evaluate changes in frame pacing.

Optional environment variables are `AIRDOJO_ASSIST_CYCLES` (default 10),
`AIRDOJO_ASSIST_MS` (default 6000 per driving sample, minimum 1000) and
`AIRDOJO_ASSIST_SCALE` (50, 75 or 100, default 100). A separate browser
test checks settings persistence, keyboard and simulated gamepad input.

```powershell
npx playwright test e2e/trainingAssists.spec.ts
```
