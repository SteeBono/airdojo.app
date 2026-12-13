# Arena V3 experimental collision layer

Apply on top of `airdojo-arena-v2-src.zip` / the corresponding V2 patch. This is a physics-only experiment, **not** a final replica of Rocket League or SIGVA. No proprietary assets are bundled or loaded by the application.

## What changes

- V2's visual geometry remains bit-for-bit unchanged at the default tessellation (56,970 triangles).
- Physics uses an independently generated V2-based shell with 8 quarter-circle segments and 14 subdivisions of the 7168 UU straight side span (512 UU each).
- Native Z=0 floor, X=±4096 walls and Z=2048 ceiling replace the corresponding flat collision faces; do not register duplicate coplanar faces.
- The curved collision shell and goals use 16,676 triangles. Boundaries lie on native planes. It remains one curved mesh; reference-style skirts and partitioning are deferred.
- Camera, controls, visual mesh and WASM binary are unchanged. This test candidate is enabled by default for V2 arenas.

## A/B rollback

In `src/physics/arenaCollision.ts`, change `USE_ARENA_COLLISION_V3` to `false` and reload the application to get the previous V2 physics. The geometry/planes change together; never switch on an already running world. `USE_ARENA_V2=false` continues to select V1.

## Validate

```sh
npx tsc --noEmit
npx vitest run src/physics/arenaGeometryV2.test.ts src/physics/arenaPhysicsGeometry.test.ts src/physics/arenaCollision.test.ts src/physics/arenaSupersonic.test.ts
```

The submitted ZIP had no package.json, tsconfig or project dependencies. The changed code and these tests were compiled using TypeScript strict mode, noUncheckedIndexedAccess and exactOptionalPropertyTypes, and run in Node with a minimal Vitest-compatible assertion adapter and the exact submitted RocketSim WASM. 24/24 cases passed. This is not a full app or actual Vitest run. Do not treat the regression tests as exhaustive. Rebuild WASM only for a separate, later native internal-edge experiment.

Known limitations: backboard impacts remain frequent; no direct comparison of simulation telemetry against running SIGVA; no contact normal/impulse telemetry; no browser FPS/render or full app build tested. See separate report for 4,252 trajectory experiments, CMF audit and native-source findings.
