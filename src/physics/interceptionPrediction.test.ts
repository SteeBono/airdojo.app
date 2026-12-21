// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { ARENA_WORLD_BOUNDS, registerArenaCollision } from './arenaCollision'
import { BALL_TELEMETRY_FLOATS, copyBallSnapshot } from './ballTelemetry'
import { ZERO_CAR_CONTROLS } from './engine'
import {
  ballChassisGapUU,
  InterceptionPrediction,
  INTERCEPTION_POINTS,
} from './interceptionPrediction'
import { createPhysicsWorld } from './rocketSimBridge'
import { copyCarSnapshot, TELEMETRY_FLOATS_PER_CAR } from './telemetry'
import { BallPrediction, BALL_PREDICTION_POINTS } from './ballPrediction'

const identity = [1, 0, 0, 0, 1, 0, 0, 0, 1] as const
const options = { infiniteBoost: false, dodgeDeadzone: 0.5 }
const throttle = { ...ZERO_CAR_CONTROLS, throttle: 1 }
const path = () => new Float32Array(INTERCEPTION_POINTS * 3)
async function setup() {
  const handle = await createPhysicsWorld(120, ARENA_WORLD_BOUNDS)
  const { world } = handle
  try {
    world.setBallEnabled!(true)
    registerArenaCollision(handle.module, world)
    const car = world.spawnCarOctane()
    world.setCarState(car, -650, 0, 17, ...identity, 1000, 0, 0, 0, 0, 0, 100)
    world.setBallState!(0, 0, world.getBallRadius!(), ...identity, 0, 0, 0, 0, 0, 0)
    const readCar = () => {
      const data = new Float32Array(TELEMETRY_FLOATS_PER_CAR)
      expect(copyCarSnapshot(handle, car, data)).toBe(true)
      return data
    }
    const readBall = () => {
      const data = new Float32Array(BALL_TELEMETRY_FLOATS)
      expect(copyBallSnapshot(handle, data)).toBe(true)
      return data
    }
    return { handle, world, car, readCar, readBall }
  } catch (error) {
    world.delete()
    throw error
  }
}

describe('car-ball interception prediction', () => {
  it('uses the oriented and offset chassis instead of center distance', () => {
    const data = new Float32Array(30)
    data.set([0, 0, 0, ...identity])
    data.set([13.8757 + 120.507 / 2 + 100, 0, 20.755], 18)
    expect(ballChassisGapUU(data, 0, 18, 90)).toBeCloseTo(10, 4)
    data.set([0, 1, 0, -1, 0, 0, 0, 0, 1], 3)
    data.set([0, 13.8757 + 120.507 / 2 + 100, 20.755], 18)
    expect(ballChassisGapUU(data, 0, 18, 90)).toBeCloseTo(10, 4)
  })

  it('reports the actual car impact and matches the coupled native ball path', async () => {
    const live = await setup()
    const predictor = await InterceptionPrediction.create()
    const ballOnly = await BallPrediction.create()
    try {
      const car = live.readCar(),
        ball = live.readBall(),
        positions = path()
      const result = predictor.predict(car, ball, throttle, options, positions)
      expect(result.contact?.nativeCarId).toBeGreaterThan(0)
      expect(result.contact?.approachSpeedUU).toBeGreaterThan(25)
      expect(result.contactSeconds).toBeGreaterThan(0)
      expect(result.contactSeconds).toBeLessThan(1)
      expect(result.closestGapUU).toBe(0)
      expect(result.firstPostContactSample).toBe(Math.ceil(result.contactSeconds! * 30))
      expect(live.readCar()).toEqual(car)
      expect(live.readBall()).toEqual(ball)
      const uncoupled = new Float32Array(BALL_PREDICTION_POINTS * 3)
      ballOnly.predict(ball, uncoupled)
      expect(positions.at(-3)! - uncoupled[(INTERCEPTION_POINTS - 1) * 3]!).toBeGreaterThan(500)
      live.world.setCarControls(live.car, 1, 0, 0, 0, 0, false, false, false)
      live.world.setBallImpactCapture!(true)
      for (let i = 0; i < INTERCEPTION_POINTS; i++) {
        if (i) live.world.step(4)
        const reference = live.readBall()
        for (let axis = 0; axis < 3; axis++)
          expect(Math.abs(positions[i * 3 + axis]! - reference[axis]!)).toBeLessThan(1)
      }
    } finally {
      ballOnly.dispose()
      predictor.dispose()
      live.world.delete()
    }
  })

  it('ignores wall and floor bounces and clears previous contacts between forecasts', async () => {
    const live = await setup()
    const predictor = await InterceptionPrediction.create()
    try {
      const car = live.readCar(),
        hitBall = live.readBall(),
        expected = path(),
        reused = path()
      const hit = predictor.predict(car, hitBall, throttle, options, expected)
      expect(hit.contact).not.toBeNull()
      live.world.setBallState!(3200, 1000, 600, ...identity, 1600, 0, -200, 0, 0, 0)
      const missBall = live.readBall()
      for (let i = 0; i < 5; i++) {
        const miss = predictor.predict(car, missBall, throttle, options, reused)
        expect(miss.contact).toBeNull()
        expect(miss.contactSeconds).toBeNull()
        expect(miss.firstPostContactSample).toBe(INTERCEPTION_POINTS)
        expect(miss.closestGapUU).toBeGreaterThan(100)
        const repeat = predictor.predict(car, hitBall, throttle, options, reused)
        expect(repeat.contactSeconds).toBe(hit.contactSeconds)
        expect(reused).toEqual(expected)
      }
      expect(predictor.slotCount).toBeLessThanOrEqual(11)
      if (live.world.spawnPredictionCar) expect(predictor.slotCount).toBe(1)
      predictor.dispose()
      predictor.dispose()
      expect(() => predictor.predict(car, hitBall, throttle, options, reused)).toThrow(/disposed/)
    } finally {
      predictor.dispose()
      live.world.delete()
    }
  })

  it('captures gentle chassis contacts after rebuilding the native bridge', async (context) => {
    const live = await setup()
    const predictor = await InterceptionPrediction.create()
    try {
      if (!predictor.gentleContacts || !predictor.fullState) {
        if (
          (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env
            ?.AIRDOJO_REQUIRE_NATIVE_INTERCEPTION === '1'
        )
          throw new Error('Rebuild RocketSim: interception bindings missing')
        context.skip('Current WASM predates gentle contact capture')
        return
      }
      // A ball resting directly on the roof, with no fast impact to trigger audio.
      live.world.setCarState(live.car, 0, 0, 17, ...identity, 0, 0, 0, 0, 0, 0, 100)
      live.world.setBallState!(
        13.8757,
        0,
        17 + 20.755 + 38.6591 / 2 + live.world.getBallRadius!() - 0.5,
        ...identity,
        0,
        0,
        0,
        0,
        0,
        0,
      )
      const result = predictor.predict(
        live.readCar(),
        live.readBall(),
        ZERO_CAR_CONTROLS,
        {
          ...options,
          copyFullState: (dest, id) => dest.world.copyCarStateFrom!(live.world, live.car, id),
        },
        path(),
      )
      expect(result.contact).not.toBeNull()
      expect(result.contactSeconds).toBeLessThan(0.1)
    } finally {
      predictor.dispose()
      live.world.delete()
    }
  })
})
