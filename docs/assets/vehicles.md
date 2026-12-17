# Vehicle models

Current GLB vehicles live in `assets-src/models/brixen/` and `assets-src/models/ryvex/`. The procedural model needs no GLB.

![Vehicle asset pipeline](../diagrams/vehicles.svg)

## Add a vehicle

1. Create `assets-src/models/<id>/` containing `scene.glb` (body), `wheel.glb` and the wheel textures in `wheels/` (`tire-basecolor.webp`, `tire-normal.webp`, `tire-roughness.webp`). Use the existing model layout as reference.
2. Include named wheel anchor nodes `Wheel_FL`, `Wheel_FR`, `Wheel_RL`, `Wheel_RR` in the body GLB. The renderer looks these up in the scene graph. `anchors.json` in existing folders is authoring reference data, not the runtime loader.
3. Add a configuration to `GLTF_VEHICLE_CONFIG` in `src/three/VehicleModelGltf.tsx`: URLs, scale, yaw offset, position offset, scale correction and optional `colorsPath`.
4. Add the ID to `VehicleModelId` in `src/state/settingsStore.ts`, the model options in `src/pages/Garage/GaragePage.tsx` and the supported skin list in `src/constants/vehicleSkins.ts`. Check all model-keyed records, including boost nozzle offsets in `PracticePage.tsx` and `MultiVehiclePlaygroundPage.tsx`.
5. Check scale, alignment, wheel rotation/steering, boost position and the visible hitbox. The body should point along local -Z after the configured yaw correction. Visual scale and offsets do not change the physics hitbox.

Use self-contained GLB 2.0 files with all buffers and images embedded (data URIs are also accepted). External resources and standalone `.gltf` files are not supported by the packed runtime. Prefer compact, optimized GLB files with original artwork and valid redistribution rights. Test the Garage preview and at least one moving practice scene. See [skins](skins.md) for texture configuration.
