import { describe, it, expect } from 'vitest'
import {
  IMPACT_AUDIO,
  impactGain,
  impactDistanceGain,
  BALL_IMPACT_SPATIAL,
  type ImpactSound,
} from './impactAudioSettings'
describe('impact audio levels', () => {
  for (const kind of Object.keys(IMPACT_AUDIO.sounds) as ImpactSound[]) {
    const s = IMPACT_AUDIO.sounds[kind]
    it(`${kind} rejects invalid and weak events`, () => {
      expect(impactGain(kind, NaN)).toBe(0)
      expect(impactGain(kind, s.minStrength - 1)).toBe(0)
    })
    it(`${kind} scales monotonically and clamps`, () => {
      expect(impactGain(kind, s.minStrength)).toBeGreaterThan(0)
      expect(impactGain(kind, (s.minStrength + s.maxStrength) / 2)).toBeGreaterThan(
        impactGain(kind, s.minStrength),
      )
      expect(impactGain(kind, 1e9)).toBeCloseTo(s.volume, 8)
    })
  }
})

describe('ball impact distance', () => {
  it('keeps a distant bounce audible and fades it smoothly', () => {
    const p = BALL_IMPACT_SPATIAL
    expect(impactDistanceGain(100, p.audibleFadeStart, p.audibleDistance)).toBe(1)
    expect(impactDistanceGain(200, p.audibleFadeStart, p.audibleDistance)).toBeCloseTo(0.5)
    expect(impactDistanceGain(260, p.audibleFadeStart, p.audibleDistance)).toBe(0)
  })
  it('keeps softer bounces audible at their independent threshold', () => {
    expect(impactGain('ballSurface', 50)).toBeGreaterThan(0.2)
    expect(impactGain('ballSurface', 49)).toBe(0)
  })
})
