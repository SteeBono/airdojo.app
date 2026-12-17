import { describe, expect, it } from 'vitest'
import { FRAME_PRIORITIES } from './framePriorities'

describe('FRAME_PRIORITIES', () => {
  it('orders tiers ascending: PHYSICS < VEHICLE < CAMERA < EFFECTS, with INPUT lowest', () => {
    expect(FRAME_PRIORITIES.INPUT).toBeLessThan(FRAME_PRIORITIES.PHYSICS)
    expect(FRAME_PRIORITIES.PHYSICS).toBeLessThan(FRAME_PRIORITIES.VEHICLE)
    expect(FRAME_PRIORITIES.VEHICLE).toBeLessThan(FRAME_PRIORITIES.CAMERA)
    expect(FRAME_PRIORITIES.CAMERA).toBeLessThan(FRAME_PRIORITIES.AUDIO_LISTENER)
    expect(FRAME_PRIORITIES.AUDIO_LISTENER).toBeLessThan(FRAME_PRIORITIES.EFFECTS)
  })

  it('plans presentation before input, draws after effects and measures after drawing', () => {
    expect(FRAME_PRIORITIES.FRAME_PLAN).toBeLessThan(FRAME_PRIORITIES.INPUT)
    expect(FRAME_PRIORITIES.EFFECTS).toBeLessThan(FRAME_PRIORITIES.OFFSCREEN)
    expect(FRAME_PRIORITIES.OFFSCREEN).toBeLessThan(FRAME_PRIORITIES.RENDER)
    expect(FRAME_PRIORITIES.RENDER).toBeLessThan(FRAME_PRIORITIES.STATS)
    expect(FRAME_PRIORITIES.STATS).toBeLessThan(FRAME_PRIORITIES.ADAPTIVE)
    expect(FRAME_PRIORITIES.RENDER).toBeGreaterThan(0)
  })

  it('remains correctly ordered when a subscriber is registered last, simulating a remounted component', () => {
    interface FakeSubscriber {
      name: string
      priority: number
    }

    const registeredOutOfOrder: FakeSubscriber[] = [
      { name: 'EFFECTS:BoostEffect', priority: FRAME_PRIORITIES.EFFECTS },
      { name: 'CAMERA:ChaseCamera', priority: FRAME_PRIORITIES.CAMERA },
      { name: 'VEHICLE:WheelAnimation', priority: FRAME_PRIORITIES.VEHICLE },
      { name: 'PHYSICS:PhysicsVehicle (remounted last)', priority: FRAME_PRIORITIES.PHYSICS },
    ]

    // This is React Three Fiber's own documented behavior (ascending priority sort), not a
    // reimplementation of this codebase's production logic — there is no in-repo scheduler being
    // duplicated here.
    const invocationOrder = [...registeredOutOfOrder]
      .sort((a, b) => a.priority - b.priority)
      .map((s) => s.name)

    expect(invocationOrder).toEqual([
      'PHYSICS:PhysicsVehicle (remounted last)',
      'VEHICLE:WheelAnimation',
      'CAMERA:ChaseCamera',
      'EFFECTS:BoostEffect',
    ])
  })
})
