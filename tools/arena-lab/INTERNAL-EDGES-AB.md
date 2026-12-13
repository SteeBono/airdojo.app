# Native internal edges: opt-in A/B

Separate from visual patch; based on the V3 experimental arenaCollision.ts and supplied rocketSimBridge.ts. Native source files were not in the ZIP. The patch script uses exact anchors from the publicly available bridge and header; it checks both files before writing either one. Local revisions may differ. If the check refuses, inspect the diff manually. The script was tested on a minimal anchor fixture, not a compiled C++ project.

From the repository root:

```
python3 tools/arena-lab/patch-internal-edges.py
python3 tools/arena-lab/patch-internal-edges.py --apply
git diff -- scripts/physics/common/PhysicsWorldSetup.h scripts/physics/bridge/bridge.cpp
bash scripts/physics/build-wasm.sh
node tools/arena-lab/internal-edge-ab.mjs --out=internal-edge-ab.json
```

The project build script uses Docker and regenerates `rocketSim.mjs`, `.wasm`, and `.d.ts`. Preserve the old binary via git or a backup first. Native flag is false by default; only the arena TS registration can opt in, and it resets the per-world option in finally. Other course mesh registrations remain unchanged. Set `USE_ARENA_INTERNAL_EDGES = true` in arenaCollision.ts only after a successful rebuild and A/B validation, then reload the scene. The TypeScript layer errors explicitly if requested with an older WASM. `btTriangleInfoMap` is owned by ShapeHandle; freed after the shape and before the owned triangle mesh. Existing arena-before-shape destruction remains unchanged. No global callback changes, no wheel raycast changes, no topology changes.

The benchmark uses two geometry variants, 84 scenarios per geometry: lateral, rear, diagonal, 2300 UU/s, three entry angles and boost on/off. Off/on yields 336 simulations in the same rebuilt WASM. It records entry speed, supersonic status, maximum single tick speed loss in the transition, whether the car reaches the wall, and mesh build time. Counts over 300 UU/s are a diagnostic threshold, not proof of invalid contacts. Matched comparisons use only scenarios entering supersonic in both states. `--baseline-only` works on old WASM and was run successfully here (168 simulations); baseline JSON and text are included. Results do not prove a fix until the enabled native version is actually executed.

Before enabling in production run the existing collision/geometry/vehicle/ball/native lifecycle suites. Run repeatedly creating/destroying worlds and monitor memory; internal edge map generation adds startup cost. Confirm local fork still uses RocketSim's existing contact callback, which may process car world-contact metadata before normal adjustment. If results are inconclusive, instrument the contacts and wheel ray hits, particularly backboard. Do not equate corrected manifold normals with corrected suspension raycast normals.

```
npx tsc --noEmit
npx vitest run src/physics/arenaInternalEdges.test.ts src/physics/arenaSupersonic.test.ts src/physics/arenaCollision.test.ts src/physics/arenaPhysicsGeometry.test.ts src/physics/nativeGeometryBridge.test.ts
```

New native build was NOT compiled here (native sources, Docker/emcc toolchain unavailable). Existing WASM and V3 collision behavior unchanged by default.
