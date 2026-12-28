// @vitest-environment node
// Exercise the real WASM bridge, including the procedural collision mesh.
import { describe, expect, it } from 'vitest'
import { ARENA_WORLD_BOUNDS, registerArenaCollision } from './arenaCollision'
import { BallPrediction, BALL_PREDICTION_POINTS, BALL_PREDICTION_STRIDE } from './ballPrediction'
import { BALL_TELEMETRY_FLOATS, copyBallSnapshot } from './ballTelemetry'
import { createPhysicsWorld, type RocketSimWorldHandle } from './rocketSimBridge'

const identity = [1, 0, 0, 0, 1, 0, 0, 0, 1] as const
const snapshot = () => new Float32Array(BALL_TELEMETRY_FLOATS)
const positions = () => new Float32Array(BALL_PREDICTION_POINTS * 3)

function seed(
  handle: RocketSimWorldHandle,
  pos: readonly [number, number, number],
  vel: readonly [number, number, number],
) {
  handle.world.setBallEnabled!(false)
  handle.world.setBallEnabled!(true)
  handle.world.setBallState!(...pos, ...identity, ...vel, 0, 2, 1)
  const result = snapshot()
  expect(copyBallSnapshot(handle, result)).toBe(true)
  return result
}

async function makeArena() {
  const handle = await createPhysicsWorld(120, ARENA_WORLD_BOUNDS)
  try {
    handle.world.setBallEnabled!(true)
    registerArenaCollision(handle.module, handle.world)
    return handle
  } catch (error) {
    handle.world.delete()
    throw error
  }
}

const cases = [
  { name: 'airborne and floor bounce', pos: [0, 0, 700], vel: [500, 300, -450] },
  { name: 'side wall rebound', pos: [3000, 0, 600], vel: [1500, 100, 300] },
  { name: 'ceiling rebound', pos: [0, 0, 1400], vel: [200, 300, 1800] },
  { name: 'curved corner rebound', pos: [2600, 3600, 400], vel: [1400, 1400, 0] },
  { name: 'goal geometry', pos: [0, 4400, 180], vel: [120, 1200, 0] },
  { name: 'ground rolling', pos: [200, 0, 93.15], vel: [1200, 0, 0] },
] as const

describe('isolated ball prediction', () => {
  for (const scenario of cases) {
    it(`matches independent native simulation: ${scenario.name}`, async () => {
      const live = await makeArena()
      let prediction: BallPrediction | undefined
      try {
        prediction = await BallPrediction.create()
        const initial = seed(live, scenario.pos, scenario.vel)
        const result = positions()
        prediction.predict(initial, result)
        const unchanged = snapshot()
        expect(copyBallSnapshot(live, unchanged)).toBe(true)
        expect(unchanged, 'the source arena must not advance or mutate').toEqual(initial)
        expect(result.slice(0, 3)).toEqual(initial.slice(0, 3))
        const sample = snapshot()
        for (let i = 0; i < BALL_PREDICTION_POINTS; i++) {
          if (i) live.world.step(BALL_PREDICTION_STRIDE)
          expect(copyBallSnapshot(live, sample)).toBe(true)
          for (let axis = 0; axis < 3; axis++) {
            // Compare in native uu; allow a small floating-point tolerance.
            expect(Math.abs(result[i * 3 + axis]! - sample[axis]!)).toBeLessThan(0.1)
          }
        }
      } finally {
        prediction?.dispose()
        live.world.delete()
      }
    })
  }

  it('predicts from an already running ball in continuous floor contact', async () => {
    const live = await makeArena()
    let prediction: BallPrediction | undefined
    try {
      seed(live, [200, 0, 93.15], [1200, 0, 0])
      live.world.step(120)
      const current = snapshot()
      expect(copyBallSnapshot(live, current)).toBe(true)
      prediction = await BallPrediction.create()
      const result = positions()
      prediction.predict(current, result)
      const reference = snapshot()
      for (let i = 0; i < BALL_PREDICTION_POINTS; i++) {
        if (i) live.world.step(BALL_PREDICTION_STRIDE)
        expect(copyBallSnapshot(live, reference)).toBe(true)
        for (let axis = 0; axis < 3; axis++)
          expect(Math.abs(result[i * 3 + axis]! - reference[axis]!)).toBeLessThan(0.1)
      }
    } finally {
      prediction?.dispose()
      live.world.delete()
    }
  })

  it('reuses one world without carrying contact state across snapshots', async () => {
    const live = await makeArena()
    let prediction: BallPrediction | undefined
    try {
      prediction = await BallPrediction.create()
      const a = seed(live, [3000, 0, 600], [1500, 100, 300])
      const b = seed(live, [0, 0, 93.15], [0, 0, 0])
      const expected = positions()
      const reused = positions()
      prediction.predict(a, expected)
      for (let i = 0; i < 10; i++) {
        prediction.predict(b, reused)
        prediction.predict(a, reused)
        expect(reused).toEqual(expected)
      }
    } finally {
      prediction?.dispose()
      live.world.delete()
    }
  })

  it('does not alter the live ball or the live car', async () => {
    const live = await makeArena()
    let prediction: BallPrediction | undefined
    try {
      const car = live.world.spawnCarOctane()
      const initial = seed(live, [0, 0, 500], [500, 0, 0])
      const readCar = () => {
        const offset =
          live.world.getTelemetryPtr() / 4 + car * live.world.getTelemetryFloatsPerCar()
        return live.module.HEAPF32.slice(offset, offset + live.world.getTelemetryFloatsPerCar())
      }
      const before = readCar()
      prediction = await BallPrediction.create()
      prediction.predict(initial, positions())
      expect(readCar()).toEqual(before)
      const after = snapshot()
      expect(copyBallSnapshot(live, after)).toBe(true)
      expect(after).toEqual(initial)
      expect(live.world.getActiveCarCount!()).toBe(1)
    } finally {
      prediction?.dispose()
      live.world.delete()
    }
  })

  it('rejects invalid snapshots and supports idempotent disposal', async () => {
    const prediction = await BallPrediction.create()
    try {
      const invalid = snapshot()
      invalid[0] = NaN
      expect(() => prediction.predict(invalid, positions())).toThrow(/Invalid/)
      expect(() => prediction.predict(snapshot(), new Float32Array(2))).toThrow(/Invalid/)
    } finally {
      prediction.dispose()
      prediction.dispose()
    }
    expect(() => prediction.predict(snapshot(), positions())).toThrow(/disposed/)
  })

  it('does not expose a disabled ball snapshot', async () => {
    const live = await makeArena()
    try {
      live.world.setBallEnabled!(false)
      expect(copyBallSnapshot(live, snapshot())).toBe(false)
    } finally {
      live.world.delete()
    }
  })

  it(
    'can repeatedly create and dispose an arena without invalidating the live world',
    { timeout: 20_000 },
    async () => {
      const live = await makeArena()
      try {
        const initial = seed(live, [0, 0, 700], [100, 200, 500])
        for (let i = 0; i < 12; i++) {
          const prediction = await BallPrediction.create()
          try {
            prediction.predict(initial, positions())
          } finally {
            prediction.dispose()
          }
        }
        const after = snapshot()
        expect(copyBallSnapshot(live, after)).toBe(true)
        expect(after).toEqual(initial)
        live.world.step(1)
        expect(copyBallSnapshot(live, after)).toBe(true)
        expect(after).not.toEqual(initial)
      } finally {
        live.world.delete()
      }
    },
  )
})
