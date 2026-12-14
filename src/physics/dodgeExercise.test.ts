import { describe, expect, it } from 'vitest'
import { IDENTITY_ORIENTATION } from '@/engine/orientation'
import type { Vector3Tuple } from '@/engine/types'
import type { CarControlsInput, CarTelemetry } from './engine'
import {
  INITIAL_DODGE_TRACKING,
  advanceDodgeTracking,
  buildDodgeTimeoutOutcome,
  generateDodgeExercise,
  type DodgeTrackingState,
} from './dodgeExercise'

function telemetry(overrides: Partial<CarTelemetry> = {}): CarTelemetry {
  return {
    position: [0, 0, 0],
    orientation: IDENTITY_ORIENTATION,
    linearVelocity: [0, 0, 0],
    angularVelocity: [0, 0, 0],
    isOnGround: false,
    boost: 100,
    isSupersonic: false,
    wheelsWithContact: [false, false, false, false],
    isJumping: false,
    hasJumped: false,
    isFlipping: false,
    hasFlipped: false,
    hasDoubleJumped: false,
    ...overrides,
  }
}

function controls(overrides: Partial<CarControlsInput> = {}): CarControlsInput {
  return {
    throttle: 0,
    steer: 0,
    pitch: 0,
    yaw: 0,
    roll: 0,
    jump: false,
    boost: false,
    handbrake: false,
    ...overrides,
  }
}

const SESSION_ID = 'test-session'

describe('generateDodgeExercise', () => {
  it('is deterministic for the same seed and difficulty', () => {
    const a = generateDodgeExercise({ seed: 42, difficulty: 'cardinal' })
    const b = generateDodgeExercise({ seed: 42, difficulty: 'cardinal' })
    expect(a).toEqual(b)
  })

  it('produces a unit-length world-space target vector on the horizontal plane', () => {
    for (let seed = 0; seed < 20; seed++) {
      const exercise = generateDodgeExercise({ seed, difficulty: 'arbitrary' })
      expect(exercise.target.kind).toBe('world-space')
      const [x, y, z] = exercise.target.vector
      expect(y).toBeCloseTo(0, 10)
      expect(Math.hypot(x, z)).toBeCloseTo(1, 10)
      // expectedInput mirrors the same horizontal direction, per the file's own documented
      // field-repurposing contract (target.vector's XZ === expectedInput.x/.y).
      expect(exercise.expectedInput).toEqual({ x, y: z })
    }
  })

  it('restricts cardinal difficulty to one of the 4 axis-aligned directions', () => {
    const cardinalUnitVectors: readonly Vector3Tuple[] = [
      [0, 0, -1],
      [1, 0, 0],
      [0, 0, 1],
      [-1, 0, 0],
    ]
    for (let seed = 0; seed < 30; seed++) {
      const exercise = generateDodgeExercise({ seed, difficulty: 'cardinal' })
      const [x, , z] = exercise.target.vector
      const matchesACardinal = cardinalUnitVectors.some(
        ([cx, , cz]) => Math.abs(cx - x) < 1e-9 && Math.abs(cz - z) < 1e-9,
      )
      expect(matchesACardinal).toBe(true)
    }
  })

  it('sets the documented per-difficulty angular tolerance', () => {
    expect(generateDodgeExercise({ seed: 1, difficulty: 'cardinal' }).angularToleranceDeg).toBe(25)
    expect(generateDodgeExercise({ seed: 1, difficulty: 'diagonal' }).angularToleranceDeg).toBe(20)
    expect(generateDodgeExercise({ seed: 1, difficulty: 'arbitrary' }).angularToleranceDeg).toBe(15)
  })

  it('defaults timeLimitMs to 2500ms and respects an explicit override', () => {
    expect(generateDodgeExercise({ seed: 1, difficulty: 'cardinal' }).timeLimitMs).toBe(2500)
    expect(
      generateDodgeExercise({
        seed: 1,
        difficulty: 'cardinal',
        timeLimitMs: 4000,
      }).timeLimitMs,
    ).toBe(4000)
  })

  it('always starts from identity orientation with a zero-origin spawn', () => {
    const exercise = generateDodgeExercise({ seed: 7, difficulty: 'diagonal' })
    expect(exercise.startOrientation).toBe(IDENTITY_ORIENTATION)
    expect(exercise.category).toBe('double-input')
  })
})

describe('advanceDodgeTracking', () => {
  const exercise = generateDodgeExercise({ seed: 1, difficulty: 'cardinal' })

  it('reports no outcome and does not record a jump before one is pressed', () => {
    const { state, outcome } = advanceDodgeTracking(
      INITIAL_DODGE_TRACKING,
      exercise,
      telemetry({ isOnGround: true }),
      controls(),
      1000,
      SESSION_ID,
    )
    expect(outcome).toBeNull()
    expect(state.firstJumpAtMs).toBeNull()
    expect(state.resolved).toBe(false)
  })

  it('records firstJumpAtMs on the jump-press rising edge, not while held', () => {
    const first = advanceDodgeTracking(
      INITIAL_DODGE_TRACKING,
      exercise,
      telemetry({ isOnGround: true }),
      controls({ jump: true }),
      1500,
      SESSION_ID,
    )
    expect(first.outcome).toBeNull()
    expect(first.state.firstJumpAtMs).toBe(1500)

    // Held across the next tick — must not overwrite firstJumpAtMs.
    const second = advanceDodgeTracking(
      first.state,
      exercise,
      telemetry({ isOnGround: false }),
      controls({ jump: true }),
      1516,
      SESSION_ID,
    )
    expect(second.state.firstJumpAtMs).toBe(1500)
  })

  it('resolves "landed-early" when the car touches down without ever double-jumping', () => {
    const airborne = telemetry({ isOnGround: false, hasDoubleJumped: false })
    const withPrev: DodgeTrackingState = { ...INITIAL_DODGE_TRACKING, prevTelemetry: airborne }

    const { state, outcome } = advanceDodgeTracking(
      withPrev,
      exercise,
      telemetry({ isOnGround: true, hasDoubleJumped: false }),
      controls(),
      2000,
      SESSION_ID,
    )

    expect(outcome?.detail).toBe('landed-early')
    expect(outcome?.result.angularErrorDeg).toBe(180)
    expect(outcome?.result.withinTolerance).toBe(false)
    expect(state.resolved).toBe(true)
  })

  it('resolves "dodged" with ~0° error when the resulting dodge velocity matches the target exactly', () => {
    // exercise.expectedInput is the target's horizontal (x, z) unit vector.
    const target = exercise.expectedInput
    const beforeFlip = telemetry({
      isOnGround: false,
      isFlipping: false,
      linearVelocity: [0, 0, 0],
    })
    let s = advanceDodgeTracking(
      INITIAL_DODGE_TRACKING,
      exercise,
      beforeFlip,
      controls(),
      1000,
      SESSION_ID,
    ).state
    s = advanceDodgeTracking(
      s,
      exercise,
      beforeFlip,
      controls({ jump: true }),
      1200,
      SESSION_ID,
    ).state

    // The dodge impulse produces a horizontal velocity delta pointing exactly at the target.
    const afterFlip = telemetry({
      isOnGround: false,
      isFlipping: true,
      linearVelocity: [target.x * 500, 0, target.y * 500],
    })
    const { outcome } = advanceDodgeTracking(
      s,
      exercise,
      afterFlip,
      controls({ jump: true }),
      1230,
      SESSION_ID,
    )

    expect(outcome?.detail).toBe('dodged')
    expect(outcome?.result.angularErrorDeg).toBeCloseTo(0, 1)
    expect(outcome?.result.withinTolerance).toBe(true)
    expect(outcome?.result.reactionTimeMs).toBe(1230 - 1200)
  })

  it('resolves "dodged" with ~180° error when the dodge goes the opposite direction', () => {
    const target = exercise.expectedInput
    const beforeFlip = telemetry({
      isOnGround: false,
      isFlipping: false,
      linearVelocity: [0, 0, 0],
    })
    let s = advanceDodgeTracking(
      INITIAL_DODGE_TRACKING,
      exercise,
      beforeFlip,
      controls(),
      1000,
      SESSION_ID,
    ).state
    s = advanceDodgeTracking(
      s,
      exercise,
      beforeFlip,
      controls({ jump: true }),
      1200,
      SESSION_ID,
    ).state

    const afterFlip = telemetry({
      isOnGround: false,
      isFlipping: true,
      linearVelocity: [-target.x * 500, 0, -target.y * 500],
    })
    const { outcome } = advanceDodgeTracking(
      s,
      exercise,
      afterFlip,
      controls({ jump: true }),
      1230,
      SESSION_ID,
    )

    expect(outcome?.detail).toBe('dodged')
    expect(outcome?.result.angularErrorDeg).toBeCloseTo(180, 1)
    expect(outcome?.result.withinTolerance).toBe(false)
  })

  it('resolves "plain-double-jump" when a second jump registers without a flip', () => {
    const beforeSecondJump = telemetry({ isOnGround: false, hasDoubleJumped: false })
    let s = advanceDodgeTracking(
      INITIAL_DODGE_TRACKING,
      exercise,
      beforeSecondJump,
      controls(),
      1000,
      SESSION_ID,
    ).state
    s = advanceDodgeTracking(
      s,
      exercise,
      beforeSecondJump,
      controls({ jump: true }),
      1200,
      SESSION_ID,
    ).state

    const afterSecondJump = telemetry({
      isOnGround: false,
      hasDoubleJumped: true,
      isFlipping: false,
    })
    const { outcome, state } = advanceDodgeTracking(
      s,
      exercise,
      afterSecondJump,
      controls({ jump: true }),
      1350,
      SESSION_ID,
    )

    expect(outcome?.detail).toBe('plain-double-jump')
    expect(outcome?.result.angularErrorDeg).toBe(180)
    expect(state.resolved).toBe(true)
  })

  it('is a no-op once resolved — never re-resolves or changes state further', () => {
    const resolvedState: DodgeTrackingState = { ...INITIAL_DODGE_TRACKING, resolved: true }
    const result = advanceDodgeTracking(
      resolvedState,
      exercise,
      telemetry({ isOnGround: true, isFlipping: true }),
      controls({ jump: true }),
      9999,
      SESSION_ID,
    )
    expect(result.outcome).toBeNull()
    expect(result.state).toBe(resolvedState)
  })
})

describe('buildDodgeTimeoutOutcome', () => {
  it('produces a maximal-error timeout outcome with reaction time measured from the first jump', () => {
    const exercise = generateDodgeExercise({ seed: 1, difficulty: 'cardinal' })
    const state: DodgeTrackingState = { ...INITIAL_DODGE_TRACKING, firstJumpAtMs: 1000 }

    const outcome = buildDodgeTimeoutOutcome(state, exercise, SESSION_ID, 3500)

    expect(outcome.detail).toBe('timeout')
    expect(outcome.result.angularErrorDeg).toBe(180)
    expect(outcome.result.withinTolerance).toBe(false)
    expect(outcome.result.reactionTimeMs).toBe(2500)
    expect(outcome.result.firstInput).toEqual({ x: 0, y: 0, atMs: 3500 })
  })

  it('falls back to a zero reaction time when no jump was ever pressed', () => {
    const exercise = generateDodgeExercise({ seed: 1, difficulty: 'cardinal' })
    const outcome = buildDodgeTimeoutOutcome(INITIAL_DODGE_TRACKING, exercise, SESSION_ID, 2500)
    expect(outcome.result.reactionTimeMs).toBe(0)
  })
})
