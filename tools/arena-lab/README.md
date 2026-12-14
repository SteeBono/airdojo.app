# Arena diagnostics

Run from the repository root. These tools are offline development aids; they are not shipped in the browser bundle. Keep reference captures and generated reports local.

| Tool                                                                                  | Purpose                                                                                                                                                                          |
| ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `arena-shape-audit.py`                                                                | Ray intersection and normal comparisons against a local reference mesh. Accepts a reference file and optional `--arena-json`; otherwise compiles the active procedural collider. |
| `bake-goal-charts.py`                                                                 | Computes a continuous conformal/locally rigid UV chart from a supplied goal mesh JSON; used to generate `arenaGoalChartData.ts`.                                                 |
| `prepare-sigva-control-replay.py`                                                     | Selects short, usable aerial input windows from recorded telemetry.                                                                                                              |
| `replay-sigva-controls.mjs`                                                           | Replays selected input windows with the bundled RocketSim WASM.                                                                                                                  |
| `game-feel-native-throttle.mjs`, `game-feel-report.mjs`                               | Native throttle experiments and telemetry comparison summaries.                                                                                                                  |
| `ball-impact-native.mjs`, `car-surface-impact-native.mjs`, `wave-dash-native.mjs`     | Native impact and manoeuvre diagnostics.                                                                                                                                         |
| `free-play-ball-audit.cjs`, `free-play-ball-native.cjs`, `full-boost-pads-native.mjs` | Free-play and boost-pad diagnostics.                                                                                                                                             |

Python tools require NumPy/SciPy where imported; TypeScript compilation tools require the project's development dependencies. The Node native probes use the bundled WASM. Read each script's argument handling before use. Do not copy reference geometry into the runtime. Geometry comparisons do not prove physical equivalence.

See [telemetry](../../docs/telemetry.md) and [physics](../../docs/physics.md).
