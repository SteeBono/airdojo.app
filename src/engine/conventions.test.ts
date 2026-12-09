import { describe, expect, it } from 'vitest'
import { LOCAL_FORWARD, LOCAL_RIGHT, LOCAL_UP } from './conventions'

describe('conventions', () => {
  it('derives a right-handed, orthonormal local frame', () => {
    expect(LOCAL_FORWARD.lengthSq()).toBeCloseTo(1)
    expect(LOCAL_UP.lengthSq()).toBeCloseTo(1)
    expect(LOCAL_RIGHT.lengthSq()).toBeCloseTo(1)

    expect(LOCAL_FORWARD.dot(LOCAL_UP)).toBeCloseTo(0)
    expect(LOCAL_FORWARD.dot(LOCAL_RIGHT)).toBeCloseTo(0)
    expect(LOCAL_UP.dot(LOCAL_RIGHT)).toBeCloseTo(0)

    // forward = -Z, up = +Y => right = forward × up = +X (hand-computed).
    expect(LOCAL_RIGHT.x).toBeCloseTo(1)
    expect(LOCAL_RIGHT.y).toBeCloseTo(0)
    expect(LOCAL_RIGHT.z).toBeCloseTo(0)
  })
})
