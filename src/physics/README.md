# Physics

See the [native build and physics guide](../../docs/physics.md) for rebuilding the WASM bridge, upstream pinning and fixtures. `engine.ts` is the typed facade, `rocketSimBridge.ts` binds native methods, and `coordinates.ts` handles unit and axis conversions. `telemetry.ts` and `ballTelemetry.ts` describe native buffer layouts. `fixedTimestep.ts` separates simulation frequency from frame rate.

Gameplay rules (free play, dodge, flip, kickoff, boost pads, native map progress) remain separate from rendering. Test deterministic scenarios against the existing native fixtures and keep bridge and decoder fields aligned.

## Procedural Arena V2 (experimental)

`arenaGeometry.ts` is the single selection point for the native collider, the renderer and the free-play placement guards. `USE_ARENA_V2 = true` selects the new geometry; set it to `false` and recreate/reload the world to compare the original generator in `arenaGeometryV1.ts`. Never switch the mesh on a live world. No new runtime dependency or WASM rebuild is required.

The V2 generator is independent procedural code in RocketSim Z-up UU. Its reference is measured rendered geometry (not a verified native collision mesh): field half extents 4096/5120, ceiling 2048, side lower bank R256, back lower bank R160 with shallower transitions at the posts, upper bank R512. Each corner is two tangent quadratic Béziers connected by a 45-degree diagonal (`x+y=8064` in the positive quadrant). R256 persists through the diagonal and blends to R160 in the last Bézier. Lower and upper strips follow local inward normals; the straight middle strips use zipper triangulation to avoid globally subdividing flat walls. Goal opening is rounded (896 nominal half width, 640 height, 96 arch radius), and goal rear/roof is a procedural ellipse/circle and tangent sloped roof. The lower rear ellipse intentionally meets the native flat ground instead of reproducing the observed ~16 UU raised visual goal floor. The post junction and rounded rear corners are approximations, not fitted collision surfaces. No captured vertex arrays or assets are included.

The shell has 28,641 vertices and 56,970 triangles; the separate visual floor has 343 vertices and 374 triangles and is never registered in Bullet. Shell edges are welded, winding is inward, and its sole open boundary matches the visual floor exactly. The original infinite native floor remains unchanged. Free-play placement retains the previous conservative central envelope and additionally checks the V2 polygon; camera, pads, car, and bridge logic are unchanged.

Validation commands (from the actual repository, with its normal dependencies):

```sh
npx tsc --noEmit
npx vitest run src/physics/arenaGeometryV2.test.ts src/physics/arenaCollision.test.ts src/physics/freePlayBall.test.ts
```

In the isolated supplied source archive, strict TypeScript compilation of geometry/bridge/tests passed; 17 geometry and native physics tests passed under a Node assertion adapter using the included actual RocketSim WASM. All 8 existing free-play tests passed with the exact scene scale constant substituted in the isolated harness (Three.js was absent). The rollback passed 16 tests. Renderer TSX was syntax-transpiled, not type-checked against the missing application dependencies. Full Vite build, actual Vitest CLI, GPU performance, and interactive play remain unverified. Wall-to-ceiling tests assert observed grounded states on wall and ceiling, not continuous wheel adhesion. In a separate A/B native trace, V1 and V2 both reached the lateral wall at tick 105 and ceiling at 213; the rear case reached wall/ceiling at 107/214 (V1) and 143/279 (V2), with 120 Hz physics and identical scripted inputs. This is a real behavioral difference; do not treat these results as parity with Rocket League or SIGVA.
