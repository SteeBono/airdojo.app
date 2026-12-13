# Arena visual 3.2

Apply on top of the V3.1 goal/visual patch. This patch is render-only; no changes to `src/physics`, native bridge, WASM files, collision flags, stadium palette or camera. No SIGVA assets.

## What changed

- One periodic perimeter coordinate in UU, sampled from the procedural corner profile, replaces the blended X/Z projections in the bank and wall glass. A whole number of panels/cells fits the loop. The seam is at the centre of one goal; only seam vertices are duplicated, retaining their precomputed normals.
- The metal band still terminates at the constant 256 UU upper height. The new floor apron uses part of the existing flat visual floor, with nominal total footprint 300 UU from the wall. It tapers to zero at the open goal mouth. Its UV joins the bank at the toe and is normalized over the local cross-section. The physical radii are unchanged, so the actual curved surface is not identical everywhere. No overlay or extra collider is used for the metal apron. The bolt head radius is reduced to 8 UU.
- The white perimeter paint is a closed ribbon with both straight and curved segments offset by 340 UU from the nominal perimeter. Each goal area is a white U attached to the endline, half width 1560 UU and depth 1050 UU (design defaults, not measured Rocket League markings). White midfield, circle, kickoff and goal-line paint are retained. The ribbon uses polygon offset to avoid z-fighting with the floor.
- The ceiling and goal net retain their existing materials and projection. The existing camera cutaway remains on the shell, not on the floor.

## Validation

Local strict TypeScript check of the pure geometry/shader modules passed. 28 assertions/test cases passed via a Node TypeScript test adapter (22 existing cases and 6 new). The new tests check periodic U, the bank/apron join, preservation of floor area and original boundary/goal triangles, nominal apron inset, perimeter ribbon closure, symmetric goal areas, seam duplication and shader composition. TSX syntax transpilation also passed. Full React/Three typechecking and runtime rendering were not available: the project dependencies are absent, and headless Chromium failed to initialize EGL. Test on a browser with the actual application.

From the repository root:

```sh
npx tsc --noEmit
npx vitest run src/three/arena/arenaVisual.test.ts src/three/arena/arenaSurfaceLayout.test.ts src/physics/arenaGoalOpening.test.ts
npm run dev
```

Check the metal apron near all posts, panel seams through each corner, the closed white floor perimeter and both white goal areas. The actual physical geometry must remain the V3.1 version, with internal edges enabled as before.
