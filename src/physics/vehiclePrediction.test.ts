// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { ARENA_WORLD_BOUNDS, registerArenaCollision } from './arenaCollision'
import { ZERO_CAR_CONTROLS, type CarControlsInput } from './engine'
import { createPhysicsWorld, type RocketSimWorldHandle } from './rocketSimBridge'
import { TELEMETRY_FLOATS_PER_CAR, copyCarSnapshot } from './telemetry'
import {
  VehiclePrediction,
  VEHICLE_PREDICTION_MAX_SLOTS,
  VEHICLE_PREDICTION_POINTS,
  VEHICLE_PREDICTION_STRIDE,
  forecastControls,
} from './vehiclePrediction'

const identity = [1, 0, 0, 0, 1, 0, 0, 0, 1] as const
const snapshot = () => new Float32Array(TELEMETRY_FLOATS_PER_CAR)
const positions = () => new Float32Array(VEHICLE_PREDICTION_POINTS * 3)
const options = { infiniteBoost: false, dodgeDeadzone: 0.5 }
const throttle: CarControlsInput = { ...ZERO_CAR_CONTROLS, throttle: 1 }
const boost: CarControlsInput = { ...throttle, boost: true }
const requireNative =
  (
    globalThis as {
      process?: { env?: Record<string, string | undefined> }
    }
  ).process?.env?.AIRDOJO_REQUIRE_NATIVE_VEHICLE_PREDICTION === '1'

function apply(handle: RocketSimWorldHandle, car: number, input: CarControlsInput) {
  handle.world.setCarControls(
    car,
    input.throttle,
    input.steer,
    input.pitch,
    input.yaw,
    input.roll,
    input.jump,
    input.boost,
    input.handbrake,
  )
}

async function makeArena() {
  const handle = await createPhysicsWorld(120, ARENA_WORLD_BOUNDS)
  try {
    handle.world.setBallEnabled!(false)
    registerArenaCollision(handle.module, handle.world)
    return handle
  } catch (error) {
    handle.world.delete()
    throw error
  }
}

function seed(
  handle: RocketSimWorldHandle,
  car: number,
  pos: [number, number, number],
  vel: [number, number, number],
  boostAmount = 100,
) {
  handle.world.setCarState(car, ...pos, ...identity, ...vel, 0, 0, 0, boostAmount)
  const result = snapshot()
  expect(copyCarSnapshot(handle, car, result)).toBe(true)
  return result
}

function read(handle: RocketSimWorldHandle, car: number) {
  const result = snapshot()
  expect(copyCarSnapshot(handle, car, result)).toBe(true)
  return result
}

function copyFullState(source: RocketSimWorldHandle, sourceCar: number) {
  return (destination: RocketSimWorldHandle, destCar: number) =>
    destination.world.copyCarStateFrom!(source.world, sourceCar, destCar)
}

function compareReference(
  live: RocketSimWorldHandle,
  car: number,
  path: Float32Array,
  input: CarControlsInput,
  sampleCount = VEHICLE_PREDICTION_POINTS,
  tolerance = 10,
) {
  apply(live, car, input)
  const data = snapshot()
  for (let i = 0; i < sampleCount; i++) {
    if (i > 0) live.world.step(VEHICLE_PREDICTION_STRIDE)
    expect(copyCarSnapshot(live, car, data)).toBe(true)
    for (let axis = 0; axis < 3; axis++)
      expect(Math.abs(path[i * 3 + axis]! - data[axis]!)).toBeLessThan(tolerance)
  }
}

describe('vehicle trajectory prediction', () => {
  it('predicts a settled ground car under throttle and boost, without touching live state', async () => {
    const live = await makeArena()
    let prediction: VehiclePrediction | undefined
    try {
      const car = live.world.spawnCarOctane()
      seed(live, car, [0, 0, 17], [0, 0, 0])
      live.world.step(60)
      const initial = read(live, car)
      prediction = await VehiclePrediction.create()
      const path = positions()
      prediction.predict('current', initial, boost, options, path)
      expect(read(live, car)).toEqual(initial)
      compareReference(live, car, path, boost)
    } finally {
      prediction?.dispose()
      live.world.delete()
    }
  })

  it('forecasts neutral controls and current steering differently from the same seed', async () => {
    const live = await makeArena()
    let prediction: VehiclePrediction | undefined
    try {
      const car = live.world.spawnCarOctane()
      seed(live, car, [0, 0, 17], [0, 0, 0])
      live.world.step(60)
      apply(live, car, throttle)
      live.world.step(90)
      const initial = read(live, car)
      prediction = await VehiclePrediction.create()
      const neutral = positions(),
        current = positions(),
        repeat = positions()
      const steering = { ...throttle, steer: 0.7 }
      prediction.predict('passive', initial, steering, options, neutral)
      prediction.predict('current', initial, steering, options, current)
      prediction.predict('passive', initial, steering, options, repeat)
      expect(neutral).toEqual(repeat)
      expect(neutral.slice(0, 3)).toEqual(current.slice(0, 3))
      expect(
        Math.hypot(current.at(-3)! - neutral.at(-3)!, current.at(-2)! - neutral.at(-2)!),
      ).toBeGreaterThan(100)
      expect(read(live, car)).toEqual(initial)
    } finally {
      prediction?.dispose()
      live.world.delete()
    }
  })

  it('predicts airborne passive motion and preserves scene-independent native units', async () => {
    const live = await makeArena()
    let prediction: VehiclePrediction | undefined
    try {
      const car = live.world.spawnCarOctane()
      seed(live, car, [0, 0, 1500], [350, 50, 0])
      live.world.step(1)
      const initial = read(live, car)
      prediction = await VehiclePrediction.create()
      const path = positions()
      prediction.predict('passive', initial, boost, options, path)
      compareReference(live, car, path, ZERO_CAR_CONTROLS, 25, 2)
      expect(path[3]).toBeGreaterThan(path[0]!)
      expect(path[2]).toBeGreaterThan(1000)
    } finally {
      prediction?.dispose()
      live.world.delete()
    }
  })

  it('uses the boost amount and the infinite boost setting', async () => {
    const live = await makeArena()
    let prediction: VehiclePrediction | undefined
    try {
      const car = live.world.spawnCarOctane()
      const initial = seed(live, car, [0, 0, 1000], [100, 0, 0], 0)
      prediction = await VehiclePrediction.create()
      const finite = positions(),
        infinite = positions()
      prediction.predict('current', initial, boost, options, finite)
      prediction.predict('current', initial, boost, { ...options, infiniteBoost: true }, infinite)
      // RocketSim's unlimited boost disables consumption but may require a nonempty
      // boost tank to start boosting, as live setup does. Repeat from a partial tank.
      const partial = seed(live, car, [0, 0, 1000], [100, 0, 0], 10)
      prediction.predict('current', partial, boost, options, finite)
      prediction.predict('current', partial, boost, { ...options, infiniteBoost: true }, infinite)
      expect(infinite.at(-3)! - finite.at(-3)!).toBeGreaterThan(100)
    } finally {
      prediction?.dispose()
      live.world.delete()
    }
  })

  it('does not inject a new jump from an airborne or already-jumping legacy snapshot', () => {
    const initial = snapshot()
    const jumping = { ...throttle, jump: true }
    expect(forecastControls('current', jumping, initial, false).jump).toBe(false)
    expect(forecastControls('current', jumping, initial, true).jump).toBe(true)
    initial[18] = 1
    expect(forecastControls('current', jumping, initial, false).jump).toBe(true)
    initial[25] = 1
    expect(forecastControls('current', jumping, initial, false).jump).toBe(false)
    expect(forecastControls('passive', jumping, initial, true)).toEqual(ZERO_CAR_CONTROLS)
  })

  it('keeps bounded native slots, discards jump history and supports idempotent disposal', async () => {
    const live = await makeArena()
    let prediction: VehiclePrediction | undefined
    try {
      const car = live.world.spawnCarOctane()
      const initial = seed(live, car, [0, 0, 17], [0, 0, 0])
      prediction = await VehiclePrediction.create()
      const expected = positions(),
        actual = positions()
      prediction.predict('passive', initial, throttle, options, expected)
      for (let i = 0; i < 10; i++) {
        prediction.predict('current', initial, { ...boost, jump: true }, options, actual)
        prediction.predict('passive', initial, ZERO_CAR_CONTROLS, options, actual)
        expect(actual).toEqual(expected)
      }
      expect(prediction.slotCount).toBeLessThanOrEqual(VEHICLE_PREDICTION_MAX_SLOTS)
      prediction.dispose()
      prediction.dispose()
      expect(() => prediction!.predict('passive', initial, throttle, options, actual)).toThrow(
        /disposed/,
      )
      expect(read(live, car)).toEqual(initial)
    } finally {
      prediction?.dispose()
      live.world.delete()
    }
  })

  it('rejects invalid snapshots and incompatible output sizes', async () => {
    const prediction = await VehiclePrediction.create()
    try {
      const data = snapshot()
      data[0] = NaN
      expect(() => prediction.predict('passive', data, throttle, options, positions())).toThrow(
        /Invalid/,
      )
      expect(() =>
        prediction.predict('passive', snapshot(), throttle, options, new Float32Array(1)),
      ).toThrow(/Invalid/)
    } finally {
      prediction.dispose()
    }
  })

  for (const phase of ['jump', 'dodge'] as const) {
    it(`copies full native state during an active ${phase} when rebuilt`, async (context) => {
      const live = await makeArena()
      let prediction: VehiclePrediction | undefined
      try {
        if (!live.world.copyCarStateFrom || !live.world.spawnPredictionCar) {
          if (requireNative)
            throw new Error('Rebuild RocketSim: native prediction bindings missing')
          context.skip('Current WASM predates full-state vehicle prediction')
          return
        }
        const car = live.world.spawnCarOctane()
        seed(live, car, [0, 0, 17], [0, 0, 0])
        live.world.step(60)
        let input: CarControlsInput = { ...ZERO_CAR_CONTROLS, jump: true }
        apply(live, car, input)
        live.world.step(12)
        if (phase === 'dodge') {
          apply(live, car, ZERO_CAR_CONTROLS)
          live.world.step(2)
          input = { ...ZERO_CAR_CONTROLS, jump: true, pitch: -1 }
          apply(live, car, input)
          live.world.step(3)
        }
        const initial = read(live, car)
        expect(initial[phase === 'jump' ? 25 : 27]).toBe(1)
        const dest = await makeArena()
        try {
          const destCar = dest.world.spawnPredictionCar!()
          expect(dest.world.copyCarStateFrom!(live.world, car, destCar)).toBe(true)
          const cloned = read(dest, destCar)
          expect(cloned.slice(25, 30)).toEqual(initial.slice(25, 30))
          expect(cloned[19]).toBeCloseTo(initial[19]!, 4)
          expect(dest.world.removeCar!(destCar)).toBe(true)
          expect(dest.world.spawnPredictionCar!()).toBe(destCar)
          expect(dest.world.getCarSlotCount!()).toBe(1)
        } finally {
          dest.world.delete()
        }
        prediction = await VehiclePrediction.create()
        expect(prediction.supportsFullState).toBe(true)
        const path = positions()
        const nativeOptions = { ...options, copyFullState: copyFullState(live, car) }
        prediction.predict('current', initial, input, nativeOptions, path)
        expect(read(live, car)).toEqual(initial)
        // The airborne segment does not depend on newly constructed ground manifolds.
        compareReference(live, car, path, input, 12, 8)
        prediction.predict('passive', read(live, car), input, nativeOptions, path)
        expect(prediction.slotCount).toBe(1)
      } finally {
        prediction?.dispose()
        live.world.delete()
      }
    })
  }
})
