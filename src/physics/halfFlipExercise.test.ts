import { describe, expect, it } from 'vitest'
import { HalfFlipTracker, type HalfFlipSample, HALF_FLIP_TIMEOUT_TICKS } from './halfFlipExercise'
import fixture from './__fixtures__/half-flip.json'
import scenario from './__scenarios__/half-flip.json'

const ground: HalfFlipSample = {
  forward: [0, 0, -1],
  upY: 1,
  grounded: true,
  wheels: 4,
  hasJumped: false,
  isFlipping: false,
  pitch: 0,
  roll: 0,
}
const air: HalfFlipSample = {
  ...ground,
  grounded: false,
  wheels: 0,
  hasJumped: true,
}
function start(cancel = true, pitch = 1) {
  const t = new HalfFlipTracker()
  t.advance(ground)
  t.advance(air)
  t.advance({ ...air, isFlipping: true, pitch })
  t.advance({
    ...air,
    isFlipping: true,
    pitch: cancel ? -1 : 0,
  })
  return t
}
function land(t: HalfFlipTracker, forward: HalfFlipSample['forward'] = [0, 0, 1]) {
  for (let i = 0; i < 6; i++) t.advance({ ...ground, forward })
}

describe('HalfFlipTracker', () => {
  it('passes a stable reversed landing after backward dodge and cancel', () => {
    const t = start()
    land(t)
    expect(t.outcome?.reason).toBe('success')
  })
  it('rejects a standard backflip without cancel', () => {
    const t = start(false)
    land(t)
    expect(t.outcome?.reason).toBe('no-cancel')
  })
  it('rejects a forward dodge', () => {
    const t = start(true, -1)
    land(t)
    expect(t.outcome?.reason).toBe('no-backflip')
  })
  it('rejects landing in the original direction', () => {
    const t = start()
    land(t, ground.forward)
    expect(t.outcome?.reason).toBe('wrong-heading')
  })
  it('does not count an idle car and times out an airborne attempt', () => {
    const t = new HalfFlipTracker()
    for (let i = 0; i < 500; i++) t.advance(ground)
    expect(t.outcome).toBeNull()
    for (let i = 0; i < HALF_FLIP_TIMEOUT_TICKS; i++) t.advance(air)
    expect(t.outcome?.reason).toBe('timeout')
  })
  it('does not pass the existing incomplete golden fixture', () => {
    const t = new HalfFlipTracker()
    for (const sample of fixture.ticks) {
      const c = scenario.controlSequence.filter((x) => x.fromTick <= sample.tick).at(-1)!
      t.advance({
        forward: [sample.rotForward[0]!, sample.rotForward[2]!, -sample.rotForward[1]!],
        upY: sample.rotUp[2]!,
        grounded: sample.isOnGround,
        wheels: sample.wheelsWithContact.filter(Boolean).length,
        hasJumped: sample.hasJumped,
        isFlipping: sample.isFlipping,
        pitch: c.pitch,
        roll: c.roll,
      })
    }
    expect(t.outcome).toBeNull()
    expect(t.phase).toBe('recovery')
  })
})
