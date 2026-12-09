import { describe, expect, it } from 'vitest'
import { AIR_ROLL_SUSPENDED_HEIGHT, getAirRollCameraPose } from './airRollCameraPose'

describe('getAirRollCameraPose', () => {
  it("looks at the vehicle's suspended height, not the floor", () => {
    const pose = getAirRollCameraPose()
    expect(pose.lookAt).toEqual([0, AIR_ROLL_SUSPENDED_HEIGHT, 0])
  })

  it('stays centered on the vehicle even if the suspended height changes', () => {
    // Regression guard: the bug this fixes was a camera whose look target
    // silently drifted out of sync with the vehicle's actual position.
    // Deriving the pose from AIR_ROLL_SUSPENDED_HEIGHT (rather than a
    // hardcoded Y) means both stay in lockstep by construction — this test
    // only re-asserts that invariant, it isn't claiming any specific height.
    const pose = getAirRollCameraPose()
    expect(pose.position[1]).toBeCloseTo(AIR_ROLL_SUSPENDED_HEIGHT + 1.4)
    expect(pose.lookAt[1]).toBe(AIR_ROLL_SUSPENDED_HEIGHT)
  })

  it('is suspended well clear of the floor (ReflectiveFloor sits at y≈0)', () => {
    expect(AIR_ROLL_SUSPENDED_HEIGHT).toBeGreaterThan(1)
  })

  it('is a pure function — repeated calls return the same pose', () => {
    expect(getAirRollCameraPose()).toEqual(getAirRollCameraPose())
  })
})
