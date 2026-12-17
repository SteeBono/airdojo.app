import { describe, expect, it } from 'vitest'
import { ARENA_BALL_MARKER as M, markerSample } from './arenaBallMarker'

const unit = 2.6 / 120.507
const radius = 91.25 * unit

describe('ball ground marker', () => {
  it('merges both rings at the native resting height', () => {
    const sample = markerSample([0, 93.15 * unit, 0], radius, 0)
    expect(sample?.inner).toBe(1)
  })

  it('uses the same contact tolerance relative to the local receiver height', () => {
    expect(markerSample([0, 3 + 93.15 * unit, 0], radius, 3)?.inner).toBe(1)
  })

  it('separates the rings continuously above the contact margin', () => {
    const near = markerSample([0, radius + M.groundToleranceScene + 0.001, 0], radius, 0)!
    const airborne = markerSample([0, radius + 5, 0], radius, 0)!
    expect(near.inner).toBeLessThan(1)
    expect(near.inner).toBeGreaterThan(0.999)
    expect(airborne.inner * M.ringOuterRadius).toBeLessThan(M.ringInnerRadius)
  })

  it('clamps the inner ring at large heights', () => {
    expect(markerSample([0, radius + 100, 0], radius, 0)?.inner).toBe(M.minInnerScale)
  })
})
