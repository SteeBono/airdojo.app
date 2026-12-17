// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { createPhysicsWorld } from '../physics/rocketSimBridge'
import { FixedTimestep } from '../physics/fixedTimestep'
import { RenderFramePacer } from './renderFramePacer'
import { AdaptiveResolutionController } from './adaptiveResolutionController'

/** Real native bridge: apply identical controls at each tick, regardless of presentation. */
async function nativeTrace(limit: number, refresh = 240, seconds = 2, adapt = false) {
  const { module, world } = await createPhysicsWorld(120)
  const pacer = new RenderFramePacer()
  const timestep = new FixedTimestep()
  const trace: number[][] = []
  let tick = 0
  let draws = 0
  const adaptive = new AdaptiveResolutionController(1, 60)
  let previousPresentation = 0
  const dprChanges: number[] = []
  try {
    const car = world.spawnCarOctane()
    world.setCarState(car, 0, 0, 17, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 100)
    timestep.advance(0, true, () => {})
    pacer.shouldRender(0, limit)
    for (let frame = 1; frame <= refresh * seconds; frame++) {
      const render = pacer.shouldRender(1 / refresh, limit)
      timestep.advance((frame * 1000) / refresh, true, () => {
        tick++
        world.setCarControls(
          car,
          1,
          tick > 120 ? 0.3 : 0,
          0,
          0,
          0,
          tick >= 80 && tick < 96,
          tick < 140,
          false,
        )
        world.step(1)
        const offset = world.getTelemetryPtr() / 4 + car * world.getTelemetryFloatsPerCar()
        // Rigid-body state (position, basis, linear and angular velocity), ground flag and boost.
        trace.push(Array.from(module.HEAPF32.subarray(offset, offset + 20)))
      })
      if (render) {
        draws++
        if (adapt) {
          const time = frame / refresh
          const next = adaptive.sample(time - previousPresentation)
          if (next !== undefined) dprChanges.push(next)
          previousPresentation = time
        }
      }
    }
    return { trace, draws, dprChanges }
  } finally {
    world.delete()
  }
}

describe('render pacing with RocketSim WASM', () => {
  it('keeps every native tick identical at 30, 60, 120 and 240 FPS', async () => {
    const baseline = await nativeTrace(0)
    expect(baseline.trace).toHaveLength(240)
    for (const limit of [30, 60, 120, 240]) {
      const run = await nativeTrace(limit)
      expect(run.draws).toBe(limit * 2)
      expect(run.trace).toEqual(baseline.trace)
    }
  }, 20_000)
  it('keeps native ticks identical while adaptive DPR reduces under sustained slow rendering', async () => {
    const baseline = await nativeTrace(0, 240, 6)
    const reduced = await nativeTrace(0, 40, 6, true)
    expect(reduced.dprChanges).toEqual([0.875, 0.75, 0.625])
    expect(reduced.trace).toHaveLength(720)
    expect(reduced.trace).toEqual(baseline.trace)
  }, 20_000)
})
