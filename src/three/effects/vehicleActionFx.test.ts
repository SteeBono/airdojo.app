import { describe, it, expect } from 'vitest'
import { ACTION_FX, VehicleActionTracker, type ActionSample } from './vehicleActionFx'
const air: ActionSample = {
  position: [0, 0.8, 0],
  orientation: { quaternion: [0, 0, 0, 1] },
  linearVelocity: [0, -4, -20],
  wheelsWithContact: [false, false, false, false],
  hasDoubleJumped: false,
  hasFlipped: false,
  isFlipping: false,
}
const ground: ActionSample = {
  ...air,
  position: [0, 0.37, 0],
  linearVelocity: [0, 0, -20],
  wheelsWithContact: [true, true, true, true],
}
const flip: ActionSample = { ...air, hasFlipped: true, isFlipping: true }
function prepare(t: VehicleActionTracker, epoch = 1) {
  for (let i = 0; i < 8; i++) t.sample(air, epoch)
}
describe('V3.6 action FX', () => {
  it('emits only once on a double jump rising edge', () => {
    const t = new VehicleActionTracker()
    prepare(t)
    t.sample({ ...air, hasDoubleJumped: true }, 1)
    t.sample({ ...air, hasDoubleJumped: true }, 1)
    expect(t.drain(1)).toEqual([{ kind: 'doubleJump', position: [0, 0.8 - 0.43, 0] }])
    expect(t.drain(1)).toEqual([])
  })
  it('does not emit smoke on a dodge', () => {
    const t = new VehicleActionTracker()
    prepare(t)
    t.sample(flip, 1)
    expect(t.drain(1)).toEqual([])
  })
  it('emits one skid when a near-ground dodge contacts the floor', () => {
    const t = new VehicleActionTracker()
    prepare(t)
    t.sample(flip, 1)
    t.sample({ ...ground, hasFlipped: true, isFlipping: true }, 1)
    t.sample(ground, 1)
    const events = t.drain(1)
    expect(events.length).toBe(1)
    expect(events[0]?.kind).toBe('waveDash')
    expect(ACTION_FX.skidLifetime).toBe(0.5)
  })
  it('accepts a dodge on the first landing tick', () => {
    const t = new VehicleActionTracker()
    prepare(t)
    t.sample({ ...ground, hasFlipped: true }, 1)
    expect(t.drain(1).length).toBe(1)
  })
  it('accepts a lateral dodge after either pair of side wheels has been touching for more than 3 ticks', () => {
    for (const wheels of [
      [true, false, true, false],
      [false, true, false, true],
    ] as const) {
      const t = new VehicleActionTracker()
      prepare(t)
      const side: ActionSample = { ...ground, wheelsWithContact: wheels }
      for (let i = 0; i < 8; i++) t.sample(side, 1)
      t.sample({ ...side, hasFlipped: true, isFlipping: true }, 1)
      t.sample(ground, 1)
      expect(t.drain(1).map((e) => e.kind)).toEqual(['waveDash'])
    }
  })
  it('accepts front and rear axle contact before dodge', () => {
    for (const wheels of [
      [true, true, false, false],
      [false, false, true, true],
    ] as const) {
      const t = new VehicleActionTracker()
      prepare(t)
      const axle: ActionSample = { ...ground, wheelsWithContact: wheels }
      for (let i = 0; i < 8; i++) t.sample(axle, 1)
      t.sample({ ...axle, hasFlipped: true, isFlipping: true }, 1)
      expect(t.drain(1).map((e) => e.kind)).toEqual(['waveDash'])
    }
  })
  it('rejects a late aerial flip landing', () => {
    const t = new VehicleActionTracker()
    prepare(t)
    t.sample(flip, 1)
    for (let i = 0; i < 30; i++) t.sample(flip, 1)
    t.sample(ground, 1)
    expect(t.drain(1)).toEqual([])
  })
  it('rejects normal landings and rolling ground dodges', () => {
    const t = new VehicleActionTracker()
    prepare(t)
    t.sample(ground, 1)
    for (let i = 0; i < 10; i++) t.sample(ground, 1)
    t.sample({ ...ground, hasFlipped: true }, 1)
    expect(t.drain(1)).toEqual([])
  })
  it('rejects wall or high contacts', () => {
    const t = new VehicleActionTracker()
    prepare(t)
    t.sample(flip, 1)
    t.sample({ ...ground, position: [0, 8, 0], hasFlipped: true }, 1)
    expect(t.drain(1)).toEqual([])
  })
  it('rejects slow landings', () => {
    const t = new VehicleActionTracker()
    prepare(t)
    t.sample(flip, 1)
    t.sample({ ...ground, linearVelocity: [0, 0, 0] }, 1)
    expect(t.drain(1)).toEqual([])
  })
  it('clears events and previous state on respawn', () => {
    const t = new VehicleActionTracker()
    prepare(t)
    t.sample({ ...air, hasDoubleJumped: true }, 1)
    expect(t.drain(2)).toEqual([])
    t.sample({ ...air, hasDoubleJumped: true }, 2)
    expect(t.drain(2)).toEqual([])
  })
  it('handles two independent jump sequences', () => {
    const t = new VehicleActionTracker()
    prepare(t)
    t.sample({ ...air, hasDoubleJumped: true }, 1)
    t.sample(ground, 1)
    prepare(t)
    t.sample({ ...air, hasDoubleJumped: true }, 1)
    expect(t.drain(1).map((e) => e.kind)).toEqual(['doubleJump', 'doubleJump'])
  })
})
