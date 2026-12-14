import { describe, it, expect } from 'vitest'
import { ArenaBallImpactTracker, classifyImpact, BALL_IMPACT_FX } from './arenaBallImpacts'
import { injectArenaBallMarker } from './arenaBallMarker'
import type { NativeBallImpact } from '@/physics/ballImpactTelemetry'
const hit: NativeBallImpact = {
  point: [0, 0, 0],
  normal: [0, 0, 1],
  normalImpulseBT: 0,
  approachSpeedUU: 500,
  normalDeltaSpeedUU: 800,
  tickOffset: 0,
}
describe('arena native contact FX', () => {
  it('uses native contacts, including special contacts without an ordinary impulse', () => {
    const tracker = new ArenaBallImpactTracker()
    tracker.sample([hit], 1)
    expect(tracker.drain(1)).toEqual([
      {
        point: hit.point,
        normal: hit.normal,
        strength: 800,
        surface: 'grass',
      },
    ])
    expect(tracker.drain(1)).toEqual([])
  })
  it('classifies field materials without moving the native impact', () => {
    expect(classifyImpact([0, 0, 0], [0, 0, 1])).toBe('grass')
    expect(classifyImpact([3830, 0, 0], [0, 0, 1])).toBe('bank')
    expect(classifyImpact([4000, 0, 100], [-0.5, 0, 0.866])).toBe('bank')
    expect(classifyImpact([4096, 0, 900], [-1, 0, 0])).toBe('wall')
    expect(classifyImpact([0, 0, 2048], [0, 0, -1])).toBe('ceiling')
    expect(classifyImpact([0, 5500, 0], [0, 0, 1])).toBe('goalFloor')
  })
  it('filters resting contacts and merges duplicates but preserves different normals', () => {
    const tracker = new ArenaBallImpactTracker()
    tracker.sample([{ ...hit, approachSpeedUU: 5, normalDeltaSpeedUU: 8 }], 1)
    expect(tracker.drain(1)).toEqual([])
    const side: NativeBallImpact = { ...hit, point: [4096, 0, 50], normal: [-1, 0, 0] }
    tracker.sample([hit, { ...hit, point: [4, 0, 0] }, side], 1)
    expect(tracker.drain(1).length).toBe(2)
    tracker.sample([hit], 1)
    expect(tracker.drain(1)).toEqual([])
    for (let i = 0; i < BALL_IMPACT_FX.cooldownTicks; i++) tracker.sample([], 1)
    tracker.sample([hit], 1)
    expect(tracker.drain(1).length).toBe(1)
  })
  it('drops queued effects across respawn and bounds the queue', () => {
    const tracker = new ArenaBallImpactTracker()
    tracker.sample([hit], 1)
    expect(tracker.drain(2)).toEqual([])
    tracker.sample(
      Array.from({ length: 40 }, (_, i) => ({ ...hit, point: [i * 200, 0, 0] })),
      2,
    )
    expect(tracker.drain(2).length).toBe(BALL_IMPACT_FX.maxQueued)
  })
  it('keeps car and ground hits separate, even at the same point', () => {
    const tracker = new ArenaBallImpactTracker()
    const car = {
      ...hit,
      nativeCarId: 1,
      approachSpeedUU: 40,
      normalDeltaSpeedUU: 20,
    }
    tracker.sample([hit, car, { ...car, nativeCarId: 2 }], 1)
    const events = tracker.drain(1)
    expect(events.map((e) => e.surface)).toEqual(['grass', 'car', 'car'])
    expect(events[1]?.point).toEqual(car.point)
    expect(events[1]?.nativeCarId).toBe(1)
    expect(events[2]?.nativeCarId).toBe(2)
  })
  it('uses the car cooldown independent of the world hit cooldown', () => {
    const tracker = new ArenaBallImpactTracker(),
      car = { ...hit, nativeCarId: 3 }
    tracker.sample([car, { ...car, point: [500, 0, 0] }], 1)
    expect(tracker.drain(1).length).toBe(1)
    tracker.sample([car], 1)
    expect(tracker.drain(1)).toEqual([])
    for (let i = 0; i < BALL_IMPACT_FX.carCooldownTicks; i++) tracker.sample([], 1)
    tracker.sample([car], 1)
    expect(tracker.drain(1).length).toBe(1)
  })
  it('accepts solver impulse on soft car hits but rejects resting or separating contacts', () => {
    const tracker = new ArenaBallImpactTracker(),
      car = {
        ...hit,
        nativeCarId: 1,
        normalDeltaSpeedUU: 0,
        approachSpeedUU: 40,
        normalImpulseBT: 1,
      }
    tracker.sample(
      [
        car,
        { ...car, nativeCarId: 2, approachSpeedUU: 0 },
        { ...car, nativeCarId: 3, normalImpulseBT: 0 },
      ],
      1,
    )
    expect(tracker.drain(1).map((e) => e.nativeCarId)).toEqual([1])
    tracker.sample([{ ...car, nativeCarId: 2 }], 1)
    expect(tracker.drain(2)).toEqual([])
  })
  it('projects in world XZ, rejecting vertical faces and above-bank fragments', () => {
    const shader = injectArenaBallMarker(
      '#include <common>\n#include <begin_vertex>',
      '#include <common>\n#include <tonemapping_fragment>',
    )
    expect(shader.vertexShader.includes('modelMatrix*vec4(transformed,1.0)')).toBe(true)
    expect(shader.fragmentShader.includes('adMarkerWorld.xz-adMarkerCenter.xz')).toBe(true)
    expect(shader.fragmentShader.includes('cross(dFdx(adMarkerWorld),dFdy(adMarkerWorld))')).toBe(
      true,
    )
    expect(
      shader.fragmentShader.includes(
        'step(adMarkerMinUp,adMarkerUp)*step(adMarkerWorld.y,adMarkerTop)',
      ),
    ).toBe(true)
  })
})
