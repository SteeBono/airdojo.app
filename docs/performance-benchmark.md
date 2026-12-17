# Browser performance benchmark

This standalone Playwright suite is intentionally outside `e2e/`. It does not
run as part of the regression suite or impose hardware-dependent FPS thresholds.
The benchmark runs against the production preview and uses the real asset pack.

## Run (Windows PowerShell)

Close any other AirDojo tabs, games and heavy GPU applications. Keep the
benchmark window in the foreground and use the same power/display configuration
when comparing runs. Use an approved browser with hardware acceleration enabled.

```powershell
$env:PLAYWRIGHT_CHANNEL = "msedge"
npm run build
npx playwright test --config playwright.benchmark.config.ts --headed
```

On a personal machine with Playwright's bundled Chromium installed, omit the
channel setting. The suite uses a new browser context, port 4174, a fixed
1280 x 720 CSS viewport and a device scale factor of 1. It does not touch the
user's usual browser profile or its saved settings. The test runner runs only one
worker. No software rendering flags are forced. Do not compare hardware results
with a software renderer, different monitor refresh rate, or headless results.

The console prints the paths to `benchmark.json` and `benchmark.html` under
`test-results/benchmark/`. Save them outside that directory before rerunning;
Playwright cleans the output directory at the beginning of a run. Partial data
is written on ordinary test failures when the process can still run its cleanup.
Send the JSON for analysis or open the HTML locally in a browser.

## Protocol

- Cold startup in a new browser context: from navigation to the exact AirDojo
  home heading, including asset preparation. Warm startup: reload in that same
  context. The manifest version, pack URL, pack byte size and cache completeness
  are checked after each startup. This does not measure network wire bytes; a
  service worker's own fetches are not reliably visible in page Resource Timing.
- First and warm Free Play entries in Enhanced at 100% render resolution and
  unlimited FPS, then Ultra-light at the same resolution, then a 30 FPS cap,
  then adaptive resolution with 200% as its ceiling. All other settings are
  consistent. Anti-aliasing is requested in all profiles; Ultra-light disables it
  on renderer creation as designed. Effective settings are measured separately.
- Rings (default curated map) and Garage (internal 30 FPS cap).
- A three-second settling interval precedes each ten-second sample. Raw samples
  are retained, including the adaptive profile's settling interval. These are
  idle/static training scenes, not a standardized driving or input workload.
  Loading times for training include navigation through Play and readiness of
  its HUD; Garage reports time to canvas attachment, not GLTF completion.
- Five alternating Free Play/Rings mount/unmount cycles, after an initial
  post-warmup menu memory baseline. Heap measurements use Chromium CDP after a
  requested GC between scenes when available. They are `null` if unsupported.
  WASM capacity is sampled in the actual game document, not a separate module.

## Measurements and interpretation

The optional probe is injected by Playwright before loading the page. It records
only frames that reach the final renderer, with no sampling during ordinary
play. Frame timestamps mark the beginning of the main draw, after the optional
reflection and shadow passes. Differences include elapsed wall time between
rendered frames (not GPU execution duration). Mean FPS is reciprocal mean frame
interval; 1% low is reciprocal mean of the slowest 1% of intervals; minimum FPS
is reciprocal of the longest interval. P95/P99 use the nearest-rank definition.
The first interval is necessarily omitted. The DPR range and raw per-frame
DPR values show adaptive behaviour during the sample. No resolution drop is
expected when a machine can sustain the target FPS.

Draw calls and triangles are all-pass counts when `renderer.info.autoReset` is
false (Practice); otherwise they describe the last render (e.g. Garage).
Geometries and textures are Three.js allocation counters, not VRAM bytes.
JS heap is not total browser RAM, and WASM linear-memory capacity is not native
live allocated bytes. A flat trace does not prove that there are no leaks.
Compare repeat runs on the same hardware and browser before making decisions.

For an independent native stress test, also run:

```bash
node scripts/performance-audit-wasm.mjs
```

For the pure metric calculations:

```bash
node --experimental-strip-types --test benchmarks/metrics.test.mjs
```

No new dependencies, WASM rebuild or changes to regression tests are required.

For the recorded dynamic gameplay results and optional CPU/GPU timings, see
[Phase 2](performance-benchmark-phase2.md). For focused lifecycle measurements,
see [memory isolation](memory-leak-investigation.md).
