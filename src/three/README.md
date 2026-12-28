# Rendering and camera

`Scene.tsx` owns scene setup. Vehicle models, boost trails, impact effects and projected ball markers consume synchronized presentation state. `NativeMapRenderer` draws courses, and `ArenaRenderer` draws the procedural stadium. Frame ordering lives in `framePriorities.ts`.

## Arena

The shell uses the shared physics geometry sampling, with render-only material splits in `arena/arenaVisualAlignment.ts`. `arena/arenaSurfaceLayout.ts` supplies floor and wall coordinates, `arena/arenaVisual.ts` defines stadium styling, and `arena/arenaShaders.ts` implements the materials. Goal rims are part of the shell, not extra collision tubes. `arena/arenaPatterns.ts` supplies continuous goal-net UVs from a baked chart keyed to the exact mesh fingerprint; `arenaGoalChartData.ts` is generated numerical data. The glass grid uses a curved wall coordinate and a deliberate perimeter seam at the ceiling. Regenerate the chart when changing goal geometry using the [arena diagnostics](../../tools/arena-lab/README.md). Opaque banks and rims always occlude the car and ball. Glass, net and ceiling guides retain their intrinsic material transparency; there is no camera-target cutaway.

## GLTF resource ownership

`BallModelGltf` uses `createOwnedGltfScene` to isolate the rendered ball from the
loader cache. Preserve aliases within one clone, share decoded image sources, and
track scene-owned GPU-facing objects with `OwnedGraphicsResources`. The cleanup
can replay under React StrictMode; never dispose borrowed cache resources. See the ownership checks and heap evidence in the
[memory investigation](../../docs/memory-leak-investigation.md#ownership-review-note).

## Arena replays

`GoalReplayPlayer` samples the recorded car, ball and player camera while live simulation is paused. `GoalExplosion` renders the goal effect during the celebration and replay. The recorded camera includes the field of view, swivel and rear view. See the [replay controls](../../docs/practice.md#free-play-goals-and-replays).

## Camera

`ChaseCamera.tsx` coordinates the render-frame update, camera modes, floor clearance, swivel, rear view, FOV and shake. Arena and Kickoff use `empiricalBallCamera.ts` for Ball Cam and `empiricalCarCamera.ts` for Car Cam. `ballCameraPose.ts` holds shared orbit transition helpers; `cameraSwivel.ts` handles manual swivel. Non-ball training uses its own chase behaviour, and `AirRollCamera` is specific to the orientation trainer.

The ball solver uses asymmetric elevation response, a proximity response for close-ball control, speed-dependent offsets, yaw hysteresis and smoothing. The configured distance, height, pitch and horizontal FOV remain the base settings. Fitted metre offsets use 100 UU per metre and the existing UU-to-scene conversion. FOV adjustments are fitted in vertical degrees and converted with the current aspect ratio. Supersonic response uses native telemetry where available. Reset tracking on respawn or target identity changes, not merely when moving the same ball.

The camera is an independent empirical model. Exact Rocket League parity is not guaranteed. See [telemetry and replay](../../docs/telemetry.md) for methodology and limitations.

## Verification

```sh
npm run test:run -- src/three/empiricalBallCamera.test.ts src/three/ballCameraPose.test.ts src/three/cameraSwivel.test.ts src/three/arena
```

Manually check stationary transitions, circling the ball, dribbles, aerials, wall and ceiling play, swivel/rear view, respawn, aspect changes and camera occlusion. Inspect the net and wall/ceiling seam from inside and outside the goals. Compare FPS at identical graphics settings. Antialiasing and physics interpolation are enabled by default; interpolation changes presentation, not the 120 Hz physics.

See [vehicle models](../../docs/assets/vehicles.md), [skins](../../docs/assets/skins.md) and [frame loop](../../docs/architecture.md).

## Video and frame pacing

`GameCanvas` owns the final presentation callback. `RenderFrameLimiter` plans presentation before input, lets all normal R3F callbacks run, then draws at `FRAME_PRIORITIES.RENDER`. The fixed timestep stays at 120 Hz, with its existing catch-up limits. `PerformanceMonitor` samples only completed main-scene draw calls at `STATS`; it excludes preparation draws and clears its window on pause, visibility changes and video configuration changes. This counts presentation submissions, not GPU completions or monitor scanouts.

The cap is an average target, quantized by requestAnimationFrame. At 144 Hz a 60 FPS cap may alternate two and three refresh intervals. No extra frames are generated to exceed the browser cadence. Explicit DPR settings are relative to CSS pixels; Auto preserves the quality-based DPR range. Garage is capped at 30 FPS (or the user limit if lower). The silhouette pass and `ScheduledFloorMaterial` skip non-presentation frames. The latter uses Drei's underlying material and BlurPass (MIT, https://github.com/pmndrs/drei) with AirDojo's own reflection capture callback at `OFFSCREEN`, retaining Standard/Enhanced settings. These deep module imports should be rechecked when upgrading Drei.

Ultra-light is opt-in. It suppresses HDR environment lighting, reflection captures, detailed silhouette captures (simple procedural ground shadow remains), distant decorations, some arena patterns and stadium detail, landing particles, supersonic trails/wind visuals and ball speed trails. It retains boost, impact/audio feedback, course geometry, arena boundaries/markings, projected ball marker and user-selected training guides. Auto DPR becomes 1; explicit resolution choices are respected. It overrides MSAA only on the next renderer creation, without changing the saved anti-aliasing setting. No physics or input settings are changed.

Adaptive resolution is opt-in and runs only in active Practice, Training and Dev gameplay, independently of the FPS HUD. It targets 60 FPS or a lower explicit cap. It measures presentation intervals over one-second windows, lowers DPR by 0.125 after two windows below 90% of target, and raises it by 0.125 after six windows at or above 97%. Bounds are 0.5 CSS-pixel DPR and the configured render resolution (including the Auto device-DPR policy). Pause/loading/visibility transitions discard samples; toggling or changing the ceiling/target starts a fresh controller. Only the transient canvas DPR changes, never the saved user setting or the world. It is an FPS heuristic, not a GPU-time measurement; CPU limits and low refresh rates may also trigger a reduction, without improving FPS. Garage and Learn retain the configured static DPR.

GPU diagnostics inspect the real context only. Masked renderer identifiers are reported as unknown, and a known hardware name is an indication rather than a guarantee of acceleration. Fullscreen follows the document state and requires browser-approved user activation.

### Manual graphics regression

- In a rings or spatial course, compare the Standard/Enhanced floor reflection before and after the patch (camera above and close to the floor, boost visible, no stale/black reflection). Change the FPS cap from Unlimited to 30/60 and confirm the reflection remains aligned with the drawn vehicle.
- Toggle Ultra-light while paused and resume. Check the floor, arena net/markings, projected ball marker, boost and audio. Return to Enhanced and verify the saved environment/AA preferences were not changed. Re-enter a 3D scene to check MSAA.
- Enable adaptive resolution at 100% or 200% and compare the HUD's effective DPR and drawing-buffer dimensions under sustained load; 30 FPS cap must target 30, not 60. Pause, hide the tab, resume, and disable the FPS counter to ensure the adaptive controller is independent. Turning adaptation off restores the configured DPR.
- Run the settings navigation Playwright test and full build with the locked Drei/Three versions.

For measured frame pacing and CPU/GPU costs, see the [dynamic benchmark](../../docs/performance-benchmark-phase2.md#validation-results).
