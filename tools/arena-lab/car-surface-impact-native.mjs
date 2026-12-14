import assert from 'node:assert/strict'
import create from '../../src/physics/wasm/rocketSim.mjs'
const m = await create(),
  w = new m.PhysicsWorld(120)
try {
  assert.equal(
    typeof w.setCarSurfaceImpactCapture,
    'function',
    'Rebuild WASM with the car surface patch first',
  )
  assert.equal(w.getCarSurfaceImpactStride(), 11)
  const car = w.spawnCarOctane()
  w.setCarSurfaceImpactCapture(true)
  const read = () => {
    const p = w.getCarSurfaceImpactPtr() / 4,
      n = w.getCarSurfaceImpactCount()
    return Array.from({ length: n }, (_, i) =>
      Array.from(m.HEAPF32.subarray(p + i * 11, p + (i + 1) * 11)),
    )
  }
  function shoot(pos, vel, up = 1) {
    w.setCarState(car, ...pos, 1, 0, 0, 0, up, 0, 0, 0, up, ...vel, 0, 0, 0, 100)
    w.setCarControls(car, 0, 0, 0, 0, 0, false, false, false)
    assert.equal(w.getCarSurfaceImpactCount(), 0)
    const hits = []
    for (let i = 0; i < 100; i++) {
      w.step(1)
      hits.push(...read())
    }
    return hits
  }
  const cases = [
    ['side+', [3700, 0, 500], [2000, 0, 0], 0, 4096, 3, -1],
    ['side-', [-3700, 0, 500], [-2000, 0, 0], 0, -4096, 3, 1],
    ['ceiling', [0, 0, 1600], [0, 0, 1800], 2, 2048, 5, -1],
  ]
  for (const [name, pos, vel, pointIndex, point, normalIndex, normal] of cases) {
    const hits = shoot(pos, vel),
      hit = hits.find((e) => Math.abs(e[pointIndex] - point) < 5 && e[normalIndex] * normal > 0.85)
    assert.ok(hit, `${name}: no matching chassis contact`)
    assert.ok(hit[10] > 0)
    console.log('PASS', name, hit)
  }
  const floor = shoot([0, 0, 500], [0, 0, -1800], -1)
  assert.equal(floor.length, 0)
  console.log('PASS floor excluded')
  w.setCarSurfaceImpactCapture(false)
  assert.equal(shoot([3700, 0, 500], [2000, 0, 0]).length, 0)
  console.log('PASS capture disabled and teleport clearing')
} finally {
  w.delete()
}
