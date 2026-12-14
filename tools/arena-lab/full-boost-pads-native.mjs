import assert from 'node:assert/strict'
import create from '../../src/physics/wasm/rocketSim.mjs'
const m = await create(),
  w = new m.PhysicsWorld(120)
try {
  const ids = [w.addBoostPad(0, 0, 70, false), w.addBoostPad(1000, 0, 73, true)],
    car = w.spawnCarOctane()
  const boost = () => m.HEAPF32[w.getTelemetryPtr() / 4 + car * w.getTelemetryFloatsPerCar() + 19]
  const teleport = (x, b) =>
    w.setCarState(car, x, 0, 17, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, b)
  for (const [i, id] of ids.entries()) {
    w.resetBoostPads()
    teleport(i * 1000, 100)
    w.step(1)
    assert.equal(w.isBoostPadActive(id), true, `pad ${id} consumed at full boost`)
    assert.equal(w.getBoostPadCooldown(id), 0)
    assert.equal(boost(), 100)
    teleport(i * 1000, 95)
    w.step(1)
    assert.equal(w.isBoostPadActive(id), false)
    assert.equal(boost(), 100)
    console.log(
      `PASS ${i ? 'large' : 'small'} pad: full boost preserves pickup; 95 consumes and clamps`,
    )
  }
} finally {
  w.delete()
}
