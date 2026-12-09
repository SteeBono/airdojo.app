import { describe, expect, it } from 'vitest'
import {
  buildCylinderPoints,
  buildSpherePoints,
  buildTorusGeometry,
  physicsLocalToThreeLocal,
} from './geometry'

describe('buildTorusGeometry', () => {
  it('produces (radialSegments+1)*(tubularSegments+1) vertices and valid triangle indices', () => {
    const { positions, indices } = buildTorusGeometry(300, 40, 8, 6)
    const vertexCount = 9 * 7
    expect(positions.length).toBe(vertexCount * 3)
    expect(indices.length).toBe(8 * 6 * 6) // 2 triangles * 3 indices per grid cell
    for (const idx of indices) {
      expect(idx).toBeGreaterThanOrEqual(0)
      expect(idx).toBeLessThan(vertexCount)
    }
  })

  it('keeps every vertex within [majorRadius-minorRadius, majorRadius+minorRadius] of the forward axis', () => {
    const majorRadius = 300
    const minorRadius = 40
    const { positions } = buildTorusGeometry(majorRadius, minorRadius, 16, 8)
    // positions is a Float32Array — single-precision rounding on values ~300-340 is on the order of
    // 1e-5, not 1e-6; the tolerance here accounts for storage precision, not the math itself.
    const epsilon = 1e-3
    for (let i = 0; i < positions.length; i += 3) {
      const rightComp = positions[i + 1]!
      const upComp = positions[i + 2]!
      const distFromAxis = Math.hypot(rightComp, upComp)
      expect(distFromAxis).toBeGreaterThanOrEqual(majorRadius - minorRadius - epsilon)
      expect(distFromAxis).toBeLessThanOrEqual(majorRadius + minorRadius + epsilon)
    }
  })

  it('never collapses onto the forward axis (non-degenerate hole)', () => {
    const { positions } = buildTorusGeometry(300, 40, 4, 4)
    let minDistFromAxis = Infinity
    for (let i = 0; i < positions.length; i += 3) {
      const rightComp = positions[i + 1]!
      const upComp = positions[i + 2]!
      minDistFromAxis = Math.min(minDistFromAxis, Math.hypot(rightComp, upComp))
    }
    expect(minDistFromAxis).toBeGreaterThan(0)
  })
})

/** `-0` and `0` are numerically identical (and render identically) but `toEqual` distinguishes them —
 * same cosmetic class as the pre-existing, already-documented `dynamicRotation.test.ts` failure. Negating
 * a zero component (e.g. `-forwardComp` when `forwardComp` is `0`) legitimately produces `-0` in JS. */
function normalizeNegativeZero(values: Float32Array): number[] {
  return Array.from(values, (v) => (v === 0 ? 0 : v))
}

describe('physicsLocalToThreeLocal', () => {
  it('maps pure forward/right/up unit vectors onto Three.js canonical local axes', () => {
    // physics-local (forward,right,up) basis vectors -> Three-canonical (x=right,y=up,z=-forward).
    const forward = physicsLocalToThreeLocal(new Float32Array([1, 0, 0]))
    expect(normalizeNegativeZero(forward)).toEqual([0, 0, -1])

    const right = physicsLocalToThreeLocal(new Float32Array([0, 1, 0]))
    expect(normalizeNegativeZero(right)).toEqual([1, 0, 0])

    const up = physicsLocalToThreeLocal(new Float32Array([0, 0, 1]))
    expect(normalizeNegativeZero(up)).toEqual([0, 1, 0])
  })

  it('treats each vertex triple independently', () => {
    const input = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1])
    const out = physicsLocalToThreeLocal(input)
    expect(normalizeNegativeZero(out)).toEqual([0, 0, -1, 1, 0, 0, 0, 1, 0])
  })

  it('preserves vector magnitude (a pure permutation/sign-flip, not a scale)', () => {
    const input = new Float32Array([3, -5, 7])
    const out = physicsLocalToThreeLocal(input)
    const inputMag = Math.hypot(input[0]!, input[1]!, input[2]!)
    const outMag = Math.hypot(out[0]!, out[1]!, out[2]!)
    expect(outMag).toBeCloseTo(inputMag, 10)
  })
})

describe('buildSpherePoints', () => {
  it('produces points all at the given radius from the origin', () => {
    const radius = 50
    const points = buildSpherePoints(radius, 4, 6)
    expect(points.length).toBeGreaterThan(0)
    expect(points.length % 3).toBe(0)
    for (let i = 0; i < points.length; i += 3) {
      const dist = Math.hypot(points[i]!, points[i + 1]!, points[i + 2]!)
      expect(dist).toBeCloseTo(radius, 5)
    }
  })
})

describe('buildCylinderPoints', () => {
  it('produces two rings (top/bottom caps) at ±halfHeight, each at the given radius', () => {
    const radius = 40
    const halfHeight = 60
    const points = buildCylinderPoints(radius, halfHeight, 8)
    expect(points.length).toBe(2 * 8 * 3)
    const upValues = new Set<number>()
    for (let i = 0; i < points.length; i += 3) {
      const forwardComp = points[i]!
      const rightComp = points[i + 1]!
      const upComp = points[i + 2]!
      upValues.add(upComp)
      expect(Math.hypot(forwardComp, rightComp)).toBeCloseTo(radius, 5)
    }
    expect(upValues).toEqual(new Set([-halfHeight, halfHeight]))
  })
})
