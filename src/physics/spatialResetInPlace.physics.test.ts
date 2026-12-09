// @vitest-environment node
//
// Loads the real Emscripten/Embind WASM module — breaks under jsdom's fake origin, same root
// cause as src/physics/freeFall.goldenFixture.test.ts / coursePlatforms.physics.test.ts.
import { describe, expect, it } from 'vitest'
import { IDENTITY_ORIENTATION } from '@/engine/orientation'
import { createPhysicsEngine, ZERO_CAR_CONTROLS, type CarControlsInput } from './engine'

const DRIVE_FORWARD: CarControlsInput = {
  ...ZERO_CAR_CONTROLS,
  throttle: 1,
}

/** RocketSim's UU<->scene round-trip isn't bit-exact — compare component-wise with tolerance. */
function expectVectorCloseTo(actual: readonly number[], expected: readonly number[]): void {
  expect(actual.length).toBe(expected.length)
  actual.forEach((value, index) => {
    expect(value).toBeCloseTo(expected[index]!, 5)
  })
}

describe('Spatial Movement in-place reset (no arena recreation)', () => {
  it('setCarState resets position/velocity immediately, with zero stale carry-over, on the same engine instance', async () => {
    const engine = await createPhysicsEngine(120)
    try {
      const carId = engine.spawnCarOctane()
      engine.setCarControls(carId, DRIVE_FORWARD)

      // Drive the car away from spawn so there is real state to reset.
      engine.step(60)
      const movedTelemetry = engine.getCarTelemetry(carId)
      expect(movedTelemetry.position[0]).not.toBe(0)
      expect(Math.hypot(...movedTelemetry.linearVelocity)).toBeGreaterThan(0)

      // In-place reset — exactly what SpatialPhysicsDriver's
      // `resetRequestedRef` handling does: setCarState back to spawn
      // conditions, no dispose/recreate of the engine or arena.
      engine.setCarState(
        carId,
        {
          position: [0, 2, 0],
          orientation: IDENTITY_ORIENTATION,
          linearVelocity: [0, 0, 0],
          angularVelocity: [0, 0, 0],
        },
        100,
      )

      const resetTelemetry = engine.getCarTelemetry(carId)
      expectVectorCloseTo(resetTelemetry.position, [0, 2, 0])
      expectVectorCloseTo(resetTelemetry.linearVelocity, [0, 0, 0])
      expectVectorCloseTo(resetTelemetry.angularVelocity, [0, 0, 0])
      expect(resetTelemetry.boost).toBe(100)

      // The same engine/arena must still be fully usable afterward — proves
      // the reset didn't leave the arena in a corrupted or half-torn-down state.
      engine.setCarControls(carId, ZERO_CAR_CONTROLS)
      engine.step(1)
      const settledTelemetry = engine.getCarTelemetry(carId)
      expect(Number.isFinite(settledTelemetry.position[1])).toBe(true)
    } finally {
      engine.dispose()
    }
  }, 20_000)

  it('supports repeated in-place resets without accumulating stale velocity or needing a new engine', async () => {
    const engine = await createPhysicsEngine(120)
    try {
      const carId = engine.spawnCarOctane()
      engine.setCarControls(carId, DRIVE_FORWARD)

      for (let cycle = 0; cycle < 5; cycle++) {
        engine.step(30)

        engine.setCarState(
          carId,
          {
            position: [0, 2, 0],
            orientation: IDENTITY_ORIENTATION,
            linearVelocity: [0, 0, 0],
            angularVelocity: [0, 0, 0],
          },
          100,
        )

        const telemetry = engine.getCarTelemetry(carId)
        expectVectorCloseTo(telemetry.position, [0, 2, 0])
        expectVectorCloseTo(telemetry.linearVelocity, [0, 0, 0])
      }
    } finally {
      engine.dispose()
    }
  }, 20_000)
})
