# Arena Visual V3.3: Open Sky

Apply on top of Arena Visual V3.2. Only files under `src/three` are modified. No physics, bridge, WASM, scene-global lighting or settings changes. No third-party assets or additional packages.

- `arenaVisual.ts`: `OPEN_ROOF_VISUAL.enabled` defaults to true. Set false and reload for the V3.2 canopy, ceiling material and dark background. `showClouds` can be disabled independently.
- `ArenaSky.tsx` + `arenaSkyShaders.ts`: view-direction background, drawn before opaque objects without writing/testing depth; static 2D value-noise cloud layer with 4 octaves (2 in minimal mode). No camera state mutation or animation. Linear colors converted via Three's output colorspace chunk. The sky has no lighting/reflection influence.
- `ArenaStadium.tsx`: narrower upper coping and lower external fascia; existing stands, colors, and LED strip preserved. The structural ring is outside the playable envelope.
- `ArenaRendererV3.tsx`: arena-local sky and ceiling grid with zero fill opacity and 0.18 line opacity; geometry and camera cutaway remain in place. All V3.2 banks, floor markings and goals unchanged.

## Validation

Strict TypeScript check on pure visual modules passed. 21 existing/new geometry and shader-source tests passed through a local Node assertion harness (not full Vitest). Chromium could not initialize EGL; GLSL compilation and rendered visuals have not been verified. Full React build requires the original project dependencies. No physical benchmark rerun because no physics file changed.

In the project root:

```bash
npx tsc --noEmit
npx vitest run src/three/arena/arenaOpenRoof.test.ts src/three/arena/arenaVisual.test.ts src/three/arena/arenaSurfaceLayout.test.ts src/physics/arenaGoalOpening.test.ts
npm run dev
```

Check overhead camera, wall/ceiling driving, ball cam against clouds, minimal vs standard/enhanced, visual rollback and FPS. No WASM rebuild required.
