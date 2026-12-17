import { describe, expect, it } from 'vitest'
import { sedanProfile, validateProfile } from './EngineAudioProfiles'
import { mixWeights } from './EngineMixer'

describe('engine sample blending', () => {
  it('uses a valid default engine profile', () => {
    expect(() => validateProfile(sedanProfile)).not.toThrow()
  })

  it('keeps normalized, finite sample weights across the RPM and load range', () => {
    const { idleRPM, maxRPM } = sedanProfile
    for (let rpm = idleRPM; rpm <= maxRPM; rpm += 17) {
      for (const load of [0, 0.5, 1]) {
        const weights = mixWeights(sedanProfile, rpm, load)
        const energy = weights.reduce((sum, weight) => sum + weight.gain ** 2, 0)
        expect(Math.abs(energy - 1)).toBeLessThan(1e-9)
        expect(weights.every((weight) => Number.isFinite(weight.rate) && weight.gain >= 0)).toBe(
          true,
        )
      }
    }
  })
})
