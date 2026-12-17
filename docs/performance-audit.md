# Performance and resource lifecycle audit

The DOM UI and the rendering/physics layers are independent. GPU resources created by a scene
must be released by their owner; a scene must not dispose textures or geometries borrowed from the
shared GLTF, HDR or texture loaders. The native WASM world is destroyed by its controller.

## Ownership after the audit

- Vehicle models explicitly own cloned materials and replacement texture wrappers. The original
  loader geometry, texture sources and wheel textures remain shared.
- The ball GLTF instance clones geometry, materials and texture wrappers to keep
  renderer-facing objects separate from the document-scoped loader cache. Materials
  and texture wrappers have explicit disposal; see the [ownership review note](memory-leak-investigation.md#ownership-review-note)
  for the remaining geometry registration inconsistency.
- Native map render geometries are shared within a map renderer, not across the entire app.
  Replacing the map or leaving the scene disposes the old owner's GPU resources. The cache keeps
  object identities during React StrictMode effect replay, so Three can upload them again.
- Sky dome material and distant landmark geometries have explicit cleanup. Arena geometry templates
  are a bounded CPU-only cache; scene clones, reflection targets and shadow targets have their own
  disposal paths.
- Frame pacer, adaptive controller and monitor scratch buffers are initialized lazily once per
  mounted instance. Changing the adaptive configuration still remounts its keyed controller.
- A lost WebGL context blocks gameplay and resets the physics clock. A restored Practice scene
  stays paused until the player resumes. No fixed-step algorithm or normal input mapping is changed.
- The shared Web Audio context and decoded audio cache intentionally survive route transitions.
  The decoded cache targets 64 MiB (one oversized entry can remain); active voices may hold additional
  buffers. Vehicle and impact audio managers have separate ownership and cleanup paths.

## Native smoke/stress test

Run `node scripts/performance-audit-wasm.mjs` to create, step and destroy 40 native worlds,
compare their telemetry and report the WASM linear-memory capacity. The script runs without npm
dependencies. Stable capacity is a useful smoke check, not proof that the native allocator has no
leaks.

## Repeatable browser audit (production build)

1. Run `npm run check`, then `npm run preview`. Use the same browser, viewport, quality, DPR,
   FPS limit, and test map throughout a comparison. Disable extensions if possible.
2. In Video enable the performance HUD, disable adaptive resolution and Ultra-light, and select
   a fixed FPS limit supported by the monitor. Warm up Free Play, Garage and the Rings maps once.
3. Record the baseline after returning to the main menu. In Chromium DevTools use Memory > Heap
   snapshot, and use the Memory panel's garbage collection control before comparable snapshots.
4. Repeat a fixed sequence 10–20 times: Free Play > menu > Garage (change vehicle/skin) > menu >
   Rings (change curated/procedural map) > menu. Wait for scene initialization before each exit.
   Record the JS heap, retained renderer/canvas objects, and detached DOM nodes at the same endpoint.
5. In a separate run, compare the HUD geometry/texture counts, FPS and p95/p99 frame times in the
   **same** scene after warmup. Renderer counters are per renderer, not total browser VRAM.
6. Use a short Performance recording with memory enabled to check frequent allocations, long
   tasks and time spent in rendering. Compare Enhanced, Ultra-light and 50% render resolution
   separately; do not combine settings if attributing a performance improvement.
7. Optional local diagnostic: from DevTools Console during Practice, run the snippet below.
   Verify the recovery message, a stationary simulation, and that restoration leaves the game
   paused. Do not run this while recording an important training session.

```js
const canvas = document.querySelector('canvas')
const gl = canvas?.getContext('webgl2')
const extension = gl?.getExtension('WEBGL_lose_context')
if (extension) {
  extension.loseContext()
  setTimeout(() => extension.restoreContext(), 3000)
}
```

If the extension is unavailable, skip this check. Test a new session after recovery as well.
A retained cache or a WASM linear-memory high-water mark is not by itself a leak. Look for
unbounded growth after warmup across comparable iterations and inspect retaining paths. Browser
process RAM, JS heap, WASM linear memory and GPU allocations are different measurements.

## Recorded validation

See [dynamic benchmark results](performance-benchmark-phase2.md#validation-results)
and [Free Play memory isolation results](memory-leak-investigation.md#validation-results).
The current benchmark set is the stabilization baseline; future optimization
requires a reproducible workload and a measured improvement.
