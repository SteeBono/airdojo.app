import { describe, expect, it } from 'vitest'
import {
  advanceCameraMode, ballTrackingPitch, cameraTransitionDuration, resolveBallYaw,
  solveBallCamera, type BallCameraInput, type CameraOrbitPose, type BallCameraTrackingState,
} from './ballCameraPose'

const DEG = Math.PI / 180
const U = 2.6 / 120.507
const baseline: BallCameraInput = {
  car: { x: 0, y: 17 * U, z: 0 }, ball: { x: 0, y: 92 * U, z: 1000 * U },
  velocity: { x: 0, y: 0, z: 0 }, uuToScene: U,
  distance: 270 * U, height: 100 * U, angleDeg: -3, horizontalFov: 110,
  stiffness: 0.4, previousTracking: null, fallbackYaw: Math.PI, aspect: 16 / 9,
  azimuth: 0, elevation: 0, dtSec: 1 / 60, disableSpeedDistance: false,
}
const pose = (overrides: Partial<BallCameraInput> = {}) => solveBallCamera({ ...baseline, ...overrides }).pose
const carPose: CameraOrbitPose = { yaw: 0, pitch: -3 * DEG, distance: 270 * U, height: 100 * U, horizontalFov: 110 }

describe('Ball Cam V4 mathematical model (not measured RL fixtures)', () => {
  it('keeps the configured ground-ball angle, distance and height', () => {
    expect(pose()).toEqual(carPose)
  })
  it('retains the V3 upward curve and bounds the automatic downward curve', () => {
    expect(ballTrackingPitch(22 * DEG, -3 * DEG)).toBeCloseTo(-3 * DEG, 12)
    expect(ballTrackingPitch(44 * DEG, -3 * DEG)).toBeCloseTo(35.2 * DEG, 12)
    expect(ballTrackingPitch(90 * DEG, -3 * DEG)).toBeCloseTo(72 * DEG, 12)
    expect(ballTrackingPitch(-90 * DEG, -3 * DEG)).toBeCloseTo(-30 * DEG, 12)
    for (const sign of [-1, 1]) {
      for (const boundary of [22, 44]) {
        expect(Math.abs(ballTrackingPitch(sign * (boundary + 0.001) * DEG, -3 * DEG) -
          ballTrackingPitch(sign * (boundary - 0.001) * DEG, -3 * DEG))).toBeLessThan(0.001)
      }
    }
  })
  it('initializes directly toward a side or rear ball', () => {
    expect(pose({ ball: { x: 1000 * U, y: 92 * U, z: 0 } }).yaw).toBeCloseTo(Math.PI / 2)
    expect(pose({ ball: { x: 0, y: 92 * U, z: -1000 * U } }).yaw).toBeCloseTo(Math.PI)
  })
  it('holds yaw for a vertical ball above or below with hysteresis', () => {
    const prior: BallCameraTrackingState = { yaw: 1.2, yawLocked: false, pitch: 0 }
    for (const dy of [-800, 800]) {
      const lock = resolveBallYaw(0, 0, dy * U, prior, 0, U, 1 / 60)
      expect(lock).toEqual({ yaw: 1.2, yawLocked: true })
      const jitter = resolveBallYaw(200 * U, 0, dy * U, { ...prior, ...lock }, 0, U, 1 / 60)
      expect(jitter).toEqual(lock)
      const exit = resolveBallYaw(300 * U, 0, dy * U, { ...prior, ...lock }, 0, U, 1 / 60)
      expect(exit.yawLocked).toBe(false)
      expect(Math.abs(exit.yaw - prior.yaw)).toBeLessThan(7.001 * DEG)
    }
    expect(resolveBallYaw(0, 0, 0, null, 0.7, U, 1 / 60).yaw).toBe(0.7)
  })
  it('does not snap when a below-car ball exits the vertical cone at 30, 60 or 144 fps', () => {
    for (const fps of [30, 60, 144]) {
      let previousTracking: BallCameraTrackingState | null = null
      const car = { x: 0, y: 900 * U, z: 0 }
      for (let frame = 0; frame <= fps * 3; frame++) {
        const offset = Math.max(-1000, 1000 - 2000 * frame / fps)
        const result = solveBallCamera({ ...baseline, car,
          ball: { x: 0, y: 92 * U, z: offset * U }, previousTracking, dtSec: 1 / fps })
        if (previousTracking) {
          const change = result.tracking.yaw - previousTracking.yaw
          expect(Math.abs(Math.atan2(Math.sin(change), Math.cos(change)))).toBeLessThan(420 * DEG / fps + 1e-8)
          expect(Math.abs(result.tracking.pitch - previousTracking.pitch)).toBeLessThan(150 * DEG / fps + 1e-8)
        }
        expect(result.pose.pitch).toBeGreaterThanOrEqual(-30 * DEG - 1e-8)
        previousTracking = result.tracking
      }
      expect(Math.abs(previousTracking!.yaw)).toBeCloseTo(Math.PI, 3)
    }
  })
  it('holds the car in the vertical view cone when the ball is far below', () => {
    const p = pose({ car: { x: 0, y: 900 * U, z: 0 }, ball: { x: 0, y: 92 * U, z: 0 } })
    const carElevation = Math.atan2(-p.height, p.distance)
    const halfVertical = Math.atan(Math.tan(p.horizontalFov * DEG / 2) / baseline.aspect)
    expect(p.pitch).toBeGreaterThanOrEqual(-30 * DEG)
    expect(Math.abs(carElevation - p.pitch)).toBeLessThan(halfVertical - 6 * DEG + 1e-8)
  })
  it('keeps both vertical centers in view when feasible, and favors a high ball when not', () => {
    for (const z of [0, 500, 1000]) {
      const high = pose({ ball: { x: 0, y: 1000 * U, z: z * U }, fallbackYaw: 0 })
      const halfVertical = Math.atan(Math.tan(high.horizontalFov * DEG / 2) / baseline.aspect)
      const ballElevation = Math.atan2(983 * U - high.height, high.distance + z * U)
      expect(Math.abs(high.pitch - ballElevation)).toBeLessThan(halfVertical - 6 * DEG + 1e-8)
      const carElevation = Math.atan2(-high.height, high.distance)
      if (Math.abs(ballElevation - carElevation) <= 2 * (halfVertical - 6 * DEG)) {
        expect(Math.abs(high.pitch - carElevation)).toBeLessThan(halfVertical - 6 * DEG + 1e-8)
      }
    }
  })
  it('uses a signed distance offset and respects stiffness and diagnostics', () => {
    const forward = { x: 0, y: 0, z: 2300 * U }
    const reverse = { x: 0, y: 0, z: -2300 * U }
    expect(pose({ velocity: forward }).distance / U).toBeCloseTo(338.82)
    expect(pose({ velocity: reverse }).distance / U).toBeCloseTo(201.18)
    expect(pose({ velocity: forward, stiffness: 1 }).distance / U).toBeCloseTo(270)
    expect(pose({ velocity: forward, disableSpeedDistance: true }).distance / U).toBeCloseTo(270)
    expect(pose({ velocity: forward }).horizontalFov).toBeCloseTo(120)
  })
  it('keeps manual swivel and protects the floor', () => {
    const p = pose({ azimuth: Math.PI / 2, elevation: -Math.PI / 6 })
    expect(p.yaw).toBeCloseTo(-Math.PI / 2)
    expect(p.height + baseline.car.y).toBeCloseTo(10 * U)
    expect(p.distance / U).toBeCloseTo(270 * Math.cos(Math.PI / 6))
  })
  it('uses a finite mode transition with an immediate cut at speed 2', () => {
    expect(cameraTransitionDuration(1)).toBe(0.5)
    expect(cameraTransitionDuration(2)).toBe(0)
    const start = advanceCameraMode(null, 'car', carPose, 0, 1)
    const target = { ...carPose, yaw: Math.PI, horizontalFov: 120 }
    const switching = advanceCameraMode(start, 'ball', target, 1 / 60, 1)
    expect(switching.displayed.yaw).toBeCloseTo(0)
    const half = advanceCameraMode(switching, 'ball', target, 0.25, 1)
    expect(Math.abs(half.displayed.yaw)).toBeCloseTo(Math.PI / 2)
    expect(half.displayed.distance).toBeCloseTo(carPose.distance)
    expect(half.displayed.horizontalFov).toBeCloseTo(115)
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
    expect(halfway.displayed.yaw).toBeCloseTo(Math.PI / 4 + 0.2)
    const reversed = advanceCameraMode(halfway, 'car', carPose, 0, 1)
    expect(reversed.displayed.yaw).toBeCloseTo(halfway.displayed.yaw)
    expect(advanceCameraMode(reversed, 'car', carPose, 0.5, 1).displayed).toEqual(carPose)
  })
  it('uses shortest angular path across the yaw wrap', () => {
    const from = { ...carPose, yaw: 179 * DEG }
    const to = { ...carPose, yaw: -179 * DEG }
    const start = advanceCameraMode(null, 'car', from, 0, 1)
    const switching = advanceCameraMode(start, 'ball', to, 0, 1)
    expect(Math.abs(advanceCameraMode(switching, 'ball', to, 0.25, 1).displayed.yaw)).toBeCloseTo(Math.PI)
  })
  it('produces finite poses at coincident and extreme ball positions', () => {
    for (const ball of [baseline.car, { x: 0, y: 1e5, z: 0 }, { x: 0, y: -1e5, z: 0 }]) {
      expect(Object.values(pose({ ball })).every(Number.isFinite)).toBe(true)
    }
  })
})
