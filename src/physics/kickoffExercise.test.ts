import { describe, expect, it } from 'vitest'
import { KickoffTracker, type KickoffSample } from './kickoffExercise'
const idle: KickoffSample = {
  carPosition: [0, 17, 3500],
  carVelocity: [0, 0, 0],
  ballPosition: [0, 93, 0],
  ballVelocity: [0, 0, 0],
  ballRadius: 91.25,
  throttle: 0,
  boostPressed: false,
  jump: false,
  boostRemaining: 33.3333,
}
const moving: KickoffSample = {
  ...idle,
  carVelocity: [0, 0, -1000],
  throttle: 1,
}
const nearby: KickoffSample = { ...moving, carPosition: [0, 17, 150] }
describe('KickoffTracker', () => {
  it('starts on motion with input and measures at 120 Hz', () => {
    const t = new KickoffTracker()
    for (let i = 0; i < 500; i++) t.advance(idle)
    t.advance({ ...idle, throttle: 1 })
    expect(t.elapsedTicks).toBe(0)
    for (let i = 0; i < 239; i++) t.advance(moving)
    const result = t.advance({ ...nearby, ballVelocity: [0, 0, -1800] })
    expect(result?.reason).toBe('touch-estimated')
    expect(result?.elapsedSec).toBe(2)
    expect(result?.contactSpeedUU).toBe(1000)
    expect(result?.ballSpeedUU).toBe(1800)
    expect(t.advance(moving)).toBe(result)
  })
  it('ignores a floor bounce, proximity alone and a distant ball impulse', () => {
    const t = new KickoffTracker()
    t.advance(moving)
    expect(t.advance({ ...nearby, ballVelocity: [0, 40, 0] })).toBeNull()
    expect(t.advance(nearby)).toBeNull()
    expect(t.advance({ ...moving, ballVelocity: [0, 0, -500] })).toBeNull()
  })
  it('times out at 5 simulation seconds without a touch', () => {
    const t = new KickoffTracker()
    for (let i = 0; i < 600; i++) t.advance(moving)
    expect(t.outcome?.reason).toBe('timeout')
    expect(t.outcome?.elapsedSec).toBe(5)
  })
})
