import { Quaternion } from 'three'
import { describe, expect, it } from 'vitest'
import { ROLL_AXIS } from './conventions'
import { fromQuaternion, IDENTITY_ORIENTATION } from './orientation'
import { computeRecommendedInput } from './targeting'
import type { TargetDirection } from './types'

const UP: TargetDirection = { kind: 'world-space', vector: [0, 1, 0] }
const DOWN: TargetDirection = { kind: 'world-space', vector: [0, -1, 0] }
const RIGHT: TargetDirection = { kind: 'world-space', vector: [1, 0, 0] }
const LEFT: TargetDirection = { kind: 'world-space', vector: [-1, 0, 0] }

function rolled(degrees: number) {
  return fromQuaternion(new Quaternion().setFromAxisAngle(ROLL_AXIS, (degrees * Math.PI) / 180))
}

describe('computeRecommendedInput — hand-computed cases', () => {
  it('upright orientation: target up => stick DOWN (real RL pitch is non-inverted: stick down pitches nose up)', () => {
    const r = computeRecommendedInput(IDENTITY_ORIENTATION, UP)
    expect(r.x).toBeCloseTo(0)
    expect(r.y).toBeCloseTo(-1)
  })

  it('upright orientation: target right => stick right (yaw is unaffected by the pitch-sign fix)', () => {
    const r = computeRecommendedInput(IDENTITY_ORIENTATION, RIGHT)
    expect(r.x).toBeCloseTo(1)
    expect(r.y).toBeCloseTo(0)
  })

  it('upside-down orientation (180° roll): target up => stick UP (inverted relative to upright)', () => {
    const r = computeRecommendedInput(rolled(180), UP)
    expect(r.x).toBeCloseTo(0)
    expect(r.y).toBeCloseTo(1)
  })

  it('upside-down orientation (180° roll): target right => stick LEFT (inverted)', () => {
    const r = computeRecommendedInput(rolled(180), RIGHT)
    expect(r.x).toBeCloseTo(-1)
    expect(r.y).toBeCloseTo(0)
  })

  it('left-side orientation (90° roll, hand-derived via Rodrigues formula): target up => stick left', () => {
    const r = computeRecommendedInput(rolled(90), UP)
    expect(r.x).toBeCloseTo(-1)
    expect(r.y).toBeCloseTo(0)
  })

  it('left-side orientation (90° roll): target right => stick down', () => {
    const r = computeRecommendedInput(rolled(90), RIGHT)
    expect(r.x).toBeCloseTo(0)
    expect(r.y).toBeCloseTo(-1)
  })

  it('right-side orientation (-90°/270° roll): target up => stick right', () => {
    const r = computeRecommendedInput(rolled(-90), UP)
    expect(r.x).toBeCloseTo(1)
    expect(r.y).toBeCloseTo(0)
  })

  it('intermediate 45° roll: target up => 135° stick deflection (45° yaw-ish component, pitch flipped)', () => {
    const r = computeRecommendedInput(rolled(45), UP)
    expect(Math.hypot(r.x, r.y)).toBeCloseTo(1)
    expect(r.angleRad).toBeCloseTo((-3 * Math.PI) / 4)
  })

  it('target already dead-ahead (behind the camera plane): degenerate, no input recommended', () => {
    const r = computeRecommendedInput(IDENTITY_ORIENTATION, {
      kind: 'world-space',
      vector: [0, 0, -1],
    })
    expect(r.degenerate).toBe(true)
    expect(r.x).toBe(0)
    expect(r.y).toBe(0)
  })

  it('target directly behind: degenerate, no well-defined correction', () => {
    const r = computeRecommendedInput(IDENTITY_ORIENTATION, {
      kind: 'world-space',
      vector: [0, 0, 1],
    })
    expect(r.degenerate).toBe(true)
  })

  it('always returns a unit-magnitude stick vector for non-degenerate targets', () => {
    for (const target of [UP, DOWN, LEFT, RIGHT]) {
      for (const degrees of [0, 30, 90, 180, 227]) {
        const r = computeRecommendedInput(rolled(degrees), target)
        if (!r.degenerate) {
          expect(Math.hypot(r.x, r.y)).toBeCloseTo(1)
        }
      }
    }
  })
})
