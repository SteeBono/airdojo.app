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

  it('never uses a priority >= 1, so React Three Fiber never disables its own automatic render step', () => {
    for (const value of Object.values(FRAME_PRIORITIES)) {
      expect(value).toBeLessThanOrEqual(0)
    }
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
