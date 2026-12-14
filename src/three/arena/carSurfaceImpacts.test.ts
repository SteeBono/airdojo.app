import { describe, it, expect } from 'vitest'
import {
  readCarSurfaceImpacts,
  type NativeCarSurfaceImpact,
} from '../../physics/carSurfaceImpactTelemetry'
import { CarSurfaceImpactTracker, isFlatFloorImpact } from './carSurfaceImpacts'
const hit: NativeCarSurfaceImpact = {
  point: [4096, 0, 500],
  normal: [-1, 0, 0],
  normalImpulseBT: 0,
  approachSpeedUU: 1000,
  normalDeltaSpeedUU: 900,
  tickOffset: 0,
  nativeCarId: 1,
}
describe('native car surface FX', () => {
  it('decodes the independent 11-float channel with a positive car id', () => {
    const heap = new Float32Array([
      4096, 0, 500, -2, 0, 0, 0, 1000, 900, 0, 1, 4096, 0, 500, -1, 0, 0, 0, 1000, 900, 0, 0,
    ])
    expect(readCarSurfaceImpacts(heap, 0, 2, 11)).toEqual([hit])
  })
  it('suppresses floor hits and weak persistent contacts', () => {
    const t = new CarSurfaceImpactTracker()
    t.sample([
      { ...hit, point: [0, 0, 0], normal: [0, 0, 1] },
      { ...hit, approachSpeedUU: 10 },
    ])
    expect(t.drain()).toEqual([])
  })
  it('allows opt-in hard floor contacts for audio, but keeps floor classification', () => {
    const t = new CarSurfaceImpactTracker(true),
      floor: NativeCarSurfaceImpact = { ...hit, point: [0, 0, 0], normal: [0, 0, 1] }
    t.sample([floor, { ...floor, approachSpeedUU: 10 }])
    expect(t.drain()).toEqual([floor])
    expect(isFlatFloorImpact(floor)).toBe(true)
    expect(isFlatFloorImpact(hit)).toBe(false)
  })
  it('accepts wall, ceiling and curved surface contacts', () => {
    const t = new CarSurfaceImpactTracker()
    t.sample([
      hit,
      { ...hit, point: [0, 0, 2048], normal: [0, 0, -1] },
      { ...hit, point: [4000, 0, 100], normal: [-0.7, 0, 0.7] },
    ])
    expect(t.drain().length).toBe(3)
  })
  it('merges adjacent manifold points but retains independent car IDs', () => {
    const t = new CarSurfaceImpactTracker()
    t.sample([hit, { ...hit, point: [4096, 10, 510] }, { ...hit, nativeCarId: 2 }])
    expect(t.drain().map((e) => e.nativeCarId)).toEqual([1, 2])
    t.sample([hit])
    expect(t.drain()).toEqual([])
  })
  it('supports an impact with a native impulse even if velocity change is small', () => {
    const t = new CarSurfaceImpactTracker()
    t.sample([{ ...hit, normalDeltaSpeedUU: 0, normalImpulseBT: 1 }])
    expect(t.drain().length).toBe(1)
  })
  it('allows another impact after cooldown and clears pending events on reset', () => {
    const t = new CarSurfaceImpactTracker()
    t.sample([hit])
    t.drain()
    for (let i = 0; i < 9; i++) t.sample([])
    t.sample([hit])
    expect(t.drain().length).toBe(1)
    t.sample([{ ...hit, nativeCarId: 2 }])
    t.reset()
    expect(t.drain()).toEqual([])
  })
})
