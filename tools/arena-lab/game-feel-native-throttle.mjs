import create from '../../src/physics/wasm/rocketSim.mjs'
import assert from 'node:assert/strict'
const m = await create()
const results = []
for (const throttle of [0, 0.25, 0.5, 1, -0.5]) {
  const w = new m.PhysicsWorld(120)
  try {
    const id = w.spawnCarOctane()
    w.step(60)
    w.setCarControls(id, throttle, 0, 0, 0, 0, false, false, false)
    w.step(120)
    const d = m.HEAPF32.subarray(w.getTelemetryPtr() / 4, w.getTelemetryPtr() / 4 + 30)
    const signedUU = d[12] * d[3] + d[13] * d[4] + d[14] * d[5]
    results.push({ throttle, signedUU, kmh: signedUU * 0.036 })
  } finally {
    w.delete()
  }
}
console.table(results)
assert.ok(Math.abs(results[0].signedUU) < 1)
assert.ok(
  results[1].signedUU > 0 &&
    results[1].signedUU < results[2].signedUU &&
    results[2].signedUU < results[3].signedUU,
)
assert.ok(results[4].signedUU < 0)
console.log('PASS native analog throttle / reverse')
