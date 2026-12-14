import { describe, it, expect } from 'vitest'
import {
  BALL_SPEED_TRAIL as FX,
  BallSpeedTrail,
  ballSpeedKmh,
  MAX_BALL_TRAIL_POINTS,
} from './ballSpeedTrail'
const DT = 1 / 120
const testPath = (fps: number) => {
  const t = new BallSpeedTrail()
  t.advance(0, [0, 0, 0], 90, 1)
  for (let i = 1; i <= fps; i++) t.advance(1 / fps, [(i * 50) / fps, 0, 0], 90, 1)
  return t.points()
}
describe('ball speed trail', () => {
  it('uses the same uu to km/h conversion as vehicle audio', () => {
    const scale = 2.6 / 120.507
    expect(ballSpeedKmh((80 / 0.036) * scale, scale)).toBeCloseTo(80, 8)
  })
  it('starts at 80 and does not include older slow positions', () => {
    const t = new BallSpeedTrail()
    t.advance(0, [0, 0, 0], 79.9, 1)
    expect(t.points()).toEqual([])
    t.advance(DT, [1, 0, 0], 80, 1)
    expect(t.points()).toEqual([{ position: [1, 0, 0], age: 0 }])
  })
  it('preserves actual path through a bounce', () => {
    const t = new BallSpeedTrail()
    t.advance(0, [0, 2, 0], 90, 1)
    t.advance(DT, [1, 1, 0], 90, 1)
    t.advance(DT, [1, 2, 1], 90, 1)
    expect(t.points().map((p) => p.position)).toEqual([
      [1, 2, 1],
      [1, 1, 0],
      [0, 2, 0],
    ])
  })
  it('stops sampling below hysteresis threshold and fades old samples', () => {
    const t = new BallSpeedTrail()
    t.advance(0, [0, 0, 0], 80, 1)
    t.advance(DT, [1, 0, 0], 77, 1)
    t.advance(DT, [2, 0, 0], 75, 1)
    expect(t.points()[0]?.position).toEqual([1, 0, 0])
    for (let i = 0; i < 60; i++) t.advance(DT, [2, 0, 0], 0, 1)
    expect(t.points()).toEqual([])
  })
  it('never connects separate bursts', () => {
    const t = new BallSpeedTrail()
    t.advance(0, [0, 0, 0], 90, 1)
    t.advance(DT, [1, 0, 0], 90, 1)
    t.advance(DT, [2, 0, 0], 0, 1)
    t.advance(DT, [3, 0, 0], 90, 1)
    expect(t.points().map((p) => p.position)).toEqual([[3, 0, 0]])
  })
  it('clears on reset, invalid pose, teleport and frame gaps', () => {
    const t = new BallSpeedTrail()
    t.advance(0, [0, 0, 0], 90, 1)
    t.advance(DT, [1, 0, 0], 90, 1)
    t.advance(DT, [2, 0, 0], 90, 2)
    expect(t.points().length).toBe(1)
    t.advance(DT, [100, 0, 0], 90, 2)
    expect(t.points().length).toBe(1)
    t.advance(0.2, [101, 0, 0], 90, 2)
    expect(t.points().length).toBe(1)
    t.advance(DT, null, 90, 2)
    expect(t.points()).toEqual([])
  })
  it('is bounded and samples consistently across frame rates', () => {
    const a = testPath(30),
      b = testPath(120)
    expect(a.length).toBe(b.length)
    expect(a.length).toBeLessThanOrEqual(MAX_BALL_TRAIL_POINTS)
    for (let i = 0; i < a.length; i++) {
      expect(a[i]!.position[0]).toBeCloseTo(b[i]!.position[0], 6)
      expect(a[i]!.age).toBeCloseTo(b[i]!.age, 6)
    }
    expect(a.at(-1)!.age).toBeLessThan(1)
    expect(FX.lifetime).toBe(0.32)
  })
})
