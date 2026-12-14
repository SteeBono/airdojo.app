import { describe, expect, it } from 'vitest'
import {
  advanceCameraMode,
  cameraTransitionDuration,
  cameraTransitionCurve,
  type CameraOrbitPose,
} from './ballCameraPose'

const DEG = Math.PI / 180
const U = 2.6 / 120.507
const carPose: CameraOrbitPose = {
  yaw: 0,
  pitch: -3 * DEG,
  distance: 270 * U,
  height: 100 * U,
  horizontalFov: 110,
}

describe('camera mode transitions', () => {
  it('uses a finite mode transition with an immediate cut at speed 2', () => {
    expect(cameraTransitionDuration(1)).toBe(0.5)
    expect(cameraTransitionDuration(2)).toBe(0)
    const start = advanceCameraMode(null, 'car', carPose, 0, 1)
    const target = { ...carPose, yaw: Math.PI, horizontalFov: 120 }
    const switching = advanceCameraMode(start, 'ball', target, 1 / 60, 1)
    expect(Math.abs(switching.displayed.yaw)).toBeGreaterThan(0)
    const half = advanceCameraMode(switching, 'ball', target, 0.25, 1)
    const progress = 1 - cameraTransitionCurve(half.elapsed / half.duration).remaining
    expect(Math.abs(half.displayed.yaw)).toBeCloseTo(Math.PI * progress)
    expect(half.displayed.distance).toBeCloseTo(carPose.distance)
    expect(half.displayed.horizontalFov).toBeCloseTo(
      carPose.horizontalFov + (120 - carPose.horizontalFov) * progress,
    )
    const finish = advanceCameraMode(half, 'ball', target, 0.25, 1)
    expect(finish.displayed).toEqual(target)
    expect(finish.offset).toBe(null)
    expect(advanceCameraMode(start, 'ball', target, 0, 2).displayed).toEqual(target)
  })
  it('continues tracking a moving target during transition and supports reversal', () => {
    const start = advanceCameraMode(null, 'car', carPose, 0, 1)
    const target = { ...carPose, yaw: Math.PI / 2 }
    const switching = advanceCameraMode(start, 'ball', target, 0, 1)
    const moving = { ...target, yaw: Math.PI / 2 + 0.2 }
    const halfway = advanceCameraMode(switching, 'ball', moving, 0.25, 1)
    expect(halfway.displayed.yaw).toBeCloseTo(
      (Math.PI / 2) * (1 - cameraTransitionCurve(0.5).remaining) + 0.2,
    )
    const reversed = advanceCameraMode(halfway, 'car', carPose, 0, 1)
    expect(reversed.displayed.yaw).toBeCloseTo(halfway.displayed.yaw)
    expect(advanceCameraMode(reversed, 'car', carPose, 0.5, 1).displayed).toEqual(carPose)
  })
  it('uses shortest angular path across the yaw wrap', () => {
    const from = { ...carPose, yaw: 179 * DEG }
    const to = { ...carPose, yaw: -179 * DEG }
    const start = advanceCameraMode(null, 'car', from, 0, 1)
    const switching = advanceCameraMode(start, 'ball', to, 0, 1)
    const middle = advanceCameraMode(switching, 'ball', to, 0.25, 1).displayed.yaw
    expect(Math.abs(middle)).toBeGreaterThan(179 * DEG)
  })
})
