import { describe, it, expect } from 'vitest'
import { ArenaBallImpactTracker, BALL_IMPACT_FX } from './arenaBallImpacts'
import type { NativeBallImpact } from '@/physics/ballImpactTelemetry'
const hit: NativeBallImpact = {
  point: [0, 0, 0],
  normal: [0, 0, 1],
  normalImpulseBT: 0,
  approachSpeedUU: 52.65,
  normalDeltaSpeedUU: 84.24,
  tickOffset: 0,
}
describe('separate ball audio queue', () => {
  it('plays soft floor bounces without visual FX', () => {
    const t = new ArenaBallImpactTracker()
    t.sample([hit], 1)
    expect(t.drain(1)).toEqual([])
    expect(t.drainAudio(1).length).toBe(1)
    expect(t.drainAudio(1)).toEqual([])
  })
  it('does not emit for resting or low energy wall contacts', () => {
    const t = new ArenaBallImpactTracker()
    t.sample(
      [
        { ...hit, approachSpeedUU: 5, normalDeltaSpeedUU: 8 },
        { ...hit, point: [4096, 0, 400], normal: [-1, 0, 0] },
      ],
      1,
    )
    expect(t.drainAudio(1)).toEqual([])
    expect(t.drain(1)).toEqual([])
  })
  it('emits strong bounces to both queues, with no duplicate sound', () => {
    const t = new ArenaBallImpactTracker()
    const strong = {
      ...hit,
      approachSpeedUU: 400,
      normalDeltaSpeedUU: 640,
    }
    t.sample([strong, strong], 1)
    expect(t.drain(1).length).toBe(1)
    expect(t.drainAudio(1).length).toBe(1)
    t.sample([strong], 1)
    expect(t.drain(1)).toEqual([])
    expect(t.drainAudio(1)).toEqual([])
  })
  it('does not let audio-only contacts suppress strong visual impacts', () => {
    const t = new ArenaBallImpactTracker()
    t.sample([hit], 1)
    t.drainAudio(1)
    t.sample(
      [
        {
          ...hit,
          approachSpeedUU: 400,
          normalDeltaSpeedUU: 640,
        },
      ],
      1,
    )
    expect(t.drain(1).length).toBe(1)
    expect(t.drainAudio(1)).toEqual([])
  })
  it('retains independent car contacts and clears on reset', () => {
    const t = new ArenaBallImpactTracker()
    t.sample([hit, { ...hit, nativeCarId: 1 }], 1)
    expect(t.drainAudio(1).length).toBe(2)
    expect(t.drain(1).length).toBe(1)
    t.sample([{ ...hit, point: [200, 0, 0] }], 1)
    expect(t.drainAudio(2)).toEqual([])
    expect(t.drain(2)).toEqual([])
  })
  it('allows a new bounce after the existing cooldown', () => {
    const t = new ArenaBallImpactTracker()
    t.sample([hit], 1)
    t.drainAudio(1)
    for (let i = 0; i < BALL_IMPACT_FX.cooldownTicks; i++) t.sample([], 1)
    t.sample([hit], 1)
    expect(t.drainAudio(1).length).toBe(1)
  })
})
