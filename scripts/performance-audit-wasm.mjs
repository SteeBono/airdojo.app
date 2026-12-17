import assert from 'node:assert/strict'
import createRocketSim from '../src/physics/wasm/rocketSim.mjs'

// Standalone native smoke/stress test: no browser or npm dependencies required.
// This measures linear-memory capacity, not the allocator's live bytes or GPU memory.
const module = await createRocketSim()
const cycles = 40
const ticksPerCycle = 120
const heapSizes = []
let reference

for (let cycle = 0; cycle < cycles; cycle++) {
  const world = new module.PhysicsWorld(120)
  const trace = []
  try {
    const car = world.spawnCarOctane()
    world.setCarState(car, 0, 0, 100, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 100)
    for (let tick = 0; tick < ticksPerCycle; tick++) {
      world.setCarControls(car, 1, tick > 60 ? 0.3 : 0, 0, 0, 0, tick === 30, tick > 60, false)
      world.step(1)
      const stride = world.getTelemetryFloatsPerCar()
      const offset = world.getTelemetryPtr() / 4 + car * stride
      trace.push(...module.HEAPF32.slice(offset, offset + stride))
    }
    assert(trace.every(Number.isFinite), `Non-finite telemetry in cycle ${cycle + 1}`)
    if (reference) assert.deepEqual(trace, reference, `Divergent telemetry in cycle ${cycle + 1}`)
    else reference = trace
  } finally {
    world.delete()
  }
  heapSizes.push(module.HEAPF32.buffer.byteLength)
}

console.log(
  JSON.stringify(
    {
      cycles,
      ticksPerCycle,
      totalTicks: cycles * ticksPerCycle,
      telemetry: 'identical',
      firstHeapBytes: heapSizes[0],
      lastHeapBytes: heapSizes.at(-1),
      minHeapBytes: Math.min(...heapSizes),
      maxHeapBytes: Math.max(...heapSizes),
      distinctHeapSizes: [...new Set(heapSizes)],
    },
    null,
    2,
  ),
)
