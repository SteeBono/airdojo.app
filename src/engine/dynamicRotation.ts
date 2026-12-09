import { Quaternion } from 'three'
import { PITCH_AXIS, ROLL_AXIS, YAW_AXIS } from './conventions'
import { fromQuaternion, toQuaternion } from './orientation'
import type { Orientation } from './types'

export function advanceAutoRoll(
  orientation: Orientation,
  rollRateDegPerSec: number,
  dtSec: number,
): Orientation {
  if (rollRateDegPerSec === 0 || dtSec <= 0) return orientation
  const deltaRad = (rollRateDegPerSec * dtSec * Math.PI) / 180
  const delta = new Quaternion().setFromAxisAngle(ROLL_AXIS, deltaRad)
  return fromQuaternion(toQuaternion(orientation).clone().multiply(delta))
}

export function advanceByLocalAngularVelocityDegPerSec(
  orientation: Orientation,
  pitchRateDegPerSec: number,
  yawRateDegPerSec: number,
  rollRateDegPerSec: number,
  dtSec: number,
): Orientation {
  if (
    dtSec <= 0 ||
    (pitchRateDegPerSec === 0 && yawRateDegPerSec === 0 && rollRateDegPerSec === 0)
  ) {
    return orientation
  }
  const result = toQuaternion(orientation).clone()
  const delta = new Quaternion()
  if (pitchRateDegPerSec !== 0) {
    result.multiply(
      delta.setFromAxisAngle(PITCH_AXIS, (pitchRateDegPerSec * dtSec * Math.PI) / 180),
    )
  }
  if (yawRateDegPerSec !== 0) {
    result.multiply(delta.setFromAxisAngle(YAW_AXIS, (yawRateDegPerSec * dtSec * Math.PI) / 180))
  }
  if (rollRateDegPerSec !== 0) {
    result.multiply(delta.setFromAxisAngle(ROLL_AXIS, (rollRateDegPerSec * dtSec * Math.PI) / 180))
  }
  return fromQuaternion(result)
}

export function randomRollOrientation(rand: () => number): Orientation {
  const deg = rand() * 360
  return fromQuaternion(new Quaternion().setFromAxisAngle(ROLL_AXIS, (deg * Math.PI) / 180))
}

export function computeVariableRollRate(
  baseRateDegPerSec: number,
  elapsedSec: number,
  periodSec = 6,
  depth = 0.6,
): number {
  const phase = (2 * Math.PI * elapsedSec) / periodSec
  return baseRateDegPerSec * (1 + depth * Math.sin(phase))
}
