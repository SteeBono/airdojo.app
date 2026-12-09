// @vitest-environment node
//
// Loads the real Emscripten/Embind WASM module — breaks under jsdom's fake origin, same root
// cause as src/physics/freeFall.goldenFixture.test.ts / coursePlatforms.physics.test.ts.
import { describe, expect, it } from 'vitest'
import { IDENTITY_ORIENTATION } from '@/engine/orientation'
import { createPhysicsEngine, ZERO_CAR_CONTROLS, type CarControlsInput } from './engine'

const JUMP: CarControlsInput = { ...ZERO_CAR_CONTROLS, jump: true }
/** A genuine second jump press with stick deflection — what actually triggers a dodge, as opposed to a held/plain jump. */
const DODGE_JUMP: CarControlsInput = { ...ZERO_CAR_CONTROLS, jump: true, pitch: -1 }

const RESET_STATE = {
  position: [0, 0, 0] as const,
  orientation: IDENTITY_ORIENTATION,
  linearVelocity: [0, 0, 0] as const,
  angularVelocity: [0, 0, 0] as const,
}

/** RocketSim's UU<->scene round-trip isn't bit-exact — compare component-wise with tolerance. */
function expectVectorCloseTo(actual: readonly number[], expected: readonly number[]): void {
  expect(actual.length).toBe(expected.length)
  actual.forEach((value, index) => {
    expect(value).toBeCloseTo(expected[index]!, 5)
  })
}

/**
 * Performs a real press-release-press(+stick) dodge sequence so
 * `hasDoubleJumped`/`isFlipping` genuinely become true (a held jump input
 * alone never triggers a dodge). Teleports well clear of the ground as the
 * car's *first* state-write since spawn and presses jump immediately,
 * deliberately with no intervening `step()` first — an extra settle step
 * before the first jump causes `isOnGround` to correctly resolve to `false`
 * beforehand, which (confirmed experimentally) means the engine never arms a
 * first jump at all, since RocketSim never saw the car as grounded to begin
 * with. Stops immediately after the dodge input registers — a longer hold
 * lets this bare test engine's own ground plane re-register contact and
 * clear the flags on its own (confirmed experimentally too), which would
 * defeat the point of testing the *reset's* clearing behavior specifically.
 * Independent of whatever `dropHeight` Dodge Direction itself spawns at —
 * this is exercising RocketSim's own jump/dodge state machine, not
 * reproducing the exercise's exact spawn conditions.
 */
function performDodgeAttempt(
  engine: Awaited<ReturnType<typeof createPhysicsEngine>>,
  carId: number,
): void {
  engine.setCarState(
    carId,
    {
      position: [0, 300, 0],
      orientation: IDENTITY_ORIENTATION,
      linearVelocity: [0, 0, 0],
      angularVelocity: [0, 0, 0],
    },
    100,
  )
  engine.setCarControls(carId, JUMP)
  engine.step(5)
  engine.setCarControls(carId, ZERO_CAR_CONTROLS)
  engine.step(5)
  engine.setCarControls(carId, DODGE_JUMP)
  engine.step(5)
  engine.setCarControls(carId, ZERO_CAR_CONTROLS)
  engine.step(10)
}

describe('Dodge Direction in-place reset (no arena recreation per exercise)', () => {
  it('setCarState resets a falling/dodging car to fresh drop conditions, and the next step clears stale jump/dodge state', async () => {
    const engine = await createPhysicsEngine(120)
    try {
      const carId = engine.spawnCarOctane()

      performDodgeAttempt(engine, carId)
      const dirtyTelemetry = engine.getCarTelemetry(carId)
      expect(dirtyTelemetry.hasDoubleJumped).toBe(true)

      // In-place reset for the next exercise — exactly what
      // DodgeExerciseDriver's `resetRequestedRef` handling does: setCarState
      // back to drop conditions, no dispose/recreate of the engine or arena.
      engine.setCarState(carId, RESET_STATE, 100)
      engine.setCarControls(carId, ZERO_CAR_CONTROLS)

      // The reset tick itself (zero simulated ticks, per FixedTimestep.reset)
      // — position/velocity are already correct since setCarState writes them
      // directly, but derived jump/dodge state is not yet recomputed.
      const resetTickTelemetry = engine.getCarTelemetry(carId)
      expectVectorCloseTo(resetTickTelemetry.position, [0, 0, 0])
      expectVectorCloseTo(resetTickTelemetry.linearVelocity, [0, 0, 0])
      expect(resetTickTelemetry.boost).toBe(100)

      // The next real tick — exactly what happens in the driver's very next
      // frame — settles ground contact and clears the stale jump/dodge state.
      engine.step(1)
      const settledTelemetry = engine.getCarTelemetry(carId)
      expect(settledTelemetry.isOnGround).toBe(true)
      expect(settledTelemetry.hasDoubleJumped).toBe(false)
      expect(settledTelemetry.isFlipping).toBe(false)

      // The same engine/arena must still be fully usable afterward — proves
      // the reset didn't leave the arena in a corrupted or half-torn-down
      // state, so a brand new exercise can run on it immediately.
      expect(Number.isFinite(settledTelemetry.position[1])).toBe(true)
    } finally {
      engine.dispose()
    }
  }, 20_000)

  it('supports many repeated exercise resets without accumulating stale jump/dodge state or needing a new engine', async () => {
    const engine = await createPhysicsEngine(120)
    try {
      const carId = engine.spawnCarOctane()

      for (let exerciseIndex = 0; exerciseIndex < 5; exerciseIndex++) {
        performDodgeAttempt(engine, carId)
        expect(engine.getCarTelemetry(carId).hasDoubleJumped).toBe(true)

        engine.setCarState(carId, RESET_STATE, 100)
        engine.setCarControls(carId, ZERO_CAR_CONTROLS)

        const resetTelemetry = engine.getCarTelemetry(carId)
        expectVectorCloseTo(resetTelemetry.position, [0, 0, 0])
        expectVectorCloseTo(resetTelemetry.linearVelocity, [0, 0, 0])
        expect(resetTelemetry.boost).toBe(100)

        // One settle step so the engine resolves ground contact — position
        // then rests at its normal suspension height just above the reset
        // target, not exactly [0, 0, 0] (same ~0.028 offset the Spatial
        // Movement in-place reset test observes).
        engine.step(1)
        const settledTelemetry = engine.getCarTelemetry(carId)
        expect(settledTelemetry.isOnGround).toBe(true)
        expect(settledTelemetry.hasDoubleJumped).toBe(false)
        expect(settledTelemetry.isFlipping).toBe(false)
      }
    } finally {
      engine.dispose()
    }
  }, 20_000)
})
