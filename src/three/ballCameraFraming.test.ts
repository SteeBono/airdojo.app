import { describe, expect, it } from 'vitest'
import { framedPitchOffset, type BallFramingInput } from './ballCameraFraming'
const base: BallFramingInput = {
  dx: 0,
  dy: 1,
  dz: 20,
  yaw: 0,
  neutralDistance: 2.7,
  neutralHeight: 1.25,
  verticalFovDeg: 77.55,
  basePitchDeg: -3,
  empiricalPitchOffset: 0,
}
const solve = (overrides: Partial<BallFramingInput> = {}) =>
  framedPitchOffset({ ...base, ...overrides })
describe('screen-space ball framing', () => {
  it('preserves neutral framing for a low distant ball', () => expect(solve()).toBe(0))
  it('distinguishes identical elevation but different distance', () => {
    const near = solve({ dy: 2, dz: 2, empiricalPitchOffset: 0.4 })
    const far = solve({ dy: 20, dz: 20, empiricalPitchOffset: 0.4 })
    expect(far).toBeGreaterThan(near)
  })
  it('uses the vertical field of view', () => {
    expect(solve({ dy: 10, dz: 3, verticalFovDeg: 60 })).toBeGreaterThan(
      solve({ dy: 10, dz: 3, verticalFovDeg: 100 }),
    )
  })
  it('falls back to the elevation model for a ball behind the neutral camera', () => {
    expect(solve({ dz: -20, empiricalPitchOffset: 0.4 })).toBe(0.4)
  })
  it('is scale and yaw invariant for equivalent geometry', () => {
    const a = solve({ dy: 10, dz: 3 })
    expect(
      solve({
        dy: 20,
        dz: 6,
        neutralDistance: 5.4,
        neutralHeight: 2.5,
      }),
    ).toBeCloseTo(a, 12)
    expect(solve({ dx: 3, dy: 10, dz: 0, yaw: Math.PI / 2 })).toBeCloseTo(a, 12)
  })
})
