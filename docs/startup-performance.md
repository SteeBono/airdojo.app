# Startup and scene preparation

## Startup (no WebGL renderer)

The production startup still prepares the versioned offline package before loading the game. The persistence request is best effort and never blocks startup; it is requested once per document after the cache has been prepared. A browser can deny the request or subsequently remove data when the user clears site storage.

During first gameplay preparation, AirDojo loads RocketSim, starts model and HDR requests, builds CPU render and collision templates, and decodes the gameplay sound effects into the existing `sharedAudioBufferCache`. The audio warmup uses the same URL keys and AudioContext as the vehicle mixers. It runs up to three concurrent tasks and stops scheduling work on timeout or unmount. Playback still requires browser user activation. Failed samples can be retried by the existing mixers; an in-flight shared fetch may finish after the warmup is cancelled. Music remains streamed from the offline cache. The existing 64 MiB decoded PCM budget is unchanged.

The collision template is private and is copied to each world's native scratch memory. No native shapes, worlds or pointers are shared between game modes. Geometry and RocketSim behavior are unchanged.

## Entering Practice

GPU shader programs are specific to the actual renderer/context. Compiling into a temporary startup Canvas is not a reliable way to warm up a later Canvas. To keep the menus free of WebGL, Practice now prepares its current scene while a loading overlay covers the Canvas:

1. Pause gameplay and block inputs; suspend the regular R3F frame loop.
2. Wait until the mode's world is ready (where applicable) and the selected vehicle assets are decoded.
3. Run `WebGLRenderer.compileAsync` on the actual scene after layout effects commit.
4. Draw one initial frame under the overlay to upload visible GPU resources, then restore the normal frame loop. The normal pause menu remains open if the user had paused.

A scene token prevents a late completion from unlocking another mode. The shader scheduler has a 15-second fallback and logs a warning before returning to ordinary rendering if shader preparation fails. World or asset failures still use the existing recovery path; the loading screen includes a recovery link. Rendering-specific work such as reflector passes, shader variants for hidden effects, and GPU uploads outside the first view can still occur later. Native worlds and native triangle shapes are still created per mode.

## Local validation

Run `npm run lint`, `npm run test:run`, and `npm run build` in the complete project. Vitest tests cover audio inventory, concurrent loading, cancellation, persistence outcomes, shader scheduler success/failure/timeout/stale completion, renderer clock restart, and collision geometry identity.

For production/offline validation, close old AirDojo tabs after a build so the versioned service worker can update, then run `npm run preview -- --port 4173`. Confirm the following console messages:

- `[AirDojo] Persistent storage:` (granted, denied, unsupported or unavailable)
- `[AirDojo] Arena CPU warmup:` (milliseconds)
- `[AirDojo] Audio warmup` (completed, total, failed, decodedMiB)
- `[AirDojo] Scene graphics warmup:` (milliseconds for the selected scene)

Switch repeatedly between Arena, Rings, Kickoff and Air Roll. Check that the loading overlay disappears, the resume button is enabled, physics and HUD update, cursor and controller menu focus behave normally, and audio plays after interaction. Generate a new procedural course and check that its world and graphics are prepared again. Use the browser Performance panel to compare mode-entry long tasks and first active gameplay frame times. Test context-loss/recovery and the offline reload with the preview server stopped. Persistent storage reduces the risk of automatic eviction, but is not an offline guarantee.
