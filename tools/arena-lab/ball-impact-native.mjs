import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import factory from '../../src/physics/wasm/rocketSim.mjs'
const m = await factory({
  wasmBinary: await readFile(new URL('../../src/physics/wasm/rocketSim.wasm', import.meta.url)),
})
const w = new m.PhysicsWorld(120, false, -4500, -6300, -500, 4500, 6300, 2500, true, 4096, 2048)
try {
  assert.equal(typeof w.setBallImpactCapture, 'function', 'Rebuild WASM before running this test')
  const stride = w.getBallImpactStride()
  assert.equal(stride, 11, 'Unexpected ball impact telemetry stride')
  w.setBallEnabled(true)
  w.setBallImpactCapture(true)
  const radius = w.getBallRadius()
  // Add a static backboard triangle mesh (in RocketSim UU), not a car or plane.
  const verts = [-3000, 5120, 0, 3000, 5120, 0, 3000, 5120, 2048, -3000, 5120, 2048]
  const indices = [0, 1, 2, 0, 2, 3]
  w.ensureScratchFloats(verts.length + indices.length)
  const scratch = new Float32Array(
    m.HEAPF32.buffer,
    w.getScratchPtr(),
    verts.length + indices.length,
  )
  scratch.set(verts)
  scratch.set(indices, verts.length)
  const shape = w.addShapeTriangleMesh(
    verts.length,
    indices.length,
    0,
    0,
    0,
    1,
    0,
    0,
    0,
    1,
    0,
    0,
    0,
    1,
  )
  assert.ok(w.addStaticBody(shape, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0.6, 0.3) >= 0)
  const set = (p, v) => w.setBallState(...p, 1, 0, 0, 0, 1, 0, 0, 0, 1, ...v, 0, 0, 0)
  const read = () => {
    const count = w.getBallImpactCount(),
      ptr = w.getBallImpactPtr() / 4
    assert.equal(w.getBallImpactDropped(), 0)
    return Array.from({ length: count }, (_, i) =>
      Array.from(m.HEAPF32.subarray(ptr + stride * i, ptr + stride * i + stride)),
    )
  }
  const step = (n = 1) => {
    w.step(n)
    return read()
  }
  const strong = (e) => !e[10] && e[7] >= 110 && e[8] >= 80
  const cases = [
    ['floor', [0, 0, 500], [0, 0, -1200], 2, 0, 1],
    ['side+', [3500, 0, 500], [1800, 0, 0], 0, 4096, -1],
    ['side-', [-3500, 0, 500], [-1800, 0, 0], 0, -4096, 1],
    ['ceiling', [0, 0, 1500], [0, 0, 1800], 2, 2048, -1],
    ['back', [2000, 4500, 500], [0, 1800, 0], 1, 5120, -1],
  ]
  for (const [name, p, v, axis, coord, sign] of cases) {
    set(p, v)
    assert.equal(w.getBallImpactCount(), 0)
    let events = []
    for (let i = 0; i < 100; i++) events.push(...step())
    const found = events.find(
      (e) => strong(e) && Math.abs(e[axis] - coord) < 30 && e[axis + 3] * sign > 0.9,
    )
    assert.ok(found, `${name}: missing native contact ${JSON.stringify(events)}`)
    assert.ok(found.every(Number.isFinite))
    console.log('PASS', name, found)
  }
  for (const v of [
    [0, 0, 0],
    [800, 0, 0],
  ]) {
    set([0, 0, radius + 1], v)
    let events = []
    for (let i = 0; i < 90; i++) events.push(...step())
    assert.equal(events.filter(strong).length, 0, 'rest/roll must not create visible impacts')
  }
  console.log('PASS rest / roll')
  set([0, 0, 500], [0, 0, -1200])
  const batch = step(60)
  assert.ok(
    batch.some((e) => strong(e) && e[9] > 0 && e[9] < 60),
    'batched steps must preserve earlier impacts',
  )
  w.resetBall()
  assert.equal(w.getBallImpactCount(), 0)
  w.setBallEnabled(false)
  assert.equal(step().length, 0)
  w.setBallEnabled(true)
  w.setBallImpactCapture(false)
  set([0, 0, 500], [0, 0, -1200])
  assert.equal(step(60).length, 0)
  console.log('PASS batch / reset / disable / capture off')
  w.setBallImpactCapture(true)
  const carA = w.spawnCarOctane(),
    carB = w.spawnCarOctane()
  const setCar = (id, p, v, sign = 1) => {
    w.setCarState(id, ...p, sign, 0, 0, 0, sign, 0, 0, 0, 1, ...v, 0, 0, 0, 100)
    w.setCarControls(id, 0, 0, 0, 0, 0, false, false, false)
  }
  const runHit = (active, parked, sign) => {
    setCar(parked, [0, -3000, 17], [0, 0, 0])
    setCar(active, [-550 * sign, 0, 17], [1600 * sign, 0, 0], sign)
    set([0, 0, radius + 1], [0, 0, 0])
    const events = []
    for (let i = 0; i < 80; i++) events.push(...step())
    const carEvents = events.filter((e) => e[10] > 0)
    const found = carEvents.find((e) => e[3] * sign > 0.3 && e[7] >= 25)
    assert.ok(found, `missing car impact: ${JSON.stringify(events)}`)
    assert.ok(found.every(Number.isFinite))
    assert.ok(Math.abs(Math.hypot(...found.slice(3, 6)) - 1) < 0.01)
    assert.ok(found[0] * sign < 0, 'contact must be on the approached side of the ball')
    assert.ok(found[2] > 0, 'car hit must not be reported as a floor point')
    console.log('PASS car contact', found)
    return found[10]
  }
  const idA = runHit(carA, carB, 1),
    idB = runHit(carB, carA, -1)
  assert.notEqual(idA, idB, 'distinct RocketSim IDs for two cars')
  setCar(carA, [0, -3000, 17], [0, 0, 0])
  setCar(carB, [0, 3000, 17], [0, 0, 0])
  set([0, 0, radius + 1], [0, 0, 0])
  for (let i = 0; i < 90; i++) assert.ok(step().every((e) => !e[10]))
  console.log('PASS no car events without contact')
  w.resetBall()
  assert.equal(w.getBallImpactCount(), 0)
  w.setBallImpactCapture(false)
  assert.equal(step(30).length, 0)
  console.log('PASS car capture lifecycle')
} finally {
  w.delete()
}
