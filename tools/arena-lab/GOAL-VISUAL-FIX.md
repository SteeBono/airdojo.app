# Arena V3.1: goal opening and visual refresh

Apply on top of the V3 visual + internal edges patches. This patch does not change `arenaCollision.ts`, bridge bindings, WASM binaries or physics switches. Keep your already rebuilt WASM and the internal-edge setting active.

## Goal geometry

The middle wall strip zipper previously connected the densely sampled inward-curving post column to an unsampled adjacent wall column. Its fan overlapped the opening near the rounded lintel. The neighbouring wall column now shares the post's height samples, so the strip follows the rounded opening. The fix is common to the V2 render and V3 collision generators; no nominal dimensions or radii change. All four posts are covered by a geometric ray-projection regression, including negative controls outside and above the mouth.

## Visual changes

The metal/glass material boundary is split at exactly 256 UU (within a 1e-6 UU vertex snap for numerical stability). The render surface is subdivided at that height without changing its shape, apart from the negligible snap. Net and ceiling groups remain separate. The actual lower-wall fillet radii remain unchanged: the metal band extends onto the straight rear wall where the radius is smaller. The shader adds brushed-metal color modulation, panel seams, rivet heads and simulated bevel shading, not actual raised geometry or a normal-map texture. No additional colliders or texture downloads. Stadium treads, risers and LED bands are team-colored; the structural bowl is unchanged. Colors can be edited in `src/three/arena/arenaVisual.ts`.

## Validation performed

22 tests passed with a Node assertion harness (geometry V2, collision topology V3, goal opening and visual arena); strict TypeScript check of pure modules; syntax transpilation of changed TSX. Full React/Three.js typecheck and WebGL shader compilation are not performed (dependencies missing). Render split has 58,666 triangles; collision V3 has 16,892. Float32 check found no zero-area split triangles. The uploaded source archive contains the previous WASM, without the internal-edge option. With that WASM the 168-case `--baseline-only` benchmark produces the same critical-loss counts as the user's pre-fix OFF report: V2 side/back/corner 24/24/8, V3 4/20/4; all 168 climbs complete. No claim that the rebuilt internal-edge ON results remain unchanged until the following benchmark is rerun locally.

```sh
npx tsc --noEmit
npx vitest run src/physics/arenaGeometryV2.test.ts src/physics/arenaPhysicsGeometry.test.ts src/physics/arenaGoalOpening.test.ts src/three/arena/arenaVisual.test.ts
node tools/arena-lab/internal-edge-ab.mjs --out=internal-edge-ab-goal-fix.json
```

In Free Play, inspect both sides of both goals, drive and shoot the ball near each rounded top corner, test the wall transition, and inspect shader appearance from close and far. Check that the V3 internal-edge ON result remains free of critical losses. No third-party assets are included.
