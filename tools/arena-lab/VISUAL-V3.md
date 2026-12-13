# Arena visual V3

Apply over the previously delivered V2 source + V3 experimental collision patch. No assets from SIGVA, no edits to the physics generator, camera, WASM or settings store.

## Design

- `src/three/ArenaRendererV3.tsx`: same visual shell positions and triangles as before; reorders indices into opaque banks, translucent walls, translucent flat ceiling, and two colored goal-net material groups. Preserves camera sightline fade. Goal frame is purely decorative.
- `src/three/arena/arenaShaders.ts`: world-space triplanar rectangular lattice on glass (cell 320 UU, line 8 UU), finer net lattice (125 UU), antialiasing using fragment derivatives, and grass shading with midfield line, center circle, center spot, sideline/endline accents. Line styling is an independent design choice, not a reconstruction of copyrighted textures. The side/end markings are deliberately simple straight accents, not a complete regulation perimeter.
- `src/three/arena/ArenaStadium.tsx`: a procedural superellipse bowl outside the playing envelope, stepped stands, outer ground, canopy and light ribbons. Three static mesh batches; 3,584 bowl triangles in standard/enhanced, 1,152 in minimal, plus 2 ground triangles. No collision, crowds, dynamic lights, textures, or new npm dependencies. Uses existing environmentQuality setting. The existing indoor scene background remains dark.
- `src/pages/Practice/modes/ArenaMode.tsx`: selects V3 visual renderer by default; set `USE_ARENA_VISUAL_V3 = false` in `ArenaRendererV3.tsx` and reload to restore previous visuals.

The glass has `depthWrite=false` so opaque vehicles/ball/stands remain visible. Double-sided single-pass rendering and the previous Ball Cam cutaway are retained. Because the renderer is still one shell, translucent overlapping surfaces may need sorting/opacity tuning in browser. Tune `ARENA_VISUAL` in `arenaVisual.ts`.

## Validation

Strict isolated TS check on geometry, shader injection and native registration helpers/tests succeeded. TSX transpile/syntax checks succeeded. Node assertion adapter ran 6 visual tests, 4 optional-edge registration tests and 13 pre-existing physics tests (23/23 total, with old WASM). Geometry groups preserve every face (56,970 triangles for V2). Stadium ring samples are outside the rectangle including goal depth. No WebGL result verified: browser EGL initialization failed in this environment, and React/Three/R3F dependencies/package.json are absent from the source ZIP. Run full tsc and Vitest locally. Inspect from Car Cam and Ball Cam, along walls, under ceiling, from outside goal, in minimal and enhanced quality. No actual FPS measurements yet.

```
npx tsc --noEmit
npx vitest run src/three/arena/arenaVisual.test.ts src/three/arenaViewFade.test.ts src/physics/arenaSupersonic.test.ts
```
