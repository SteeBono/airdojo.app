import { describe, expect, it } from 'vitest'
import { ForwardFlipTracker, type ForwardFlipSample } from './forwardFlipExercise'

const ground: ForwardFlipSample = {
  forward: [0, 0, -1],
  velocity: [0, 0, 0],
  upY: 1,
  grounded: true,
  wheels: 4,
  hasJumped: false,
  isFlipping: false,
  pitch: 0,
  yaw: 0,
  roll: 0,
  boost: false,
}
const air: ForwardFlipSample = {
  ...ground,
  grounded: false,
  wheels: 0,
  hasJumped: true,
}
function land(t: ForwardFlipTracker, pose: Partial<ForwardFlipSample> = {}) {
  for (let i = 0; i < 6; i++) t.advance({ ...ground, ...pose })
}
function start(
  kind: 'speed-flip' | 'diagonal-flip',
  options: {
    velocity?: ForwardFlipSample['velocity']
    boost?: boolean
    cancel?: boolean
    late?: boolean
  } = {},
) {
  const t = new ForwardFlipTracker(kind)
  const boost = options.boost ?? true
  t.advance(ground)
  t.advance(air)
  t.advance({
    ...air,
    isFlipping: true,
    velocity: options.velocity ?? [5, 0, -10],
    pitch: -1,
    yaw: 0.5,
    boost,
  })
  if (options.late) for (let i = 0; i < 13; i++) t.advance({ ...air, isFlipping: true, boost })
  if (options.cancel ?? true) t.advance({ ...air, isFlipping: true, pitch: 1, boost })
  return t
}
describe('ForwardFlipTracker', () => {
  it('passes a speed flip with a real forward diagonal impulse, early cancel, boost and stable landing', () => {
    const t = start('speed-flip')
    land(t)
    expect(t.outcome?.reason).toBe('success')
    expect(t.outcome?.cancelMs).toBeCloseTo(1000 / 120)
  })
  it('accepts a diagonal flip on either side without a cancel or boost', () => {
    for (const x of [-10, 10]) {
      const t = start('diagonal-flip', {
        velocity: [x, 0, -10],
        boost: false,
        cancel: false,
      })
      land(t)
      expect(t.outcome?.reason).toBe('success')
      expect(t.outcome?.dodgeAngleDeg).toBeCloseTo(45)
    }
  })
  it('rejects a front flip even if the player applies a cancel input', () => {
    const t = start('speed-flip', { velocity: [0, 0, -10] })
    land(t)
    expect(t.outcome?.reason).toBe('no-diagonal')
  })
  it('rejects a late cancel', () => {
    const t = start('speed-flip', { late: true })
    land(t)
    expect(t.outcome?.reason).toBe('no-early-cancel')
  })
  it('rejects a speed flip with no boost', () => {
    const t = start('speed-flip', { boost: false })
    land(t)
    expect(t.outcome?.reason).toBe('no-boost')
  })
  it('does not pass before landing or with a reversed heading', () => {
    const t = start('speed-flip')
    expect(t.outcome).toBeNull()
    land(t, { forward: [0, 0, 1] })
    expect(t.outcome?.reason).toBe('wrong-heading')
  })
  it('does not count idle ticks and times out an unfinished attempt', () => {
    const t = new ForwardFlipTracker('speed-flip')
    for (let i = 0; i < 500; i++) t.advance(ground)
    expect(t.outcome).toBeNull()
    for (let i = 0; i < 360; i++) t.advance(air)
    expect(t.outcome?.reason).toBe('timeout')
  })
})
