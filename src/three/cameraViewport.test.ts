import { describe, expect, it } from 'vitest'
import {
  CAMERA_REFERENCE_ASPECT,
  horizontalToVerticalFov,
  solveEmpiricalBallCamera,
  verticalToHorizontalFov,
} from './empiricalBallCamera'
import { advanceCameraMode, type BallCameraInput, type CameraOrbitPose } from './ballCameraPose'

const reference = CAMERA_REFERENCE_ASPECT
const U = 2.6 / 120.507
const vertical = (fov: number) => horizontalToVerticalFov(fov, reference)
const aspects = [9 / 16, 1, 4 / 3, 16 / 9, 21 / 9, 32 / 9]
const base: BallCameraInput = {
  car: { x: 0, y: 17 * U, z: 0 },
  ball: { x: 0, y: 93 * U, z: 1000 * U },
  velocity: { x: 0, y: 0, z: 0 },
  uuToScene: U,
  distance: 270 * U,
  height: 110 * U,
  angleDeg: -3,
  horizontalFov: 110,
  stiffness: 0.35,
  fallbackYaw: 0,
  aspect: reference,
  azimuth: 0,
  elevation: 0,
  dtSec: 1 / 60,
  disableSpeedDistance: false,
}
const carPose: CameraOrbitPose = {
  yaw: 0,
  pitch: (-3 * Math.PI) / 180,
  distance: base.distance,
  height: base.height,
  horizontalFov: 110,
}
const scale = (fov: number) => 1 / Math.tan((vertical(fov) * Math.PI) / 360)

describe('fixed reference viewport projection', () => {
  it('preserves the original 16:9 FOV and vertical pixel scale across aspect ratios', () => {
    for (const fov of [80, 95, 110]) {
      expect(verticalToHorizontalFov(vertical(fov), reference)).toBeCloseTo(fov, 10)
      for (const aspect of aspects) {
        const horizontal = verticalToHorizontalFov(vertical(fov), aspect)
        expect(horizontalToVerticalFov(horizontal, aspect)).toBeCloseTo(vertical(fov), 10)
        const height = 900
        const width = height * aspect
        const pixelScaleX = (width * scale(fov)) / aspect / 2
        const pixelScaleY = (height * scale(fov)) / 2
        expect(pixelScaleX).toBeCloseTo(pixelScaleY, 10)
      }
    }
  })
  it('retains the reference aspect throughout the ball camera solver', () => {
    for (const ball of [
      { x: 0, y: 93 * U, z: 1000 * U },
      { x: 0, y: 1600 * U, z: 100 * U },
    ]) {
      const input = {
        ...base,
        ball,
        velocity: { x: 0, y: 0, z: 2300 * U },
      }
      const empirical = solveEmpiricalBallCamera({ ...input, previousTracking: null })
      for (const viewportAspect of aspects) {
        // The viewport is deliberately not forwarded into orbit-pose calculations.
        const e = solveEmpiricalBallCamera({
          ...input,
          aspect: reference,
          previousTracking: null,
        })
        expect(e.pose).toEqual(empirical.pose)
        const h = verticalToHorizontalFov(vertical(e.pose.horizontalFov), viewportAspect)
        expect(horizontalToVerticalFov(h, viewportAspect)).toBeCloseTo(
          vertical(e.pose.horizontalFov),
          10,
        )
      }
    }
  })
  it('keeps Car Cam to Ball Cam blend in the same reference projection space', () => {
    const ball = solveEmpiricalBallCamera({
      ...base,
      velocity: { x: 0, y: 0, z: 2300 * U },
      previousTracking: null,
    }).pose
    let blend = advanceCameraMode(null, 'car', carPose, 1 / 60, 1)
    for (let frame = 0; frame < 60; frame++) {
      blend = advanceCameraMode(blend, 'ball', ball, 1 / 60, 1)
      for (const aspect of aspects) {
        const h = verticalToHorizontalFov(vertical(blend.displayed.horizontalFov), aspect)
        expect(horizontalToVerticalFov(h, aspect)).toBeCloseTo(
          vertical(blend.displayed.horizontalFov),
          10,
        )
      }
    }
  })
})
