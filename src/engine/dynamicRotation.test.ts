import { Quaternion } from 'three'
import { describe, expect, it } from 'vitest'
import { PITCH_AXIS, ROLL_AXIS, YAW_AXIS } from './conventions'
import {
  advanceAutoRoll,
  advanceByLocalAngularVelocityDegPerSec,
  computeVariableRollRate,
  randomRollOrientation,
} from './dynamicRotation'
import { getLocalAxes, IDENTITY_ORIENTATION } from './orientation'

describe('advanceAutoRoll', () => {
  it('leaves the orientation unchanged at zero rate', () => {
    expect(advanceAutoRoll(IDENTITY_ORIENTATION, 0, 1)).toBe(IDENTITY_ORIENTATION)
  })

  it('leaves the orientation unchanged for a non-positive dt', () => {
    expect(advanceAutoRoll(IDENTITY_ORIENTATION, 45, 0)).toBe(IDENTITY_ORIENTATION)
  })

  it('one second at 90°/s matches a single direct 90° roll', () => {
    const result = advanceAutoRoll(IDENTITY_ORIENTATION, 90, 1)
    const expectedQuaternion = new Quaternion().setFromAxisAngle(ROLL_AXIS, Math.PI / 2)
    expect(result.quaternion[0]).toBeCloseTo(expectedQuaternion.x)
    expect(result.quaternion[1]).toBeCloseTo(expectedQuaternion.y)
    expect(result.quaternion[2]).toBeCloseTo(expectedQuaternion.z)
    expect(result.quaternion[3]).toBeCloseTo(expectedQuaternion.w)
  })

  it('compounds intrinsically: two 45° steps from identity match one 90° step', () => {
    const stepped = advanceAutoRoll(advanceAutoRoll(IDENTITY_ORIENTATION, 45, 1), 45, 1)
    const direct = advanceAutoRoll(IDENTITY_ORIENTATION, 90, 1)
    expect(stepped.quaternion[0]).toBeCloseTo(direct.quaternion[0])
    expect(stepped.quaternion[1]).toBeCloseTo(direct.quaternion[1])
    expect(stepped.quaternion[2]).toBeCloseTo(direct.quaternion[2])
    expect(stepped.quaternion[3]).toBeCloseTo(direct.quaternion[3])
  })

  it('a 90° roll leaves local-up pointing along world-right (barrel roll, not a yaw/pitch drift)', () => {
    const result = advanceAutoRoll(IDENTITY_ORIENTATION, 90, 1)
    const { up, forward } = getLocalAxes(result)
    // Forward is unchanged by a roll about the forward axis itself.
    expect(forward.x).toBeCloseTo(0)
    expect(forward.y).toBeCloseTo(0)
    expect(forward.z).toBeCloseTo(-1)
    expect(up.x).toBeCloseTo(1)
    expect(up.y).toBeCloseTo(0)
  })
})

describe('advanceByLocalAngularVelocityDegPerSec', () => {
  it('leaves the orientation unchanged when all rates are zero', () => {
    expect(advanceByLocalAngularVelocityDegPerSec(IDENTITY_ORIENTATION, 0, 0, 0, 1)).toBe(
      IDENTITY_ORIENTATION,
    )
  })

  it('leaves the orientation unchanged for a non-positive dt', () => {
    expect(advanceByLocalAngularVelocityDegPerSec(IDENTITY_ORIENTATION, 90, 90, 90, 0)).toBe(
      IDENTITY_ORIENTATION,
    )
  })

  it('pitch-only one second at 90°/s matches a single direct 90° pitch', () => {
    const result = advanceByLocalAngularVelocityDegPerSec(IDENTITY_ORIENTATION, 90, 0, 0, 1)
    const expectedQuaternion = new Quaternion().setFromAxisAngle(PITCH_AXIS, Math.PI / 2)
    expect(result.quaternion[0]).toBeCloseTo(expectedQuaternion.x)
    expect(result.quaternion[1]).toBeCloseTo(expectedQuaternion.y)
    expect(result.quaternion[2]).toBeCloseTo(expectedQuaternion.z)
    expect(result.quaternion[3]).toBeCloseTo(expectedQuaternion.w)
  })

  it('yaw-only one second at 90°/s matches a single direct 90° yaw', () => {
    const result = advanceByLocalAngularVelocityDegPerSec(IDENTITY_ORIENTATION, 0, 90, 0, 1)
    const expectedQuaternion = new Quaternion().setFromAxisAngle(YAW_AXIS, Math.PI / 2)
    expect(result.quaternion[0]).toBeCloseTo(expectedQuaternion.x)
    expect(result.quaternion[1]).toBeCloseTo(expectedQuaternion.y)
    expect(result.quaternion[2]).toBeCloseTo(expectedQuaternion.z)
    expect(result.quaternion[3]).toBeCloseTo(expectedQuaternion.w)
  })

  it('roll-only one second at 90°/s matches advanceAutoRoll', () => {
    const result = advanceByLocalAngularVelocityDegPerSec(IDENTITY_ORIENTATION, 0, 0, 90, 1)
    const expected = advanceAutoRoll(IDENTITY_ORIENTATION, 90, 1)
    expect(result.quaternion[0]).toBeCloseTo(expected.quaternion[0])
    expect(result.quaternion[1]).toBeCloseTo(expected.quaternion[1])
    expect(result.quaternion[2]).toBeCloseTo(expected.quaternion[2])
    expect(result.quaternion[3]).toBeCloseTo(expected.quaternion[3])
  })

  it('compounds frame over frame: two 45°/s half-second pitch steps match one 45°/s one-second step', () => {
    const stepped = advanceByLocalAngularVelocityDegPerSec(
      advanceByLocalAngularVelocityDegPerSec(IDENTITY_ORIENTATION, 45, 0, 0, 0.5),
      45,
      0,
      0,
      0.5,
    )
    const direct = advanceByLocalAngularVelocityDegPerSec(IDENTITY_ORIENTATION, 45, 0, 0, 1)
    expect(stepped.quaternion[0]).toBeCloseTo(direct.quaternion[0])
    expect(stepped.quaternion[1]).toBeCloseTo(direct.quaternion[1])
    expect(stepped.quaternion[2]).toBeCloseTo(direct.quaternion[2])
    expect(stepped.quaternion[3]).toBeCloseTo(direct.quaternion[3])
  })
})

describe('randomRollOrientation', () => {
  it('maps rand()=0 to identity and rand()=0.25 to a 90° roll', () => {
    // Compared component-wise (not `toEqual`) because the rotation math can legitimately
    // produce a signed zero (-0) for a zero-angle roll; -0 and +0 represent the same
    // rotation, but `toEqual` treats them as unequal.
    const identity = randomRollOrientation(() => 0)
    expect(identity.quaternion[0]).toBeCloseTo(IDENTITY_ORIENTATION.quaternion[0])
    expect(identity.quaternion[1]).toBeCloseTo(IDENTITY_ORIENTATION.quaternion[1])
    expect(identity.quaternion[2]).toBeCloseTo(IDENTITY_ORIENTATION.quaternion[2])
    expect(identity.quaternion[3]).toBeCloseTo(IDENTITY_ORIENTATION.quaternion[3])
    const quarter = randomRollOrientation(() => 0.25)
    const expectedQuaternion = new Quaternion().setFromAxisAngle(ROLL_AXIS, Math.PI / 2)
    expect(quarter.quaternion[0]).toBeCloseTo(expectedQuaternion.x)
    expect(quarter.quaternion[3]).toBeCloseTo(expectedQuaternion.w)
  })
})

describe('computeVariableRollRate', () => {
  it('returns exactly the base rate at the start of each period (sin(0)=0)', () => {
    expect(computeVariableRollRate(20, 0, 6, 0.6)).toBeCloseTo(20)
    expect(computeVariableRollRate(20, 6, 6, 0.6)).toBeCloseTo(20)
  })

  it('peaks at baseRate * (1 + depth) a quarter-period in', () => {
    expect(computeVariableRollRate(20, 1.5, 6, 0.6)).toBeCloseTo(20 * 1.6)
  })

  it('troughs at baseRate * (1 - depth) three-quarters-period in', () => {
    expect(computeVariableRollRate(20, 4.5, 6, 0.6)).toBeCloseTo(20 * 0.4)
  })

  it("preserves a negative base rate's sign throughout the oscillation", () => {
    expect(computeVariableRollRate(-20, 0, 6, 0.6)).toBeCloseTo(-20)
  })
})
