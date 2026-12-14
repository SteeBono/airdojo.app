import { describe, it, expect } from 'vitest'
import {
  readBallImpacts,
  BALL_IMPACT_STRIDE,
  LEGACY_BALL_IMPACT_STRIDE,
} from './ballImpactTelemetry'

describe('native ball impact ABI', () => {
  it('reads native positions, normal and raw impulse without borrowing a WASM view', () => {
    const heap = new Float32Array([0, 0, 100, 200, 0, 0, 0, 1, 7, 500, 800, 3])
    const hit = readBallImpacts(heap, 8, 1, LEGACY_BALL_IMPACT_STRIDE)[0]!
    expect(hit).toEqual({
      point: [100, 200, 0],
      normal: [0, 0, 1],
      normalImpulseBT: 7,
      approachSpeedUU: 500,
      normalDeltaSpeedUU: 800,
      tickOffset: 3,
    })
    heap.fill(0)
    expect(hit.point).toEqual([100, 200, 0])
  })
  it('decodes mixed static and car events without changing the existing fields', () => {
    const heap = new Float32Array([
      0, 0, 0, 0, 0, 1, 0, 500, 800, 0, 0, -90, 20, 110, 1, 0, 0, 3, 200, 350, 2, 7,
    ])
    const [ground, car] = readBallImpacts(heap, 0, 2, BALL_IMPACT_STRIDE)
    expect(ground?.nativeCarId).toBe(undefined)
    expect(car).toEqual({
      point: [-90, 20, 110],
      normal: [1, 0, 0],
      normalImpulseBT: 3,
      approachSpeedUU: 200,
      normalDeltaSpeedUU: 350,
      tickOffset: 2,
      nativeCarId: 7,
    })
    heap.fill(0)
    expect(car?.nativeCarId).toBe(7)
  })
  it('rejects malformed native car IDs', () => {
    for (const id of [-1, 1.5, NaN, Infinity, 16777216]) {
      const heap = new Float32Array([0, 0, 0, 0, 0, 1, 0, 500, 800, 0, id])
      expect(readBallImpacts(heap, 0, 1, BALL_IMPACT_STRIDE)).toEqual([])
    }
  })
  it('rejects invalid ABI and bounds', () => {
    const heap = new Float32Array(10)
    expect(() => readBallImpacts(heap, 0, 1, 9)).toThrow()
    expect(() => readBallImpacts(heap, 4, 1, 10)).toThrow()
    expect(() => readBallImpacts(heap, 0, 65, 10)).toThrow()
  })
  it('accepts empty events and skips nonfinite or invalid normals', () => {
    expect(readBallImpacts(new Float32Array(0), 0, 0, 10)).toEqual([])
    expect(readBallImpacts(new Float32Array(10), 0, 1, 10)).toEqual([])
  })
})
