import { describe, expect, it } from 'vitest'
import { PRACTICE_MODE_LABELS, readPracticeMode } from './practiceModes'

describe('practice URL routing', () => {
  it.each([
    ['spatial', 'spatial'],
    ['dodge', 'dodge'],
    ['half-flip', 'half-flip'],
    ['speed-flip', 'speed-flip'],
    ['diagonal-flip', 'diagonal-flip'],
    ['kickoff', 'kickoff'],
    ['arena', 'arena'],
    ['air-roll', 'air-roll'],
    ['rings', 'native-course'],
  ] as const)('maps %s to %s', (param, mode) => {
    expect(readPracticeMode(new URLSearchParams({ mode: param }))).toBe(mode)
    expect(PRACTICE_MODE_LABELS[mode]).toBeTruthy()
  })

  it.each(['half-flip', 'speed-flip', 'diagonal-flip'] as const)(
    'preserves the legacy flip URL for %s',
    (exercise) => {
      expect(readPracticeMode(new URLSearchParams({ mode: 'flip', exercise }))).toBe(exercise)
    },
  )

  it.each(['', 'invalid', 'constructor', '__proto__', 'toString'])(
    'falls back safely for %s',
    (mode) => {
      expect(readPracticeMode(new URLSearchParams({ mode }))).toBe('spatial')
    },
  )
})
