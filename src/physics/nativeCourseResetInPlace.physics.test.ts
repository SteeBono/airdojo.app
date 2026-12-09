// @vitest-environment node
//
// Loads the real Emscripten/Embind WASM module — breaks under jsdom's fake origin, same root
// cause as src/physics/freeFall.goldenFixture.test.ts / coursePlatforms.physics.test.ts.
import { describe, expect, it } from 'vitest'
import { CURATED_COURSES } from '@/maps/courses/registry'
import { createNativeMapRuntime } from './nativeMapRuntime'
import { createPhysicsEngine, ZERO_CAR_CONTROLS } from './engine'

const COURSE = CURATED_COURSES[0]!.map

function expectFiniteTelemetry(telemetry: { position: readonly number[] }): void {
  for (const value of telemetry.position) expect(Number.isFinite(value)).toBe(true)
}

describe('Native Course in-place reset (no arena recreation on restart/retry)', () => {
  it('restart() + setCarState teleports back to spawn on the same engine, repeatedly', async () => {
    const engine = await createPhysicsEngine(120, COURSE.settings.worldBounds)
    try {
      const carId = engine.spawnCarOctane()
      engine.loadNativeMapGeometry(COURSE)
      const runtime = createNativeMapRuntime(COURSE)

      const initialSpawn = runtime.restart()
      engine.setCarState(
        carId,
        {
          position: initialSpawn.position,
          orientation: initialSpawn.orientation,
          linearVelocity: [0, 0, 0],
          angularVelocity: [0, 0, 0],
        },
        100,
      )
      engine.setCarControls(carId, ZERO_CAR_CONTROLS)
      engine.step(60)

      for (let i = 0; i < 3; i++) {
        // Drive the car away from spawn so a restart is actually observable.
        engine.setCarState(
          carId,
          {
            position: [500 + i * 10, 300, 200],
            orientation: initialSpawn.orientation,
            linearVelocity: [100, 0, 0],
            angularVelocity: [0, 0, 0],
          },
          80,
        )
        engine.step(10)
        expect(
          engine
            .getCarTelemetry(carId)
            .position.some((v, idx) => Math.abs(v - initialSpawn.position[idx]!) > 1),
        ).toBe(true)

        // Exactly what "Restart Course" does: `runtime.restart()` (pure state
        // reset) + an in-place `setCarState` back to the spawn transform — no
        // `engine.dispose()`/`createPhysicsEngine()` anywhere in this path.
        const spawn = runtime.restart()
        engine.setCarState(
          carId,
          {
            position: spawn.position,
            orientation: spawn.orientation,
            linearVelocity: [0, 0, 0],
            angularVelocity: [0, 0, 0],
          },
          100,
        )
        engine.setCarControls(carId, ZERO_CAR_CONTROLS)

        const resetTelemetry = engine.getCarTelemetry(carId)
        expectFiniteTelemetry(resetTelemetry)
        expect(resetTelemetry.position[0]).toBeCloseTo(spawn.position[0], 5)
        expect(resetTelemetry.boost).toBe(100)
        expect(runtime.getStatus().checkpointsPassed).toBe(0)

        // The same arena must remain fully steppable afterward.
        engine.step(30)
        expectFiniteTelemetry(engine.getCarTelemetry(carId))
      }
    } finally {
      engine.dispose()
    }
  }, 20_000)

  it('requestRespawn() (retry-from-checkpoint / continue-after-fall) resets without disposing the arena', async () => {
    const engine = await createPhysicsEngine(120, COURSE.settings.worldBounds)
    try {
      const carId = engine.spawnCarOctane()
      engine.loadNativeMapGeometry(COURSE)
      const runtime = createNativeMapRuntime(COURSE)
      const spawn = runtime.restart()

      engine.setCarState(
        carId,
        {
          position: spawn.position,
          orientation: spawn.orientation,
          linearVelocity: [0, 0, 0],
          angularVelocity: [0, 0, 0],
        },
        100,
      )
      engine.setCarControls(carId, ZERO_CAR_CONTROLS)
      engine.step(60)

      // Simulate falling off the course, then the modal's "retry"/"continue"
      // choice — exactly `applyRespawn(runtime.requestRespawn(), ...)` in
      // NativeCourseDriver, still on the same engine instance.
      for (let i = 0; i < 3; i++) {
        const target = runtime.requestRespawn()

        engine.setCarState(
          carId,
          {
            position: target.position,
            orientation: target.orientation,
            linearVelocity: [0, 0, 0],
            angularVelocity: [0, 0, 0],
          },
          100,
        )
        engine.setCarControls(carId, ZERO_CAR_CONTROLS)

        const telemetry = engine.getCarTelemetry(carId)
        expectFiniteTelemetry(telemetry)
        expect(telemetry.boost).toBe(100)

        engine.step(30)
        expectFiniteTelemetry(engine.getCarTelemetry(carId))
      }

      // The arena survived every retry cycle above with no dispose/recreate —
      // one final step proves it is still in a fully valid, usable state.
      engine.step(1)
      expect(Number.isFinite(engine.getCarTelemetry(carId).position[1])).toBe(true)
    } finally {
      engine.dispose()
    }
  }, 20_000)
})
