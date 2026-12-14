import { describe, expect, it } from 'vitest'
import { generateExercise, generateExerciseSet } from './exerciseGenerator'
import { getLocalAxes } from './orientation'

describe('generateExercise', () => {
  it('is deterministic: same seed/difficulty/category => identical exercise', () => {
    const a = generateExercise({
      seed: 42,
      difficulty: 'cardinal',
      category: 'single-input',
    })
    const b = generateExercise({
      seed: 42,
      difficulty: 'cardinal',
      category: 'single-input',
    })
    expect(a).toEqual(b)
  })

  it('different seeds generally produce different exercises', () => {
    const a = generateExercise({
      seed: 1,
      difficulty: 'arbitrary',
      category: 'single-input',
    })
    const b = generateExercise({
      seed: 2,
      difficulty: 'arbitrary',
      category: 'single-input',
    })
    expect(a).not.toEqual(b)
  })

  it('cardinal difficulty only uses 0/90/180/270° roll starting orientations', () => {
    for (let seed = 0; seed < 50; seed++) {
      const exercise = generateExercise({
        seed,
        difficulty: 'cardinal',
        category: 'single-input',
      })

      const { forward, up } = getLocalAxes(exercise.startOrientation)

      // Forward must remain aligned with -Z.
      expect(forward.x).toBeCloseTo(0)
      expect(forward.y).toBeCloseTo(0)
      expect(forward.z).toBeCloseTo(-1)

      // Up must remain in the XY plane.
      expect(up.z).toBeCloseTo(0)

      // Only cardinal roll orientations are allowed.
      const rollDeg = (Math.atan2(up.x, up.y) * 180) / Math.PI

      expect(rollDeg / 90).toBeCloseTo(Math.round(rollDeg / 90))

      expect(exercise.angularToleranceDeg).toBe(22.5)
    }
  })

  it('generateExerciseSet reproduces the same set from the same base seed', () => {
    const setA = generateExerciseSet(7, 5, { difficulty: 'diagonal', category: 'single-input' })
    const setB = generateExerciseSet(7, 5, { difficulty: 'diagonal', category: 'single-input' })
    expect(setA).toEqual(setB)
    expect(setA).toHaveLength(5)
  })
})
