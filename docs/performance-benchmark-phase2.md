# Performance benchmark: Phase 2

This is an opt-in production benchmark, not an E2E regression gate. Phase 1
(`playwright.benchmark.config.ts`) remains unchanged and is the static-scene
baseline. Phase 2 has its own config, port, tests and report directory. It does
not change RocketSim's tick rate, inputs, camera, quality settings defaults or
native binary. No new dependencies are required.

## Run (Windows PowerShell)

```powershell
$env:PLAYWRIGHT_CHANNEL = "msedge"
npm run build
npx playwright test --config playwright.benchmark.phase2.config.ts --headed --workers=1
```

Run only memory or only dynamic gameplay:

```powershell
npx playwright test --config playwright.benchmark.phase2.config.ts --headed -g "memory stress"
npx playwright test --config playwright.benchmark.phase2.config.ts --headed -g "dynamic gameplay"
```

For a short smoke run, set `$env:AIRDOJO_MEMORY_CYCLES = "4"` (range 2-200).
Remove the override using `Remove-Item Env:AIRDOJO_MEMORY_CYCLES` to return to 50.
The two tests use separate fresh browser contexts. Keep the headed browser in
front and do not interact with it. Use the same hardware, refresh rate, viewport,
browser and power profile when comparing runs. The preview server uses port 4175.

## Memory protocol

1. Load production, wait for the service worker to control the document and
   configure Enhanced at 100%, unlimited FPS, AA/interpolation enabled.
2. Record initial menu memory. Warm up both Free Play and default curated Rings
   twice each before establishing the measured baseline (cycle 0).
3. Alternate Free Play and Rings for 50 measured cycles (25 each). Each scene
   must actually render during a 750 ms dwell and must release its canvas on
   exit. After returning to the main menu, allow two animation frames to settle,
   then request GC through Chromium CDP and sample memory.
4. Store JS used heap, optional backing-storage bytes, documents, DOM nodes,
   JS event listeners and WASM linear-memory capacity. Report initial, baseline,
   per-cycle samples, total growth, full slope and slope over the last half.

CDP access may be restricted: unavailable values are null, not zero. The slopes
are descriptive, not pass/fail thresholds. JS heap excludes many browser/native
allocations. Backing storage and WASM capacity are not live allocated bytes;
none of these metrics directly measures VRAM. A persistent positive tail slope
warrants further investigation (e.g. comparing DevTools heap snapshots and
retainer paths); a flat slope does not prove that no leak exists.

## Dynamic protocol

Five 20-second Free Play runs, preceded by 3 seconds of neutral warmup. All
runs request AA/interpolation, use the same arena, fresh car/ball spawn, default
bindings, default simulation speed (1x), infinite boost, and initially disable
ball camera. Runs: Enhanced 100%, Ultra-light 100%, Adaptive 200% ceiling,
then Enhanced and Ultra-light 100% with detailed profiling enabled.

The scripted standard Gamepad API input uses a monotonic wall-time schedule
in the page. It exercises acceleration, braking, boost, powerslide, steering,
jump/aerial input, ball placements/launch, ball-camera toggle and camera swivel.
It goes through ordinary gameplay input polling and bindings. Car input and
motion, ball movement, and the camera toggle are checked. Actual contacts and
flight depend on the simulated trajectory: counts are measurements, not guaranteed
shot results. This is a repeatable workload, not bit-identical replay or a
substitute for a skilled human. The car/ball position deltas include teleports
from normal ball actions; speed is measured separately from velocity telemetry.

Before each measured run, a short readiness check verifies frame, physics, car
and ball callbacks and confirms that physics timing is disabled in this check.
All dynamic runs record actual draw intervals, physics tick counts and motion.
World CPU timing is opt-in; its summary is null when profiling is disabled. A tick throughput near 120/s indicates that the fixed-step
simulation is keeping up at 1x. The native step timing and detailed render
profiling are only collected in the final two runs, to avoid contaminating
ordinary frame-pacing comparisons with GPU query overhead.

- World CPU duration: elapsed wall-clock time in `world.tickFrame`, including
  native stepping, control/telemetry synchronization and gameplay callbacks.
- Native CPU duration: elapsed time around `world.step(ticks)` in the WASM
  facade. This is part of world CPU duration, not additive. Includes any settle
  steps performed in that call path during the sample.
- Render CPU duration: elapsed wall-clock time from immediately before scheduled
  offscreen passes to the final main draw completing on the JS thread. Includes
  submission and driver waits, not GPU completion or all browser CPU work.
- GPU duration: asynchronous `EXT_disjoint_timer_query_webgl2` elapsed-time
  queries bracketing the same scheduled offscreen/final draw region. Excludes
  browser composition. Only available on supporting hardware/browser; no
  blocking `gl.finish()` or readback. A maximum of 12 queries can be pending.
  Disjoint results are discarded; if any disjoint status occurs, interpret the
  entire GPU run cautiously or repeat it. Unavailable results are null, not zero.
  Pending queries at the end of the run are discarded, and query coverage and
  statuses are reported. Instrumented FPS is not the primary FPS comparison.

The probes perform no sampling in normal gameplay; optional callbacks are
installed exclusively by Playwright and removed when capture ends. A few
inexpensive probe checks remain in the regular code path.

## Reports

The console prints paths below `test-results/benchmark-phase2/`:

- `benchmark-phase2-memory.json` / `.html`
- `benchmark-phase2-dynamic.json` / `.html`

JSON includes readiness checks (`telemetryChecks`), raw frame samples, optional CPU/GPU timings, input/motion summary,
asset manifest version, hardware metadata and partial results on ordinary
failures. HTML contains the summaries. Preserve results outside the output
folder before rerunning, because Playwright clears it. Phase 1 results are in
a separate directory and are not overwritten by this command.

For independent metric and GPU-query lifecycle tests (Node 22+):

```powershell
node --experimental-strip-types --test benchmarks/metrics.test.mjs benchmarks/phase2Metrics.test.mjs benchmarks/benchmarkGpuTimer.test.mjs
```

The GPU tests use a mocked WebGL context; real query support and performance
must be validated by running the headed benchmark on actual hardware.

## Validation results

Recorded 2026-12-17, asset version `73f65d272c8b73ac4149`. Windows, headed Edge
159.0.4402.55, Intel Core i7-1355U, Intel Iris Xe (ANGLE/D3D11), approximately
16 GB RAM, 1280 × 720 CSS viewport, device DPR 1. Five scenarios completed;
`failure` is null, `errors` is empty, and all telemetry readiness checks passed.

| Profile                           | Mean FPS | 1% low FPS | P95 ms | P99 ms | Max ms | Physics ticks |
| --------------------------------- | -------: | ---------: | -----: | -----: | -----: | ------------: |
| Enhanced / 100%                   |    59.95 |      43.56 |   17.9 |   18.7 |   39.6 |          2401 |
| Ultra-light / 100%                |    59.99 |      52.89 |   17.5 |   18.1 |   25.3 |          2400 |
| Adaptive / 200% ceiling           |    58.94 |      29.67 |   18.5 |   24.1 |  103.0 |          2396 |
| Enhanced / 100% / instrumented    |    59.99 |      49.00 |   17.8 |   18.7 |   24.8 |          2400 |
| Ultra-light / 100% / instrumented |    59.99 |      53.12 |   17.6 |   18.1 |   25.3 |          2401 |

At 100% resolution, Enhanced averaged 242.36 draw calls and 89,344 triangles;
Ultra-light averaged 137.12 and 66,404. Effective antialiasing was enabled for
Enhanced and Adaptive, disabled for Ultra-light. Adaptive operated at DPR
1.875–2.0, ended at 2400 × 1350, and showed worse tail latency than fixed 100%.

Instrumented timings (milliseconds; native timing is a subset of world CPU):

| Profile | World CPU/frame | Native step/sample | Render CPU/frame | GPU/frame | GPU P95 | GPU coverage |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Enhanced / 100% / instrumented | 0.351 | 0.085 | 1.331 | 8.589 | 10.599 | 99.75% |
| Ultra-light / 100% / instrumented | 0.396 | 0.100 | 1.795 | 5.290 | 6.540 | 99.83% |

No GPU disjoint status was observed. Both instrumented runs collected one native
step timing per tick. Ultra-light reduced mean GPU duration by 38.4% and
improved uninstrumented 1% low FPS by 21.4% relative to Enhanced. CPU and GPU
intervals can overlap; do not sum them to predict frame time. At 1x, throughput
was 119.75–120.04 ticks/s across the five profiles; throttle, boost, jump,
steering, car motion and ball motion were observed in every run.

This completes the recorded dynamic benchmark validation, not a universal
performance guarantee. It is one run on one device; repeat in different orders
and power/display configurations before drawing broad conclusions. The roughly
60 FPS cadence does not establish performance at 120/144/240 Hz. Adaptive
frame pacing and high-refresh-rate benchmarking are optional future work, not
release gates. The current adaptive heuristic remains unchanged.
