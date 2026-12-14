// Usage: node scripts/replay-camera.cjs /path/to/telemetry [compiled-baseline-directory]
const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')
const cp = require('node:child_process')
const directory = process.argv[2] && path.resolve(process.argv[2])
if (!directory) {
  console.error('Supply the telemetry directory')
  process.exit(1)
}
const root = path.resolve(__dirname, '..')
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'airdojo-camera-'))
const deg = 180 / Math.PI
const wrap = (x) => Math.atan2(Math.sin(x), Math.cos(x))
const vec = (a) => ({ x: a[0], y: a[1], z: a[2] })
const clamp = (x, a, b) => Math.min(b, Math.max(a, x))
const mean = (a) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : NaN)
const stats = (a) => {
  const sorted = a
    .filter(Number.isFinite)
    .map(Math.abs)
    .sort((a, b) => a - b)
  return sorted.length
    ? [
        mean(sorted),
        Math.sqrt(mean(sorted.map((x) => x * x))),
        sorted[Math.ceil(sorted.length * 0.95) - 1],
        sorted[sorted.length - 1],
      ]
    : [NaN, NaN, NaN, NaN]
}
const fmt = (a) => a.map((x) => (Number.isFinite(x) ? x.toFixed(3) : 'n/a')).join(' ')
const keys = [
  'yaw',
  'pitch',
  'distance',
  'height',
  'vfov',
  'yawRate',
  'pitchRate',
  'yawAcceleration',
  'pitchAcceleration',
  'carScreen',
  'ballScreen',
]
const fresh = () => Object.fromEntries(keys.map((k) => [k, []]))
const screen = (point, car, pose, vfov, aspect) => {
  const sy = Math.sin(pose.yaw),
    cy = Math.cos(pose.yaw),
    sp = Math.sin(pose.pitch),
    co = Math.cos(pose.pitch)
  const x = point[0] - car[0] + pose.distance * sy,
    y = point[1] - car[1] - pose.height,
    z = point[2] - car[2] + pose.distance * cy
  const forward = x * sy + z * cy,
    depth = forward * co + y * sp
  if (depth <= 1e-6) return null
  const tan = Math.tan(vfov / deg / 2)
  return [(x * cy - z * sy) / (depth * tan * aspect), (y * co - forward * sp) / (depth * tan)]
}
const measuredScreen = (p, m) => {
  const [x, y, z] = p,
    w = m[3] * x + m[7] * y + m[11] * z + m[15]
  return w > 1e-6
    ? [(m[0] * x + m[4] * y + m[8] * z + m[12]) / w, (m[1] * x + m[5] * y + m[9] * z + m[13]) / w]
    : null
}
const screenError = (a, b) =>
  a && b && [...a, ...b].every((v) => Math.abs(v) <= 1)
    ? 50 * Math.hypot(a[0] - b[0], a[1] - b[1])
    : NaN
// SIGVA capture uses the opposite screen-X basis to Three.js for these
// coordinate conventions. Compare in the capture convention, not a mirrored view.
const coherent = (x) => {
  const m = x.arenaMvp
  for (const [model, mvp] of [
    [x.carModel, x.carMvp],
    [x.ballModel, x.ballMvp],
  ]) {
    if (!model || !mvp || model.length !== 16 || mvp.length !== 16) return false
    for (let col = 0; col < 4; col++)
      for (let row = 0; row < 4; row++) {
        let q = 0
        for (let k = 0; k < 4; k++) q += m[k * 4 + row] * model[col * 4 + k]
        if (!Number.isFinite(q) || Math.abs(q - mvp[col * 4 + row]) > 0.001) return false
      }
  }
  const c = [...x.camera, 1]
  return [0, 1, 3].every(
    (row) => Math.abs(c.reduce((sum, v, k) => sum + m[k * 4 + row] * v, 0)) < 0.001,
  )
}
const append = (dest, src) => {
  for (const k of keys) for (const v of src[k]) dest[k].push(v)
}
function airdojoAudit(file, d) {
  const errors = fresh()
  let n = 0,
    clamped = 0,
    skipped = 0
  for (const s of d.samples) {
    const a = s.displayedPose,
      b = s.solverPose,
      u = s.input?.uuToScene
    if (s.mode !== 'ball' || !a || !b || !u || !s.viewMatrix || !s.camera) {
      skipped++
      continue
    }
    const v = s.viewMatrix,
      off = s.camera.map((x, i) => x - s.car[i])
    const yaw = Math.atan2(-v[2], -v[10]),
      pitch = Math.asin(clamp(-v[6], -1, 1))
    errors.yaw.push(wrap(a.yaw - yaw) * deg)
    errors.pitch.push((a.pitch - pitch) * deg)
    errors.distance.push((a.distance - Math.hypot(off[0], off[2])) / u / 100)
    errors.height.push((a.height - off[1]) / u / 100)
    const vf = 2 * Math.atan(Math.tan(a.horizontalFov / deg / 2) / s.aspect) * deg
    errors.vfov.push(vf - s.verticalFov)
    if (s.rawDtSec > s.dtSec + 1e-6) clamped++
    n++
  }
  console.log(
    `AIRDOJO ${file}: ${n} ball frames, ${skipped} skipped, ${clamped} clamped dt; displayed -> actual MAE: ${fmt(keys.slice(0, 5).map((k) => stats(errors[k])[0]))}`,
  )
}
try {
  const ts = path.join(root, 'node_modules', 'typescript', 'bin', 'tsc')
  // Compile explicit files from an isolated cwd. This works with TS 5.x and
  // newer TS versions without requiring the version-specific --ignoreConfig.
  const sources = [
    'empiricalBallCamera',
    'ballCameraFraming',
    'ballCameraPose',
    'cameraSwivel',
  ].map((f) => path.join(root, 'src', 'three', f + '.ts'))
  cp.execFileSync(
    process.execPath,
    [
      ts,
      '--strict',
      '--target',
      'es2022',
      '--module',
      'commonjs',
      '--skipLibCheck',
      '--outDir',
      tmp,
      ...sources,
    ],
    { cwd: tmp, stdio: 'inherit' },
  )
  const baseline = process.argv[3] && path.resolve(process.argv[3])
  const libs = [
    ...(baseline ? [require(path.join(baseline, 'empiricalBallCamera.js'))] : []),
    require(path.join(tmp, 'empiricalBallCamera.js')),
  ]
  const labels = baseline ? ['baseline', 'current'] : ['current']
  const totals = libs.map(fresh)
  let count = 0
  let rejectedMatrices = 0,
    rejectedTiming = 0
  const projectionChecks = []
  const peaks = libs.map(() => ({ yaw: [], pitch: [], distance: [], ballScreen: [] }))
  console.log(
    'Mean absolute errors: yaw(deg), pitch(deg), distance(m), height(m), vertical FOV(deg)',
  )
  const files = fs
    .readdirSync(directory)
    .filter((f) => f.endsWith('.json'))
    .sort()
  for (const file of files) {
    const d = JSON.parse(fs.readFileSync(path.join(directory, file)))
    if (!Array.isArray(d.samples)) continue
    if (d.application === 'AirDojo') {
      airdojoAudit(file, d)
      continue
    }
    if (
      !/^sigva-(around|boost|free-play|telemetry_|car-upper|under-the|aerial|ball-crossing|static|height-|tightness-)/.test(
        file,
      )
    )
      continue
    const aspect = d.metadata?.canvas?.width / d.metadata?.canvas?.height || 1646 / 1254
    const errors = libs.map(fresh)
    let bad = 0,
      gaps = 0
    let prev = null
    let states = libs.map(() => null)
    let history = libs.map(() => null)
    let n = 0
    const stiffness = file.includes('tightness-min')
      ? 0
      : file.includes('tightness-mid')
        ? 0.5
        : file.includes('tightness-max')
          ? 1
          : 0.35
    const height = file.includes('height-60') ? 0.6 : file.includes('height-160') ? 1.6 : 1.1
    for (const x of d.samples) {
      if (!x.carModel || !x.ballModel || !x.arenaMvp || !x.camera || x.t < 0) continue
      if (!coherent(x)) {
        bad++
        prev = null
        states = libs.map(() => null)
        history = libs.map(() => null)
        continue
      }
      const p = x.carModel.slice(12, 15),
        b = x.ballModel.slice(12, 15),
        m = x.arenaMvp,
        c = x.camera
      const dt = prev ? (x.t - prev.t) / 1000 : 0,
        v = prev && dt > 0 ? p.map((a, i) => (a - prev.p[i]) / dt) : [0, 0, 0]
      prev = { t: x.t, p }
      if (dt <= 0 || dt > 0.15 || Math.hypot(...v) > 40) {
        gaps++
        states = libs.map(() => null)
        history = libs.map(() => null)
        continue
      }
      const yaw = Math.atan2(m[3], m[11]),
        pitch = Math.asin(clamp(m[7], -1, 1)),
        dist = Math.hypot(c[0] - p[0], c[2] - p[2]),
        h = c[1] - p[1],
        fov = 2 * Math.atan(1 / Math.hypot(m[1], m[5], m[9])) * deg
      // Validate the projection convention using the measured camera itself.
      const measuredPose = { yaw, pitch, distance: dist, height: h }
      const refScreen = measuredScreen(b, m),
        reconstructed = screen(b, p, measuredPose, fov, aspect)
      if (refScreen && reconstructed && [...refScreen, ...reconstructed].every(Number.isFinite))
        projectionChecks.push(screenError(refScreen, reconstructed))
      for (let i = 0; i < libs.length; i++) {
        const lib = libs[i],
          r = lib.solveEmpiricalBallCamera({
            car: vec(p),
            ball: vec(b),
            velocity: vec(v),
            uuToScene: 0.01,
            distance: 2.7,
            height,
            angleDeg: -3,
            horizontalFov: 110,
            stiffness,
            aspect,
            fallbackYaw: yaw,
            azimuth: 0,
            elevation: 0,
            dtSec: dt,
            disableSpeedDistance: false,
            previousTracking: states[i],
          })
        states[i] = r.tracking
        const a = r.pose,
          e = errors[i],
          vf = lib.horizontalToVerticalFov(a.horizontalFov, aspect)
        e.yaw.push(wrap(a.yaw - yaw) * deg)
        e.pitch.push((a.pitch - pitch) * deg)
        e.distance.push(a.distance - dist)
        e.height.push(a.height - h)
        e.vfov.push(vf - fov)
        const prior = history[i]
        let rates = null
        if (prior && dt >= 0.005 && prior.dt >= 0.005) {
          rates = [
            (wrap(a.yaw - prior.aYaw) / dt) * deg,
            ((a.pitch - prior.aPitch) / dt) * deg,
            (wrap(yaw - prior.yaw) / dt) * deg,
            ((pitch - prior.pitch) / dt) * deg,
          ]
          e.yawRate.push(rates[0] - rates[2])
          e.pitchRate.push(rates[1] - rates[3])
          if (prior.rates) {
            const step = (dt + prior.dt) / 2
            e.yawAcceleration.push((rates[0] - rates[2] - prior.rates[0] + prior.rates[2]) / step)
            e.pitchAcceleration.push((rates[1] - rates[3] - prior.rates[1] + prior.rates[3]) / step)
          }
        }
        history[i] = { aYaw: a.yaw, aPitch: a.pitch, yaw, pitch, dt, rates }
        e.carScreen.push(screenError(screen(p, p, a, vf, aspect), measuredScreen(p, m)))
        e.ballScreen.push(screenError(screen(b, p, a, vf, aspect), measuredScreen(b, m)))
        for (const k of Object.keys(peaks[i])) {
          const error = e[k].at(-1)
          if (!Number.isFinite(error)) continue
          const list = peaks[i][k]
          if (list.length < 5 || Math.abs(error) > Math.abs(list.at(-1).error)) {
            list.push({
              file,
              t: x.t / 1000,
              error,
              dt,
              car: p,
              ball: b,
              observed: {
                yaw: yaw * deg,
                pitch: pitch * deg,
                distance: dist,
                height: h,
              },
              predicted: {
                yaw: a.yaw * deg,
                pitch: a.pitch * deg,
                distance: a.distance,
                height: a.height,
              },
              targetPitch: r.tracking.targetPitchOffset * deg - 3,
            })
            list.sort((a, b) => Math.abs(b.error) - Math.abs(a.error))
            if (list.length > 5) list.pop()
          }
        }
      }
      n++
    }
    rejectedMatrices += bad
    rejectedTiming += gaps
    if (bad || gaps)
      console.log(`  QC ${file}: ${bad} incoherent matrices, ${gaps} timing/reset boundaries`)
    if (n) {
      count += n
      errors.forEach((e, i) => append(totals[i], e))
      console.log(
        file,
        n,
        errors.map((e) => fmt(keys.slice(0, 5).map((k) => stats(e[k])[0]))).join(' -> '),
      )
      for (let i = 0; i < libs.length; i++) {
        const e = errors[i]
        console.log(
          `  ${labels[i]} pitch RMSE/P95/MAX ${fmt(stats(e.pitch).slice(1))}; pitchRate MAE ${fmt([stats(e.pitchRate)[0]])}; ball screen MAE ${fmt([stats(e.ballScreen)[0]])} (${e.ballScreen.filter(Number.isFinite).length} frames)`,
        )
      }
    }
  }
  console.log(
    'Projection self-check (measured pose, visible ball):',
    fmt(stats(projectionChecks)),
    `n=${projectionChecks.filter(Number.isFinite).length}`,
  )
  console.log(
    'QC TOTAL',
    rejectedMatrices,
    'incoherent matrices;',
    rejectedTiming,
    'timing/reset boundaries',
  )
  console.log(
    'TOTAL',
    count,
    totals.map((e) => fmt(keys.slice(0, 5).map((k) => stats(e[k])[0]))).join(' -> '),
  )
  console.log(
    'Detailed metrics (MAE RMSE P95 MAX; angle deg, distance m, rates deg/s, acceleration deg/s², screen normalized percentage points; screen samples require both centres in view)',
  )
  for (let i = 0; i < libs.length; i++)
    for (const k of keys)
      console.log(
        labels[i],
        k,
        fmt(stats(totals[i][k])),
        `n=${totals[i][k].filter(Number.isFinite).length}`,
      )
  if (process.env.CAMERA_OUTLIERS)
    fs.writeFileSync(
      path.resolve(process.env.CAMERA_OUTLIERS),
      JSON.stringify({ labels, peaks, rejectedMatrices, rejectedTiming }, null, 2),
    )
} finally {
  fs.rmSync(tmp, { recursive: true, force: true })
}
