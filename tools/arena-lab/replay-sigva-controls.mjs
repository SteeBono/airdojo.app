import create from '../../src/physics/wasm/rocketSim.mjs'
import fs from 'node:fs'
const m = await create(),
  cases = JSON.parse(fs.readFileSync(process.argv[2] ?? 'replay-windows.json'))
const modes = [
  'current',
  'raw',
  'axialRescale',
  'radialRescale',
  'gain1.3',
  'gain1.5',
  'invertYaw',
  'invertPitch',
]
const clamp = (x) => Math.max(-1, Math.min(1, x))
function input(x, y, mode) {
  const a = (v) => (Math.abs(v) < 0.15 ? 0 : v)
  const b = (v) => Math.sign(v) * Math.max(0, (Math.abs(v) - 0.15) / 0.85)
  let p = a(y),
    q = -a(x)
  if (mode === 'raw') {
    p = y
    q = -x
  }
  if (mode === 'axialRescale') {
    p = b(y)
    q = -b(x)
  }
  if (mode === 'radialRescale') {
    let l = Math.hypot(x, y),
      k = l > 0.15 ? Math.min(1, (l - 0.15) / 0.85) / l : 0
    p = y * k
    q = -x * k
  }
  if (mode.startsWith('gain')) {
    p = clamp(p * +mode.slice(4))
    q = clamp(q * +mode.slice(4))
  }
  if (mode === 'invertYaw') q = -q
  if (mode === 'invertPitch') p = -p
  return [p, q]
}
function run(c, mode) {
  const w = new m.PhysicsWorld(120)
  try {
    const id = w.spawnCarOctane()
    w.setCarState(id, ...c.pos, ...c.basis, ...c.vel, ...c.omega, 100)
    let k = 0
    const n = Math.round(c.duration * 120)
    for (let t = 0; t < n; t++) {
      while (k + 1 < c.times.length && c.times[k + 1] <= t / 120) k++
      const [p, q] = input(...c.axes[k], mode)
      w.setCarControls(id, c.throttle[k], 0, p, q, 0, false, false, false)
      w.step(1)
    }
    const s = m.HEAPF32.subarray(w.getTelemetryPtr() / 4, w.getTelemetryPtr() / 4 + 30)
    let tr = 0
    for (let i = 0; i < 9; i++) tr += s[i + 3] * c.target[i]
    return (Math.acos(clamp((tr - 1) / 2)) * 180) / Math.PI
  } finally {
    w.delete()
  }
}
for (const mode of modes) {
  const errors = cases.map((c) => run(c, mode)).sort((a, b) => a - b)
  console.log(
    mode,
    'median',
    errors[Math.floor(errors.length / 2)]?.toFixed(2),
    'mean',
    (errors.reduce((a, b) => a + b, 0) / errors.length).toFixed(2),
    'p90',
    errors[Math.floor(errors.length * 0.9)]?.toFixed(2),
  )
}
