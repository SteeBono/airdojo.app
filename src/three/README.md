# Rendering and camera

`Scene.tsx` owns scene setup. Vehicle models, boost trails, impact effects and projected ball markers consume synchronized presentation state. `NativeMapRenderer` draws courses, and `ArenaRenderer` draws the procedural stadium. Frame ordering lives in `framePriorities.ts`.

## Arena

The shell uses the shared physics geometry sampling, with render-only material splits in `arena/arenaVisualAlignment.ts`. `arena/arenaSurfaceLayout.ts` supplies floor and wall coordinates, `arena/arenaVisual.ts` defines stadium styling, and `arena/arenaShaders.ts` implements the materials. Goal rims are part of the shell, not extra collision tubes. `arena/arenaPatterns.ts` supplies continuous goal-net UVs from a baked chart keyed to the exact mesh fingerprint; `arenaGoalChartData.ts` is generated numerical data. The glass grid uses a curved wall coordinate and a deliberate perimeter seam at the ceiling. Regenerate the chart when changing goal geometry using the [arena diagnostics](../../tools/arena-lab/README.md). Camera cutaway and transparency are visual only.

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
