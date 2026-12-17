import { describe, expect, it } from 'vitest'
import { stepSliderValue } from './sliderValue'

describe('game slider stepping', () => {
  it('snaps decimal steps without drifting', () => {
    expect(stepSliderValue(0.15, 0, 0.5, 0.01, 1)).toBe(0.16)
    expect(stepSliderValue(1, 0.5, 2, 0.05, -1)).toBe(0.95)
  })
  it('respects slider boundaries', () => {
    expect(stepSliderValue(2, 0.5, 2, 0.05, 1)).toBe(2)
    expect(stepSliderValue(0, 0, 1, 0.01, -1)).toBe(0)
  })
})
