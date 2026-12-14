// Inspect comparable captures, not a proof of physical parity. No npm dependencies.
import fs from 'node:fs'
const SCENE_TO_METERS = 120.507 / 2.6 / 100
function stats(values) {
  const a = values.filter(Number.isFinite).sort((a, b) => a - b)
  if (!a.length) return null
  const q = (p) => a[Math.floor((a.length - 1) * p)]
  return {
    n: a.length,
    median: +q(0.5).toFixed(3),
    p95: +q(0.95).toFixed(3),
    max: +a.at(-1).toFixed(3),
  }
}
function poseAngle(a, b) {
  if (!a || !b) return NaN
  const n = Math.hypot(...a) * Math.hypot(...b)
  if (!n) return NaN
  return (
    (2 * Math.acos(Math.min(1, Math.abs(a.reduce((s, x, i) => s + x * b[i], 0) / n))) * 180) /
    Math.PI
  )
}
function cameraDistances(frames, scale) {
  const pairs = frames
    .map(({ p, c }) =>
      p && c ? [Math.hypot(c[0] - p[0], c[2] - p[2]) * scale, (c[1] - p[1]) * scale] : null,
    )
    .filter(Boolean)
  return {
    cameraHorizontalMeters: stats(pairs.map((p) => p[0])),
    cameraHeightMeters: stats(pairs.map((p) => p[1])),
  }
}
for (const filename of process.argv.slice(2)) {
  const d = JSON.parse(fs.readFileSync(filename, 'utf8'))
  if (d.application === 'AirDojo') {
    const frames = (d.frames ?? []).filter((f) => f.physics && f.position && f.quaternion)
    const inputs = new Map((d.inputs ?? []).map((i) => [i.id, i]))
    const info = {
      file: filename,
      frames: frames.length,
      ticks: d.ticks?.length,
      inputs: d.inputs?.length,
      truncated: d.truncated,
      frameMs: stats(frames.map((f) => f.delta * 1000)),
      pollAgeMs: stats(
        (d.inputs ?? []).map((i) => i.t - i.rawGamepad?.sampledAt).filter((x) => x >= 0),
      ),
      modes: [...new Set((d.inputs ?? []).map((i) => JSON.stringify(i.settings)))].map((s) =>
        JSON.parse(s),
      ),
      byInterpolation: {},
    }
    for (const enabled of [false, true]) {
      const a = frames.filter((f) => (f.physics.interpolationAlpha != null) === enabled)
      info.byInterpolation[enabled ? 'on' : 'off'] = {
        n: a.length,
        positionDifferenceMeters: stats(
          a.map(
            (f) =>
              Math.hypot(...f.position.map((x, i) => x - f.physics.position[i])) * SCENE_TO_METERS,
          ),
        ),
        rotationDifferenceDegrees: stats(
          a.map((f) => poseAngle(f.quaternion, f.physics.quaternion)),
        ),
        pollToPresentationMs: stats(
          a.map((f) => f.t - inputs.get(f.inputId)?.rawGamepad?.sampledAt).filter((x) => x >= 0),
        ),
        verticalFov: stats(a.map((f) => f.verticalFov)),
        ...cameraDistances(
          a.map((f) => ({ p: f.position, c: f.cameraMatrix?.slice(12, 15) })),
          SCENE_TO_METERS,
        ),
      }
    }
    if (!frames.length) info.warning = 'No presentation frames; input/tick data only.'
    console.log(JSON.stringify(info, null, 2))
  } else if (d.metadata?.application === 'SIGVA') {
    const a = (d.samples ?? []).filter((f) => f.carModel?.length === 16 && f.camera?.length === 3)
    console.log(
      JSON.stringify(
        {
          file: filename,
          frames: a.length,
          frameMs: stats(
            a
              .slice(1)
              .map((f, i) => f.t - a[i].t)
              .filter((t) => t > 0),
          ),
          ...cameraDistances(
            a.map((f) => ({ p: f.carModel.slice(12, 15), c: f.camera })),
            1,
          ),
          warning:
            'SIGVA render-space model origin and AirDojo physics origin may differ. Compare matched maneuvers/settings only.',
        },
        null,
        2,
      ),
    )
  } else console.warn('Unsupported capture:', filename)
}
if (process.argv.length < 3)
  console.error('Usage: node tools/arena-lab/game-feel-report.mjs capture.json [capture.json ...]')
