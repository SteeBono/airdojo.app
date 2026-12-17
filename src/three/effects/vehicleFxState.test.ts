import { describe, it, expect } from 'vitest'
import {
  WheelLandingTracker,
  activeSpeedFx,
  VEHICLE_FX,
  type LandingSample,
} from './vehicleFxState'
import { ARENA_BALL_MARKER, markerSample } from '../arena/arenaBallMarker'
const base: LandingSample = {
  position: [0, 0.367, 0],
  orientation: { quaternion: [0, 0, 0, 1] },
  linearVelocity: [0, -8, 0],
  wheelsWithContact: [false, false, false, false],
}
const ground: LandingSample = {
  ...base,
  linearVelocity: [0, 0, 0],
  wheelsWithContact: [true, true, true, true],
}
function air(t: WheelLandingTracker, epoch = 1) {
  for (let i = 0; i < 10; i++) t.sample(base, epoch)
}
describe('V3.5 marker and vehicle FX state', () => {
  it('uses a six-digit RGB trail color for Three.js materials', () => {
    expect(VEHICLE_FX.trailColor).toBe('#e6e6e6')
  })
  it('keeps the native supersonic flag authoritative and gates pause/readiness', () => {
    expect(activeSpeedFx(true, true, true)).toBe(true)
    expect(activeSpeedFx(true, true, false)).toBe(false)
    expect(activeSpeedFx(true, false, true)).toBe(false)
    expect(activeSpeedFx(false, true, true)).toBe(false)
  })
  it('rejects invalid marker samples without retaining the last position', () => {
    expect(markerSample([0, 2, 0], 2, 0)?.inner).toBe(1)
    expect(markerSample([0, NaN, 0], 2, 0)).toBe(null)
    expect(markerSample([0, 2, 0], 0, 0)).toBe(null)
    expect(markerSample([0, 2, 0], 2, NaN)).toBe(null)
  })
  it('uses height relative to the local bank and clamps high balls', () => {
    expect(markerSample([0, 6, 0], 2, 3)?.inner).toBeCloseTo(
      1 - (1 - ARENA_BALL_MARKER.groundToleranceScene) / 15,
    )
    expect(markerSample([0, 200, 0], 2, 0)?.inner).toBe(0.1)
  })
  it('emits four separate wheel events, then none for persistent contact', () => {
    const t = new WheelLandingTracker()
    air(t)
    t.sample(ground, 1)
    const events = t.drain(1)
    expect(events.map((e) => e.wheel)).toEqual([0, 1, 2, 3])
    expect(new Set(events.map((e) => e.position.join(','))).size).toBe(4)
    t.sample(ground, 1)
    expect(t.drain(1)).toEqual([])
  })
  it('preserves staggered front and rear landing within the impact window', () => {
    const t = new WheelLandingTracker()
    air(t)
    t.sample({ ...ground, wheelsWithContact: [true, true, false, false] }, 1)
    expect(t.drain(1).map((e) => e.wheel)).toEqual([0, 1])
    t.sample(ground, 1)
    expect(t.drain(1).map((e) => e.wheel)).toEqual([2, 3])
  })
  it('rejects spawn, reset and short contact glitches', () => {
    const t = new WheelLandingTracker()
    t.sample(ground, 1)
    expect(t.drain(1)).toEqual([])
    t.sample(base, 1)
    t.sample(ground, 1)
    expect(t.drain(1)).toEqual([])
    air(t)
    t.sample(ground, 2)
    expect(t.drain(2)).toEqual([])
  })
  it('rejects gentle, wall and inverted contacts', () => {
    const t = new WheelLandingTracker()
    for (let i = 0; i < 10; i++) t.sample({ ...base, linearVelocity: [0, -1, 0] }, 1)
    t.sample(ground, 1)
    expect(t.drain(1)).toEqual([])
    air(t, 2)
    t.sample({ ...ground, position: [0, 10, 0] }, 2)
    expect(t.drain(2)).toEqual([])
    air(t, 3)
    t.sample({ ...ground, orientation: { quaternion: [1, 0, 0, 0] } }, 3)
    expect(t.drain(3)).toEqual([])
  })
  it('discards queued old-generation effects', () => {
    const t = new WheelLandingTracker()
    air(t)
    t.sample(ground, 1)
    expect(t.drain(2)).toEqual([])
  })
})
