# Native maps and rings courses

Native map data lives in `src/maps/`. The schema is defined in `types.ts` and validated in `schema.ts`. Positions and dimensions are in RocketSim units with Z up. Rotation tuples use `(x, y, z, w)`.

![Course pipeline](diagrams/maps.svg)

## Add a curated course

1. Copy `src/maps/courses/first-flight.json` as a starting point. Use a unique metadata ID, component IDs and checkpoint IDs. Set name, description, author and attribution when needed.
2. Configure gravity, boost, respawn, fall detection and world bounds. Define spawn points on safe platforms, then ring, platform, wall, ramp or obstacle components and trigger volumes as needed.
3. Define ordered checkpoints and their trigger references. Optional orientation rules and tolerances must use the schema. Consult existing course JSON for exact field shapes.
4. Import the file in `src/maps/courses/registry.ts` and add a `validateNativeMapDefinition(...)` entry with its difficulty.
5. Run map schema, geometry, checkpoint and runtime tests; play the course from start to finish and test respawn at every checkpoint.

`proceduralGeneration.ts` generates courses from a seed. `geometry.ts` and `componentTransform.ts` support shared visual and collision geometry; `src/physics/nativeMapGeometry.ts` builds collision data, and `NativeMapRenderer.tsx` renders it. `nativeMapRuntime.ts` manages checkpoint progress and recovery.

## Local Workshop inspection

The development-only extractor reads layout metadata from local UDK files:

```bash
node scripts/mapimport/extract-course.mjs path/to/course.udk --out course-layout.json
```

The output is reference data, not a finished native map. Do not publish extracted assets or reconstructed third-party layouts without permission. Credit original creators. See [third-party notices](../THIRD_PARTY_NOTICES.md).
