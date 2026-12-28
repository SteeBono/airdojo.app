# AirDojo memory leak investigation

## Historical finding

Phase 2 recorded 50 successful cycles but the warmed JavaScript heap grew from
16,034,928 to 26,796,412 bytes. CDP DOM counters grew from 589 to 3,414 nodes
and 249 to 700 listeners. WASM linear capacity stayed at 16,908,288 bytes.
This motivated the isolation protocol below. See [validation results](#validation-results)
for the subsequent diagnosis and post-fix measurements.

## Run

Build the version you intend to measure (`npm run build`) and record its asset
version. The preview server serves the existing `dist/` without recompiling.
The benchmark does not modify application source or dependencies.

```powershell
$env:PLAYWRIGHT_CHANNEL = "msedge"
npm run build
npx playwright test --config playwright.leak.config.ts --headed --workers=1
```

Keep the browser in the foreground. Six tests use fresh contexts with four
warmup cycles each and ten measured cycles by default. The baseline uses the
existing Phase 2 video configuration (Enhanced, 100%, unlimited frame limit).
Each gameplay visit follows the real menu/pause/exit route. Garage visits
check a visible canvas, not whether every shader/model has finished loading.
The menu-only control visits Play and the Rings picker without mounting 3D.

For a focused investigation:

```powershell
npx playwright test --config playwright.leak.config.ts --headed -g "Free Play only"
npx playwright test --config playwright.leak.config.ts --headed -g "alternating with probe"
```

The `alternating without probe` case intentionally leaves the benchmark global
undefined. The `alternating with probe` case reproduces the Phase 2 frame count
observer. Both use the same test infrastructure; this is not a no-Playwright
control. Set `AIRDOJO_LEAK_CYCLES` to an integer 2–100 to vary measured cycles.
`AIRDOJO_LEAK_SNAPSHOTS=0` runs only counters, for a faster preliminary check.
Unset overrides with `Remove-Item Env:AIRDOJO_LEAK_CYCLES` etc.

## Protocol

- Four warmup cycles, then idle for 1.5 s and an additional 3.5 s. These delays
  are deliberate workload variables, not substitutes for readiness checks.
- Collect garbage and record a baseline, including connected DOM element count,
  CDP DOM counters, JS heap and backing storage. Capture a baseline heap snapshot
  and remeasure baseline after snapshot GC.
- After every visit and return to the menu, verify zero attached canvases,
  wait two RAFs, collect garbage and record counters. Check that the document
  has not been replaced by a navigation or reload.
- After the final cycle repeat the 1.5 s / additional 3.5 s idle checkpoints,
  then take the final snapshot. Idle times are minimum durations, excluding GC
  and instrumentation time. Window/document listener counts are optional CDP
  diagnostics; release the remote object group after each census.
- Compare heap graphs offline in Node, so snapshot analysis cannot retain
  browser scene objects. Record growing classes, new detached IDs and example
  strong-edge paths from the heap root. Exclude weak and shortcut edges.

## Results and limitations

Each test writes a unique `memory-leak-*.json` plus `baseline.heapsnapshot` and
`final.heapsnapshot` under `test-results/memory-leak/`. The JSON contains
per-cycle and settled counters, snapshot class differences and example paths.
Compare the _settled_ final values with the _settled_ baseline. Compare the
immediate sample with delayed checkpoints to identify deferred cleanup.
A stable connected DOM count with rising CDP counts suggests retained detached
DOM. A leak only when the probe is active implicates instrumentation, not
necessarily the game. If all 3D cases grow but menus do not, investigate common
Canvas/renderer lifecycle; if menus also grow, inspect shared navigation and
UI retention. Do not select a fix solely on these correlations.

The analyzer reports shallow self sizes, not retained sizes or dominators.
Detachedness may be unavailable in some browser versions; name-based detection
is a fallback. Object IDs are compared only within the same isolate, and paths
are examples, not proof of the only retainer. V8 ephemerons and native retention
may require DevTools Memory inspection. Snapshot collection can perturb memory.
No fixed leak threshold is enforced; test failures indicate execution/diagnostic
errors rather than a performance verdict.

To inspect snapshots in Edge DevTools: Memory > Load, load baseline and final,
select the final snapshot and Comparison, choose baseline, then inspect Retainers
for new detached Canvas/DOM nodes. Use the actual path to identify ownership.

## Validation results

The isolation tests localized the original linear retention to Free Play. The
alternating profiles reproduced roughly half the DOM/listener growth, with or
without the benchmark probe; Rings, Garage and Menus did not reproduce that
linear DOM/listener growth. Heap retainers implicated the cached ball GLTF
material `Graphite seam substrate`: renderer `dispose` callbacks on the shared
material kept previous renderer contexts reachable. The fix in
`src/three/BallModelGltf.tsx` and `src/three/ownedGltfScene.ts` isolates renderer-facing
resources from the cached GLTF scene. Materials and texture wrappers are tracked
by `OwnedGraphicsResources`; the decoded texture image source remains shared.

Focused Free Play rerun, 10 measured cycles, Edge on Windows (2026-12-17):

| Metric                         |    Before |     After |
| ------------------------------ | --------: | --------: |
| JS heap delta (bytes)          | 4,833,116 | 1,564,280 |
| DOM nodes delta                |     1,130 |         0 |
| JS event listeners delta       |       180 |         0 |
| Detached heap nodes, net delta |       770 |         0 |
| Backing storage delta (bytes)  |         0 |         0 |

The post-fix asset version is `9bebf129c52f598388ba`. JS heap grew from
14,072,792 to 15,637,072 bytes (67.6% less growth than the original run).
DOM nodes stayed at 317, listeners at 210, and detached heap nodes at 85.
The report identifies 77 newly detached IDs, but the total did not increase;
this is not evidence that every detached object was released immediately.
The previous linear DOM/listener retention is no longer reproduced by this
focused test. Remaining heap growth includes browser/V8 bookkeeping; its full
attribution and long-run plateau have not been established. A 50–100 cycle
repeat and repeat of the alternating profiles are optional follow-up checks.
Stable backing storage is not proof of no native/WASM leak, and heap counts are
not direct measurements of GPU memory.

### Ownership review note

The current `createOwnedGltfScene` registers cloned geometries, materials and texture wrappers with `OwnedGraphicsResources`. Meshes sharing a source geometry reuse a single clone within a scene. Cleanup disposes that clone and leaves cached resources and other instances alone.

The tests in `src/three/ownedGltfScene.test.ts` and `src/three/ownedGraphicsResources.test.ts` check this ownership boundary. The measurements above describe the recorded benchmark run. Repeat the lifecycle benchmark to assess a new build on the target device.

## Sharing

Heap snapshots can contain arbitrary strings, URLs, application data and other
sensitive values. Keep raw snapshots local initially, do not commit them, and
review summary JSON before sharing (property/class names may still contain
sensitive content). Send only the six JSON reports first. They have distinct
names to make compression safe:

```powershell
$reports = Get-ChildItem .\test-results\memory-leak -Recurse -Filter 'memory-leak-*.json'
Compress-Archive -Path $reports.FullName -DestinationPath "$env:USERPROFILE\Downloads\airdojo-memory-leak-reports.zip" -Force
```

The snapshot parser can also be run manually:

```powershell
node benchmarks/analyze-heap.mjs path/to/baseline.heapsnapshot path/to/final.heapsnapshot
node --test benchmarks/analyze-heap.test.mjs
```
