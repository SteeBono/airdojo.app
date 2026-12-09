import { normalizeAngle } from './cameraSwivel'

const DEG = Math.PI / 180
const MAX_SPEED_UU = 2300
const SUPERSONIC_SPEED_UU = 2200
// Experimental stability parameters, not measured Rocket League constants.
const YAW_LOCK_MIN_UU = 65
const YAW_RELEASE_MIN_UU = 110
const YAW_NEAR_RATE = 150 * DEG
const YAW_FAR_RATE = 420 * DEG
const YAW_NEAR_RESPONSE = 12
const PITCH_RATE = 150 * DEG
const PITCH_RESPONSE = 16
const MAX_DOWNWARD_AUTO_PITCH = -30 * DEG
const FRAMING_MARGIN = 6 * DEG
const FLOOR_CLEARANCE_UU = 10
const DISTANCE_PULLBACK_UU = 114.7

export interface CameraOrbitPose {
  /** World heading in Three.js Y-up coordinates (sin(yaw), 0, cos(yaw)). */
  yaw: number
  pitch: number
  /** Horizontal camera arm and vertical offset relative to the car, in scene units. */
  distance: number
  height: number
  horizontalFov: number
}

interface Vec3 { x: number; y: number; z: number }

export interface BallCameraInput {
  car: Vec3
  ball: Vec3
  velocity: Vec3
  /** Single unit conversion, supplied by the existing physics/coordinates module. */
  uuToScene: number
  distance: number
  height: number
  angleDeg: number
  horizontalFov: number
  stiffness: number
  previousTracking: BallCameraTrackingState | null
  aspect: number
  fallbackYaw: number
  azimuth: number
  elevation: number
  dtSec: number
  disableSpeedDistance: boolean
}

export interface BallCameraTrackingState {
  yaw: number
  yawLocked: boolean
  /** Automatic pitch before manual swivel. */
  pitch: number
}

export interface BallCameraResult {
  pose: CameraOrbitPose
  tracking: BallCameraTrackingState
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function smoothstep(t: number) {
  const x = clamp(t, 0, 1)
  return x * x * (3 - 2 * x)
}

/** Preserve the V3 upward curve; downward tracking is intentionally less
 * aggressive. The downward limit is an experimental AirDojo safety guard. */
export function ballTrackingPitch(elevation: number, configuredPitch: number): number {
  const weight = smoothstep((Math.abs(elevation) - 22 * DEG) / (22 * DEG))
  const desired = configuredPitch + (0.8 * elevation - configuredPitch) * weight
  return Math.max(Math.min(configuredPitch, MAX_DOWNWARD_AUTO_PITCH), desired)
}

/** A vertical cone, with hysteresis, prevents noisy yaw when the ball is above
 * OR below the car. A global turn-rate limit also applies AFTER leaving it. */
export function resolveBallYaw(dx: number, dz: number, dy: number,
  previous: BallCameraTrackingState | null, fallback: number,
  uuToScene: number, dtSec: number): { yaw: number; yawLocked: boolean } {
  const horizontal = Math.hypot(dx, dz) / uuToScene
  const vertical = Math.abs(dy) / uuToScene
  const enter = Math.max(YAW_LOCK_MIN_UU, 0.18 * vertical)
  const exit = Math.max(YAW_RELEASE_MIN_UU, 0.30 * vertical)
  const yawLocked = horizontal <= (previous?.yawLocked ? exit : enter)
  if (yawLocked) return { yaw: previous?.yaw ?? fallback, yawLocked }
  const desired = Math.atan2(dx, dz)
  if (!previous) return { yaw: desired, yawLocked }

  const confidence = smoothstep((horizontal - enter) / Math.max(1, 2 * exit - enter))
  const error = normalizeAngle(desired - previous.yaw)
  const dt = Math.max(0, dtSec)
  const rate = YAW_NEAR_RATE + (YAW_FAR_RATE - YAW_NEAR_RATE) * confidence
  const response = 1 - (1 - confidence) * Math.exp(-YAW_NEAR_RESPONSE * dt)
  const step = clamp(error * response, -rate * dt, rate * dt)
  return { yaw: normalizeAngle(previous.yaw + step), yawLocked }
}

/** Constrain automatic pitch using the vertical view cone from the actual
 * un-swiveled camera position. This is a framing heuristic, not a reconstruction
 * of RL. When both centers cannot fit: prefer the car for a ball below it,
 * and prefer the ball above it. Horizontal visibility is not guaranteed. */
export function frameBallPitch(desired: number, carElevation: number,
  ballElevation: number | null, ballBelow: boolean, halfVerticalFov: number,
  configuredPitch: number): number {
  const half = Math.max(1 * DEG, halfVerticalFov - FRAMING_MARGIN)
  const lower = Math.min(configuredPitch, MAX_DOWNWARD_AUTO_PITCH)
  const carMin = carElevation - half
  const carMax = carElevation + half
  const ballMin = ballElevation === null ? -Infinity : ballElevation - half
  const ballMax = ballElevation === null ? Infinity : ballElevation + half
  const min = Math.max(lower, carMin, ballMin)
  const max = Math.min(carMax, ballMax)
  if (min <= max) return clamp(desired, min, max)

  if (ballBelow || ballElevation === null) {
    // Keep the car readable even if the ball would require a steep down-tilt.
    return clamp(desired, Math.min(carMax, Math.max(lower, carMin)), carMax)
  }
  // Prefer the high ball, but stay as close as possible to the car's view cone.
  return clamp(clamp(desired, carMin, carMax), Math.max(lower, ballMin), Math.max(lower, ballMax))
}

export function solveBallCamera(input: BallCameraInput): BallCameraResult {
  const { car, ball, velocity, uuToScene } = input
  const dx = ball.x - car.x
  const dy = ball.y - car.y
  const dz = ball.z - car.z
  const horizontal = Math.hypot(dx, dz)
  const heading = resolveBallYaw(dx, dz, dy, input.previousTracking,
    input.fallbackYaw, uuToScene, input.dtSec)
  const trackingYaw = heading.yaw
  const yaw = normalizeAngle(trackingYaw - input.azimuth)
  const speedUU = Math.hypot(velocity.x, velocity.y, velocity.z) / uuToScene
  const speedFactor = clamp(speedUU / MAX_SPEED_UU, 0, 1)
  const looseness = 1 - clamp(input.stiffness, 0, 1)
  const alongViewUU = (velocity.x * Math.sin(trackingYaw) + velocity.z * Math.cos(trackingYaw)) / uuToScene
  const distanceDelta = input.disableSpeedDistance ? 0
    : DISTANCE_PULLBACK_UU * looseness * clamp(alongViewUU / MAX_SPEED_UU, -1, 1) * uuToScene
  const arm = Math.max(40 * uuToScene, input.distance + distanceDelta)
  const basePitch = (input.angleDeg + 2 * looseness * speedFactor) * DEG
  const fov = input.horizontalFov + 5 * speedFactor + (speedUU >= SUPERSONIC_SPEED_UU ? 5 : 0)
  const halfVerticalFov = Math.atan(Math.tan(clamp(fov, 1, 179) * DEG / 2) / Math.max(0.01, input.aspect))
  const anchorHeight = Math.max(input.height, FLOOR_CLEARANCE_UU * uuToScene - car.y)
  const carElevation = Math.atan2(-anchorHeight, arm)
  const ballDepth = arm + dx * Math.sin(trackingYaw) + dz * Math.cos(trackingYaw)
  const ballElevation = ballDepth > 1 * uuToScene ? Math.atan2(dy - anchorHeight, ballDepth) : null
  // Use the physical camera-to-ball elevation for downward tracking. This
  // avoids the spurious -90° target caused by a nearly zero car/ball separation.
  const targetElevation = ballElevation === null ? basePitch
    : dy <= anchorHeight ? ballElevation
      : Math.atan2(dy - anchorHeight, horizontal)
  const desired = ballTrackingPitch(targetElevation, basePitch)
  const targetPitch = frameBallPitch(desired, carElevation, ballElevation,
    dy < 0, halfVerticalFov, basePitch)
  const dt = Math.max(0, input.dtSec)
  const priorPitch = input.previousTracking?.pitch ?? targetPitch
  const pitchDelta = (targetPitch - priorPitch) * (1 - Math.exp(-PITCH_RESPONSE * dt))
  const trackingPitch = priorPitch + clamp(pitchDelta, -PITCH_RATE * dt, PITCH_RATE * dt)
  // Manual swivel retains its own behavior and is not constrained by auto framing.
  const pitch = clamp(trackingPitch - input.elevation, -89 * DEG, 89 * DEG)
  const height = Math.max(input.height + arm * Math.sin(input.elevation), FLOOR_CLEARANCE_UU * uuToScene - car.y)

  return {
    tracking: { ...heading, pitch: trackingPitch },
    pose: { yaw, pitch, distance: arm * Math.cos(input.elevation), height, horizontalFov: fov },
  }
}

export interface CameraModeTransition {
  mode: 'car' | 'ball'
  displayed: CameraOrbitPose
  offset: CameraOrbitPose | null
  elapsed: number
  duration: number
}

/** Community reference gives 0.5 s at 1 and a cut at 2; the interpolation
 * between those settings (and below 1) is an AirDojo approximation. */
export function cameraTransitionDuration(speed: number): number {
  return Math.max(0, (2 - clamp(speed, 0, 2)) * 0.5)
}

/** Blend a decaying offset against the *live* target, not a frozen world pose.
 * Interpolate the orbit parameters instead of Cartesian endpoints, preventing
 * a 180° mode switch from moving straight through the vehicle. */
export function advanceCameraMode(previous: CameraModeTransition | null,
  mode: CameraModeTransition['mode'], target: CameraOrbitPose, dtSec: number,
  transitionSpeed: number): CameraModeTransition {
  if (!previous) return { mode, displayed: target, offset: null, elapsed: 0, duration: 0 }
  let { offset, elapsed, duration } = previous
  if (mode !== previous.mode) {
    duration = cameraTransitionDuration(transitionSpeed)
    elapsed = 0
    const from = previous.displayed
    offset = {
      yaw: normalizeAngle(from.yaw - target.yaw),
      pitch: from.pitch - target.pitch,
      distance: from.distance - target.distance,
      height: from.height - target.height,
      horizontalFov: from.horizontalFov - target.horizontalFov,
    }
  } else {
    elapsed += Math.max(0, dtSec)
  }
  if (!offset || elapsed >= duration || duration === 0) {
    return { mode, displayed: target, offset: null, elapsed: duration, duration }
  }
  const remaining = 1 - smoothstep(elapsed / duration)
  const displayed = {
    yaw: normalizeAngle(target.yaw + offset.yaw * remaining),
    pitch: clamp(target.pitch + offset.pitch * remaining, -89 * DEG, 89 * DEG),
    distance: Math.max(0, target.distance + offset.distance * remaining),
    height: target.height + offset.height * remaining,
    horizontalFov: target.horizontalFov + offset.horizontalFov * remaining,
  }
  return { mode, displayed, offset, elapsed, duration }
}
