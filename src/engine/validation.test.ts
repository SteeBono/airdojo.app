import { describe, expect, it } from 'vitest'
import { generateExercise } from './exerciseGenerator'
import { validateAttempt } from './validation'
import type { TimedInput } from './types'

describe('validateAttempt', () => {
  const exercise = generateExercise({
    seed: 1,
    difficulty: 'cardinal',
    category: 'single-input',
  })

  it('ignores drift below the deadzone and returns null if no intentional input ever arrives', () => {
    const samples: TimedInput[] = [
      { x: 0.02, y: -0.01, atMs: 0 },
      { x: 0.05, y: 0.03, atMs: 16 },
    ]
    expect(validateAttempt(exercise, samples, 'session-1')).toBeNull()
  })

  it('records the first sample past the deadzone as the first intentional input', () => {
    const samples: TimedInput[] = [
      { x: 0.02, y: 0, atMs: 0 },
      {
        x: exercise.expectedInput.x,
        y: exercise.expectedInput.y,
        atMs: 120,
      },
      {
        x: exercise.expectedInput.x,
        y: exercise.expectedInput.y,
        atMs: 136,
      },
    ]
    const result = validateAttempt(exercise, samples, 'session-1')
    expect(result).not.toBeNull()
    expect(result?.firstInput.atMs).toBe(120)
    expect(result?.reactionTimeMs).toBe(120)
    expect(result?.withinTolerance).toBe(true)
    expect(result?.angularErrorDeg).toBeCloseTo(0)
  })

  it('flags an attempt outside the angular tolerance', () => {
    // Expected input is a cardinal direction; push the opposite stick direction instead.
    const samples: TimedInput[] = [
      {
        x: -exercise.expectedInput.x,
        y: -exercise.expectedInput.y,
        atMs: 50,
      },
      {
        x: -exercise.expectedInput.x,
        y: -exercise.expectedInput.y,
        atMs: 66,
      },
    ]
    const result = validateAttempt(exercise, samples, 'session-1')
    expect(result?.withinTolerance).toBe(false)
    expect(result?.angularErrorDeg).toBeGreaterThan(exercise.angularToleranceDeg)
  })

  it('treats samples after the first intentional input as corrections', () => {
    const samples: TimedInput[] = [
      { x: 1, y: 0, atMs: 10 },
      { x: 1, y: 0, atMs: 26 },
      { x: 0, y: 1, atMs: 200 },
    ]
    const result = validateAttempt(exercise, samples, 'session-1')
    expect(result?.corrections.length).toBeGreaterThan(0)
    expect(result?.corrections.every((c) => c.atMs > (result?.firstInput.atMs ?? 0))).toBe(true)
  })
})
