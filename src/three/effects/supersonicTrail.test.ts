import { describe, it, expect } from 'vitest'
import { MAX_TRAIL_POINTS, SupersonicTrail, windSample, type TrailPair } from './supersonicTrail'
import { VEHICLE_FX as FX } from './vehicleFxState'
const dt = FX.trailSampleInterval
const pair = (x = 0, z = 0): TrailPair => [
  [x - 0.88, 0, z],
  [x + 0.88, 0, z],
]
describe('supersonic world-space trails', () => {
  it('uses the exact current rear offsets and retains the old path in a turn', () => {
    const t = new SupersonicTrail()
    for (let i = 0; i < 10; i++) t.advance(dt, pair(0, i === 0 ? 0 : -i * 0.4), true, 1)
    t.advance(dt, pair(1, -4), true, 1)
    const p = t.points()
    expect(p[0]!.pair).toEqual(pair(1, -4))
    expect(p[p.length - 1]!.pair).toEqual(pair())
  })
  it('retains the independent paths of both sides through an air roll', () => {
    const t = new SupersonicTrail()
    t.advance(dt, pair(), true, 1)
    const rolled: TrailPair = [
      [0, -0.88, -1],
      [0, 0.88, -1],
    ]
    t.advance(dt, rolled, true, 1)
    expect(t.points()[0]!.pair).toEqual(rolled)
    expect(t.points()[1]!.pair).toEqual(pair())
  })
  it('fades fixed world points on exit and expires', () => {
    const t = new SupersonicTrail()
    for (let i = 0; i < 8; i++) t.advance(dt, pair(0, -i), true, 1)
    t.advance(dt, pair(3, -9), false, 1)
    const p = t.points()
    expect(p[0]!.pair).toEqual(pair(0, -7))
    expect(p[0]!.age).toBeGreaterThan(0)
    for (let i = 0; i < MAX_TRAIL_POINTS; i++) t.advance(dt, pair(), false, 1)
    expect(t.points()).toEqual([])
  })
  it('does not bridge separate activations', () => {
    const t = new SupersonicTrail()
    t.advance(dt, pair(), true, 1)
    t.advance(dt, pair(1), false, 1)
    t.advance(dt, pair(2), true, 1)
    expect(t.points().length).toBe(1)
    expect(t.points()[0]!.pair).toEqual(pair(2))
  })
  it('clears on respawn, teleport, long frame gap and invalid pose', () => {
    const t = new SupersonicTrail()
    t.advance(dt, pair(), true, 1)
    t.advance(dt, pair(1), true, 2)
    expect(t.points().length).toBe(1)
    t.advance(dt, pair(30), true, 2)
    expect(t.points().length).toBe(1)
    t.advance(0.3, pair(31), true, 2)
    expect(t.points().length).toBe(1)
    t.advance(dt, pair(NaN), true, 2)
    expect(t.points()).toEqual([])
    t.advance(dt, pair(), true, 2)
    t.advance(dt, null, false, 2)
    expect(t.points()).toEqual([])
  })
  it('bounds history and samples consistently across frame rates', () => {
    const run = (fps: number) => {
      const t = new SupersonicTrail()
      t.advance(0, pair(), true, 1)
      for (let i = 1; i <= fps; i++) t.advance(1 / fps, pair(0, (-30 * i) / fps), true, 1)
      return t.points()
    }
    const a = run(30),
      b = run(120)
    expect(a.length).toBe(b.length)
    expect(a.length).toBeLessThanOrEqual(MAX_TRAIL_POINTS)
    for (let i = 0; i < a.length; i++) {
      expect(a[i]!.age).toBeCloseTo(b[i]!.age, 7)
      expect(a[i]!.pair[0][2]).toBeCloseTo(b[i]!.pair[0][2], 7)
    }
  })
  it('keeps wind peripheral and smoothly invisible at wraps', () => {
    for (let i = 0; i < FX.windCount; i++)
      for (let j = 0; j < 100; j++) {
        const p = windSample(i, j * 0.03)
        expect(Math.hypot(p.x, p.y)).toBeGreaterThanOrEqual(0.55999)
        expect(p.alpha).toBeLessThanOrEqual(1)
      }
    expect(windSample(0, 0).alpha).toBe(0)
    expect(windSample(0, 1 / 0.7 - 1e-6).alpha).toBeLessThan(1e-8)
  })
})
