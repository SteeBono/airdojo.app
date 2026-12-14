import { describe, it, expect } from 'vitest'
import {
  FlameTrail,
  FLAME_TRAIL,
  BOOST_NOZZLES,
  nozzleOffsets,
  type FlamePose,
} from './boostFlameTrail'
const dt = FLAME_TRAIL.sampleInterval
const pose = (
  position: FlamePose['position'] = [0, 0, 0],
  direction: FlamePose['direction'] = [0, 0, 1],
  active = true,
  velocity: FlamePose['velocity'] = [0, 0, 0],
): FlamePose => ({ position, direction, active, velocity })
describe('boost nozzle layout', () => {
  it('uses two symmetric nozzles, separated by twice the half spacing', () => {
    expect(nozzleOffsets(BOOST_NOZZLES.brixen)).toEqual([
      [-0.25, -0.05, 1.05],
      [0.25, -0.05, 1.05],
    ])
  })
  it('centers a single nozzle and respects custom height/depth', () => {
    expect(nozzleOffsets({ count: 1, height: 0.1, rearOffset: 2, halfSpacing: 0.8 })).toEqual([
      [0, 0.1, 2],
    ])
  })
  it('preserves explicit legacy single nozzle overrides', () => {
    expect(nozzleOffsets(BOOST_NOZZLES.brixen, [0.2, 0.3, 1.4])).toEqual([[0.2, 0.3, 1.4]])
  })
})
describe('world-space flame history', () => {
  it('emits from the actual nozzle and leaves a tapered jet when stationary', () => {
    const t = new FlameTrail()
    for (let i = 0; i < 20; i++) t.advance(dt, pose(), 1)
    const p = t.points()
    expect(p[0]!.position).toEqual([0, 0, 0])
    expect(p[p.length - 1]!.position[2]).toBeGreaterThan(2)
    expect(p[0]!.radius).toBeLessThan(p[7]!.radius)
  })
  it('retains the old emission direction after a 90 degree turn', () => {
    const t = new FlameTrail()
    for (let i = 0; i < 10; i++) t.advance(dt, pose(), 1)
    t.advance(dt, pose([1, 0, 0], [1, 0, 0]), 1)
    const p = t.points()
    expect(p[0]!.position).toEqual([1, 0, 0])
    expect(p[p.length - 1]!.position[0]).toBeCloseTo(0)
    expect(p[p.length - 1]!.position[2]).toBeGreaterThan(1)
  })
  it('retains vertical emissions during aerial pitch changes', () => {
    const t = new FlameTrail()
    for (let i = 0; i < 10; i++) t.advance(dt, pose([0, 0, 0], [0, 1, 0]), 1)
    t.advance(dt, pose([0, 1, 0], [0, 0, -1]), 1)
    const p = t.points()
    expect(p[p.length - 1]!.position[1]).toBeGreaterThan(1)
    expect(p[p.length - 1]!.position[2]).toBeCloseTo(0)
  })
  it('uses actual movement history for a translating vehicle', () => {
    const t = new FlameTrail()
    for (let i = 0; i < 20; i++)
      t.advance(dt, pose([0, 0, -i * 0.25], [0, 0, 1], true, [0, 0, -30]), 1)
    const p = t.points()
    expect(p[0]!.position[2]).toBeCloseTo(-4.75)
    expect(p[p.length - 1]!.position[2]).toBeGreaterThan(1)
  })
  it('does not connect independent boost bursts', () => {
    const t = new FlameTrail()
    for (let i = 0; i < 5; i++) t.advance(dt, pose(), 1)
    t.advance(dt, pose([1, 0, 0], [0, 0, 1], false), 1)
    t.advance(dt, pose([2, 0, 0]), 1)
    const p = t.points()
    expect(p[0]!.position).toEqual([2, 0, 0])
    expect(new Set(p.map((x) => x.stream)).size).toBe(2)
  })
  it('lets existing flame dissipate on release without attaching it to the car', () => {
    const t = new FlameTrail()
    for (let i = 0; i < 8; i++) t.advance(dt, pose(), 1)
    t.advance(dt, pose([5, 0, 0], [0, 0, 1], false), 1)
    expect(t.points()[0]!.position[0]).toBe(0)
    for (let i = 0; i < Math.ceil(FLAME_TRAIL.lifetime / dt) + 1; i++)
      t.advance(dt, pose([5, 0, 0], [0, 0, 1], false), 1)
    expect(t.points()).toEqual([])
  })
  it('clears immediately on respawn epoch change', () => {
    const t = new FlameTrail()
    for (let i = 0; i < 10; i++) t.advance(dt, pose(), 1)
    t.advance(dt, pose([0.2, 0, 0], [0, 0, 1], false), 2)
    expect(t.points()).toEqual([])
  })
  it('does not connect a teleport or a suspended tab to old flame', () => {
    const t = new FlameTrail()
    for (let i = 0; i < 10; i++) t.advance(dt, pose(), 1)
    t.advance(dt, pose([20, 0, 0]), 1)
    expect(t.points().length).toBe(1)
    t.advance(0.5, pose([21, 0, 0]), 1)
    expect(t.points().length).toBe(1)
    expect(t.points()[0]!.position).toEqual([21, 0, 0])
  })
  it('rejects invalid telemetry', () => {
    const t = new FlameTrail()
    t.advance(dt, pose(), 1)
    t.advance(dt, pose([NaN, 0, 0]), 1)
    expect(t.points()).toEqual([])
    t.advance(dt, pose([0, 0, 0], [0, 0, 0]), 1)
    expect(t.points()).toEqual([])
    t.advance(dt, pose(), 1)
    t.advance(dt, null, 1)
    expect(t.points()).toEqual([])
  })
  it('is frame-rate independent for linear motion and fixed sample interval', () => {
    const run = (fps: number) => {
      const t = new FlameTrail()
      t.advance(0, pose(), 1)
      for (let i = 1; i <= fps; i++)
        t.advance(1 / fps, pose([0, 0, (-20 * i) / fps], [0, 0, 1], true, [0, 0, -20]), 1)
      return t.points()
    }
    const a = run(30),
      b = run(120)
    expect(a.length).toBe(b.length)
    for (let i = 0; i < a.length; i++) {
      expect(a[i]!.age).toBeCloseTo(b[i]!.age, 5)
      expect(a[i]!.position[2]).toBeCloseTo(b[i]!.position[2], 5)
    }
  })
  it('keeps bounded history under continuous boost', () => {
    const t = new FlameTrail()
    for (let i = 0; i < 10000; i++) t.advance(dt, pose(), 1)
    expect(t.points().length).toBeLessThanOrEqual(Math.ceil(FLAME_TRAIL.lifetime / dt) + 2)
  })
})
