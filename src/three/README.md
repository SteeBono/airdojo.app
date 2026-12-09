# Rendering and camera

The Three.js layer presents physics runtime data. `Scene.tsx` owns scene setup. `Vehicle.tsx`, `VehicleModelGltf.tsx` and `VehicleModel.tsx` render models; `BoostEffect` and other effects use presentation state. `NativeMapRenderer` and `ArenaRenderer` render course and arena geometry.

`ChaseCamera.tsx` follows the player; `ballCameraPose.ts` implements ball-camera math; `cameraSwivel.ts` handles manual swivel. `AirRollCamera` is specific to the isolated orientation trainer. Keep camera calculations separate from physics and preserve frame ordering in `framePriorities.ts`. Test ball crossings above and below the car, swivel, rear view, FOV, mode transitions and different aspect ratios.

See [vehicle models](../../docs/assets/vehicles.md), [skins](../../docs/assets/skins.md) and [frame loop](../../docs/architecture.md).
