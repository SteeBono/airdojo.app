# Rendering and camera

The Three.js layer presents physics runtime data. `Scene.tsx` owns scene setup. `Vehicle.tsx`, `VehicleModelGltf.tsx` and `VehicleModel.tsx` render models; `BoostEffect` and other effects use presentation state. `NativeMapRenderer` and `ArenaRenderer` render course and arena geometry.

`ChaseCamera.tsx` follows the player; `empiricalBallCamera.ts` implements the default Ball Cam, while `ballCameraPose.ts` retains the legacy solver and shared orbit mode transitions; `cameraSwivel.ts` handles manual swivel. `AirRollCamera` is specific to the isolated orientation trainer. Keep camera calculations separate from physics and preserve frame ordering in `framePriorities.ts`. Test ball crossings above and below the car, swivel, rear view, FOV, mode transitions and different aspect ratios.

See [vehicle models](../../docs/assets/vehicles.md), [skins](../../docs/assets/skins.md) and [frame loop](../../docs/architecture.md).

## Empirical Ball Cam (Arena / Kickoff)

The default solver is an independent approximation based on local gameplay camera measurements. It is not Rocket League source code or a reproduction of another implementation. `Settings > Camera > Legacy Ball Camera` restores the previous solver without changing the existing Ball Cam keybind. Persisted settings without the new field use the new solver by default.

- `ChaseCamera` still owns render-frame scheduling, world-up orientation, Car Cam, rear view, camera shake, swivel, floor clearance, and live orbital mode transitions. The automatic Ball Cam target solver is independent of the renderer; the arena material separately handles visual occlusion.
- `empiricalBallCamera.ts` calculates the asymmetric elevation response, dynamic height/arm and FOV offsets, exponential smoothing, yaw hysteresis and rate limit. Arm and height use the smoothed pitch and a signed velocity projection (rather than independent two-second arm/FOV filters from the first fit). FOV blends from a speed ramp to a supersonic plateau using the native read-only `VehicleRuntime.isSupersonic` flag; there is a speed-hysteresis fallback for offline callers. At the default stiffness the yaw time constant is 125 ms; changing stiffness scales it. No vehicle roll is used.
- The fit assumes 100 RocketSim uu per fitted metre. Scene positions and velocity are already converted by `physics/coordinates.ts`; the solver converts speed back to uu/s and multiplies fitted metre offsets by `100 * uuToScene`. Never treat scene units as metres.
- Configured distance, height, pitch and horizontal FOV remain the base settings. Only the measured changes are applied; the absolute fitted baseline is not forced onto saved presets. FOV response is fitted in vertical degrees and converted using the current camera aspect. The distance diagnostic disables the speed-dependent arm term, not the elevation response.
- Tracking resets on a vehicle respawn, a changed car/ball object or solver selection. A free-play ball reposition with the same object is treated as a moving target, not a camera reset.
- The yaw cone, pitch/arm/floor limits, stiffness adaptation and setting-relative offsets are AirDojo design safeguards. Coefficients are experimental; the geometry and FOV refinements were selected using the same four recordings, not a held-out test. Physical camera collision, visibility guarantees and exact third-party parity are not claimed.

Run `npx vitest run src/three/empiricalBallCamera.test.ts src/three/ballCameraPose.test.ts src/three/cameraSwivel.test.ts src/state/settingsStore.test.ts src/vehicle/vehicleRuntime.test.ts src/vehicle/runtimeSync.contract.test.ts` from the complete project. Manual checks: stationary toggles, circling the ball, intermittent boost, wall/ceiling runs, both vertical crossings, right-stick swivel, rear view, reset/respawn, aspect changes and non-ball training modes. Compare both solvers using the Legacy Ball Camera toggle.

### Roof proximity, framing and visual cutaway

- `empiricalRoofWeights` retains the ground-level close-ball / roof-dribble response. It suppresses ordinary upward pitch before blending into the downward roof view. It is not a contact detector.
- `ballCameraFraming.ts` estimates vertical ball framing from a neutral, speed-adjusted orbit in scene units. It blends a 48% screen-space angular correction with the existing elevation response; the preferred band is asymmetric (0.354 / 0.290 of the vertical half-FOV). These are empirical coefficients, not a visibility constraint. Targets behind the reference camera use the original elevation response. The correction precedes roof weights and the existing pitch filter; geometry still uses smoothed pitch and manual swivel is applied last. The configurable base angle remains additive. The speed-distance diagnostic uses a speed-neutral framing reference while leaving displayed dynamic FOV enabled.
- `arenaViewFade.ts` and `ArenaRenderer` implement an original visual cutaway on the procedural wall/ceiling mesh. At `FRAME_PRIORITIES.EFFECTS`, after the camera update, uniforms receive actual world-space camera, vehicle and ball positions. Only fragments in the finite eye-to-target corridors are eligible for removal; a spatial feather and screen-space dither keep the material opaque for depth sorting. The radii (135 uu car, 110 uu ball) are design choices, not SIGVA parameters. The floor, markings, collision triangles and gameplay state are unchanged. `ArenaScene` enables cutaway only when Ball Cam is selected and Legacy Ball Camera is off; rear view/manual swivel use the actual displayed camera. This is not a physical camera collision solver and does not guarantee visibility of the entire car/ball. GPU appearance and performance need browser validation.

Offline calibration: the first six gameplay captures were used to fit the framing correction, and the final two wall/dynamic captures were held out. The compiled old and new solvers were subsequently replayed with measured positions, finite-difference car velocity, inferred supersonic state, 100 uu/m, baseline 270 uu distance / 125 uu height / -3 degrees / 77.552-degree vertical FOV, original canvas aspect, no manual input, and resets at gaps over 250 ms or estimated speed over 60 m/s. Frames with negative timestamps or model/VP inconsistency above 0.001 were excluded from scoring (15,681 / 15,783 valid). Pitch MAE: 3.842 -> 3.118 degrees overall; held-out sessions 5.857 -> 4.367 and 5.218 -> 4.021 degrees. Boost-only capture worsened slightly (2.180 -> 2.364 degrees). These are offline estimates, not live browser results; velocity, supersonic and reset state are not available directly in the captures.

Additional focused tests: `npx vitest run src/three/ballCameraFraming.test.ts src/three/arenaViewFade.test.ts src/three/empiricalBallCamera.test.ts src/three/ballCameraPose.test.ts src/three/cameraSwivel.test.ts`. Check wall and ceiling cutaway, goal mouths, ball behind the camera, low/high FOV, rear view, switching to Car Cam and Legacy Ball Camera in the browser. Inspect the GPU console for shader errors and compare FPS with/without cutaway.


### Experimental Ball Cam V4

The empirical solver uses 122 ms yaw and 95 ms pitch time constants. The yaw
only holds at a 0.1 uu horizontal singularity. Follow tightness scales signed
speed arm variation, not yaw smoothing. Base distance is an inclined arm;
vertical FOV is derived at 16:9 and encoded into the viewport-horizontal pose
contract so Car Cam and transition math stay unchanged. Elevation/near-ball
lift is a provisional fit, not a recovered third-party algorithm.

**Local diagnostics** (browser console, Arena with a ball):

```js
window.airdojoCameraTelemetry.start()
// Play the scenario. Then:
window.airdojoCameraTelemetry.stop()
window.airdojoCameraTelemetry.download()
```

The recorder captures input, tracking targets, solver and displayed poses, final
ChaseCamera transform, view/projection matrices, settings and timing. It is
opt-in, local only, and stops at 18,000 samples. It captures after ChaseCamera
updates, not after arbitrary later camera writers. Download before re-starting.

Offline comparison (from repository root, with TypeScript installed):

```sh
node scripts/replay-camera.cjs /path/to/sigva-json-directory
```

Optional second argument: directory containing the CommonJS-compiled previous
solver and its dependencies. The replay uses measured car/ball positions,
finite-difference velocities and inferred supersonic state, assumes the
reference settings 110/270/110/-3/0.35 except the named settings tests, and
excludes negative timestamps, large gaps and implausible vehicle speeds. It
does not simulate the rest of the R3F presentation pipeline or validate every
shader matrix. Errors are descriptive fits, not held-out validation.

### Empirical Ball Camera V5

The close-ball proximity weights are relative to the vehicle, independent of world altitude. The same near/roof response can therefore apply during aerials, without changing the existing yaw, FOV, stiffness, or geometry coefficients. The legacy solver remains unchanged.

Run `node scripts/replay-camera.cjs /path/to/telemetry [compiled-baseline-directory]` from the repository. The replay compiles explicit source files in a temporary working directory (avoiding project tsconfig conflicts), and reports MAE, RMSE, P95, maximum, angular rate/acceleration and screen-centre errors. Screen errors are normalized Euclidean percentage points (each axis normalized to its viewport size); only samples with both projected centres in view are included. AirDojo JSON files in that directory are audited separately for displayed-pose versus actual-camera consistency. SIGVA velocities and supersonic state are estimated; reset frames and irregular intervals are filtered as in V4. Derivative estimates are sensitive to sampling jitter; a dedicated temporal-lag estimator is not included.

### Empirical Ball Camera V6

The numerical yaw singularity is reduced to 1e-6 uu; nonzero horizontal
separations below the former 0.1 uu threshold continue tracking. The pitch
response uses a 111 ms time constant and a wider relative proximity band,
calibrated on existing recordings. The height lift keeps its original narrower
band, independently of the pitch suppression envelope. These are fitted
parameters, not original SIGVA implementation constants.

Replay V6 rejects inconsistent captured matrices (`arenaMvp * model` must
match object MVP within 0.001), and checks the camera origin in the arena VP.
The horizontal screen projection uses the SIGVA capture convention; this is a
replay-only change, not a change to the Three.js renderer. The projection
self-check reconstructs the measured pose to verify that convention. Metrics
from earlier replay versions are not directly comparable without rerunning
both solvers with V6's diagnostics. Timing/reset boundaries still reset the
replay state, so maxima around these boundaries can include initialization
errors. No reset behavior in the live application was changed.

To write the five largest absolute errors for yaw, pitch, distance and ball
screen position (with timestamps, input positions and predicted/observed pose):

```sh
CAMERA_OUTLIERS=./camera-outliers.json node scripts/replay-camera.cjs /path/to/telemetry
```

Aerial and the 22:00 dynamic capture were excluded from the proximity fit but
were inspected during diagnosis and candidate evaluation, so they are not a
fully independent final validation set. The model still has substantial errors
on some rapid transitions and needs live validation.
