# Telemetry and empirical development

AirDojo uses local recordings to measure observable game behaviour, compare candidate algorithms and reproduce differences. These are development tools, not runtime dependencies, and do not provide access to the original Rocket League implementation. Use reference software and captures only where permitted. Do not distribute third-party meshes, binaries, assets or raw recordings without permission. The runtime arena and camera are independently implemented.

## Reference capture scripts

The scripts in `scripts/` are standalone browser-console development utilities for the SIGVA reference environment. They observe WebGL state and browser input; they are not installed in AirDojo or delivered to players. Reference application updates may invalidate program/uniform identification. Reload the reference page after an experiment or use the provided cleanup methods to restore hooks.

| Script                                | Captures / purpose                                                                                                                                          |
| ------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scripts/sigva-extractor.js`          | Rendered indexed geometry, transform and bounds inventory for local arena-shape measurements. Rendered surfaces are not necessarily collision surfaces.     |
| `scripts/sigva-telemetry-recorder.js` | Timestamped matrices (arena, car, ball), gamepad/keyboard state, markers and recording metadata. Used to reconstruct visible transforms and camera motion.  |
| `scripts/replay-camera.cjs`           | Offline comparison of measured camera poses and projected positions with AirDojo's current camera model, optionally against a separately compiled baseline. |

In an authorized local reference session, evaluate the relevant script in the browser console. The geometry utility exposes `sigvaArena.start(2)`, `sigvaArena.status()`, `sigvaArena.download()` and `sigvaArena.destroy()`. The telemetry recorder exposes `sigvaRecorder.start()`, `mark(label)`, `stop()`, `save()`, `download()`, `status()` and `destroy()`. The recorder can use the browser save-file picker when supported. Keep the two types of capture in separate local files. Observe the status before recording and keep recording windows short enough to inspect.

## AirDojo recorders

The corresponding local recorders live in `src/three/cameraTelemetryRecorder.ts` and `src/three/inputTelemetryRecorder.ts`. They are opt-in, bounded in memory and do not upload recordings. For a repeatable comparison, use matching camera settings, controller settings, aspect ratio and manoeuvre. Record the initial state, mark transitions and include settled intervals.

```js
window.airdojoCameraTelemetry.start('ballcam-dribble')
// Perform the manoeuvre, optionally marking transitions.
window.airdojoCameraTelemetry.mark('ball-crossing')
window.airdojoCameraTelemetry.stop()
window.airdojoCameraTelemetry.download()

window.airdojoInputTelemetry.start()
// Perform the input sequence.
window.airdojoInputTelemetry.stop()
window.airdojoInputTelemetry.download()
```

Camera recordings include pose, controls, configuration and observed motion. Input recordings associate raw input with requested/applied controls, native tick telemetry and rendered-frame presentation, including interpolation metadata. Preserve the format version when collecting or consuming captures; it is a data contract rather than a runtime feature switch.

## Offline analysis

Install normal project dependencies first. The replay script compiles the relevant TypeScript helpers locally, reads recording JSON and evaluates pose/projection errors. An optional compiled baseline directory allows a controlled comparison.

```sh
node scripts/replay-camera.cjs /path/to/telemetry
CAMERA_OUTLIERS=./camera-outliers.json node scripts/replay-camera.cjs /path/to/telemetry
python tools/arena-lab/prepare-sigva-control-replay.py /path/to/telemetry replay-windows.json
node tools/arena-lab/replay-sigva-controls.mjs replay-windows.json
```

The Python window selector uses NumPy and SciPy. It rejects discontinuous timestamps, implausible transforms and unsuitable input windows. Replay is not a full reconstruction of reference simulation. See [arena diagnostics](../tools/arena-lab/README.md) for shape and native physics probes.

## What the measurements informed

- **Camera:** elevation and yaw response, near/roof dribbles, aerial transitions, signed speed and supersonic response, FOV and smoothing. The model was refined through numerical error comparisons and in-browser playtests.
- **Controls:** stick response and analogue throttle, input direction and timing, comparison of requested and applied native controls. RocketSim remains the physics authority.
- **Arena:** measurement of bounds, bank profiles, corners and goal sections. The active procedural geometry is generated independently; native collision probes were used to inspect contact behaviour. Continuous goal-net UVs are baked from AirDojo's own mesh, not a reference asset.
- **Feedback:** impact and wave-dash timing, presentation cues and audio were assessed using native telemetry and observed motion. The recordings are reference measurements, not sound or model assets.

## Interpretation and limitations

Convert coordinate systems, units, matrix conventions and projection aspect explicitly. Browser sampling is not the reference engine's internal physics tick stream. Dropped samples, reset boundaries, interpolation and inconsistent matrices can bias derivatives or apparent latency. Distinguish position/projection error from control and collision error. Some captures were used for both model selection and evaluation; they are not independent validation data. No exact parity or recovered proprietary implementation is claimed.

Keep raw telemetry, local comparison meshes, generated reports and personal input logs out of public commits. Retain the scripts, reproducible methods and independently authored model parameters instead.
