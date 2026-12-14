import { normalizeAngle } from './cameraSwivel'
const DEG = Math.PI / 180

export interface CameraOrbitPose {
  /** World heading in Three.js Y-up coordinates (sin(yaw), 0, cos(yaw)). */
  yaw: number
  pitch: number
  /** Horizontal camera arm and vertical offset relative to the car, in scene units. */
  distance: number
  height: number
  horizontalFov: number
}

interface Vec3 {
  x: number
  y: number
  z: number
}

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
  aspect: number
  fallbackYaw: number
  azimuth: number
  elevation: number
  dtSec: number
  disableSpeedDistance: boolean
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

export interface CameraModeTransition {
  mode: 'car' | 'ball'
  displayed: CameraOrbitPose
  offset: CameraOrbitPose | null
  elapsed: number
  duration: number
  // Keep both live candidates so a reversal can inherit the displayed velocity
  // relative to the newly selected target, rather than restarting from rest.
  target?: CameraOrbitPose
  otherTarget?: CameraOrbitPose | undefined
  displayedVelocity?: CameraOrbitPose
  offsetVelocity?: CameraOrbitPose | undefined
}

export const CAMERA_TRANSITION = {
  launchRampRatio: 0.04,
  momentumRatio: 0.24,
} as const

/** Keep the existing user setting: 0.5 s at 1, instant at 2. */
export function cameraTransitionDuration(speed: number): number {
  return Math.max(0, (2 - clamp(speed, 0, 2)) * 0.5)
}

/** Approximately quadratic ease-out, with a short C1 launch ramp.
 * Returns remaining offset and its derivative per normalized time. */
export function cameraTransitionCurve(progress: number) {
  const u = clamp(progress, 0, 1)
  const r = CAMERA_TRANSITION.launchRampRatio
  const total = 1 - r + (r * r) / 3
  if (u < r) {
    const area = (u * u - (2 * u * u * u) / 3) / r
    return { remaining: 1 - area / total, slope: (-2 * (1 - u) * u) / (r * total) }
  }
  return { remaining: (1 - u) ** 2 / total, slope: (-2 * (1 - u)) / total }
}

function poseDifference(a: CameraOrbitPose, b: CameraOrbitPose): CameraOrbitPose {
  return {
    yaw: normalizeAngle(a.yaw - b.yaw),
    pitch: a.pitch - b.pitch,
    distance: a.distance - b.distance,
    height: a.height - b.height,
    horizontalFov: a.horizontalFov - b.horizontalFov,
  }
}

function scalePose(a: CameraOrbitPose, scale: number): CameraOrbitPose {
  return {
    yaw: a.yaw * scale,
    pitch: a.pitch * scale,
    distance: a.distance * scale,
    height: a.height * scale,
    horizontalFov: a.horizontalFov * scale,
  }
}

function addPose(a: CameraOrbitPose, b: CameraOrbitPose): CameraOrbitPose {
  return {
    yaw: a.yaw + b.yaw,
    pitch: a.pitch + b.pitch,
    distance: a.distance + b.distance,
    height: a.height + b.height,
    horizontalFov: a.horizontalFov + b.horizontalFov,
  }
}

const ZERO_VELOCITY: CameraOrbitPose = {
  yaw: 0,
  pitch: 0,
  distance: 0,
  height: 0,
  horizontalFov: 0,
}

/** Decay an offset against the live target, preserving orbital motion. On a
 * toggle, inherit the last displayed velocity with a short, C1 correction.
 * The remaining target-relative velocity is zero at the end of the blend. */
export function advanceCameraMode(
  previous: CameraModeTransition | null,
  mode: CameraModeTransition['mode'],
  target: CameraOrbitPose,
  dtSec: number,
  transitionSpeed: number,
  otherTarget?: CameraOrbitPose,
): CameraModeTransition {
  if (!previous)
    return {
      mode,
      displayed: target,
      offset: null,
      elapsed: 0,
      duration: 0,
      target,
      otherTarget,
      displayedVelocity: ZERO_VELOCITY,
    }

  const dt = Number.isFinite(dtSec) ? Math.max(0, dtSec) : 0
  const changed = mode !== previous.mode
  const priorTarget = (changed ? previous.otherTarget : previous.target) ?? target
  const targetVelocity =
    dt > 0 ? scalePose(poseDifference(target, priorTarget), 1 / dt) : ZERO_VELOCITY
  let { offset, elapsed, duration, offsetVelocity } = previous
  if (changed) {
    duration = cameraTransitionDuration(transitionSpeed)
    elapsed = 0
    offset = poseDifference(previous.displayed, priorTarget)
    // Yaw of a pose difference wraps, but yaw velocity is a linear rate.
    offsetVelocity = addPose(
      previous.displayedVelocity ?? ZERO_VELOCITY,
      scalePose(targetVelocity, -1),
    )
  }
  // Start advancing on the first frame that observes the toggle. This also
  // avoids a frame-rate-dependent stationary frame before the camera moves.
  elapsed += dt
  if (!offset || elapsed >= duration - 1e-9 || duration === 0) {
    return {
      mode,
      displayed: target,
      offset: null,
      elapsed: duration,
      duration,
      target,
      otherTarget,
      displayedVelocity: targetVelocity,
    }
  }
  const { remaining, slope } = cameraTransitionCurve(elapsed / duration)
  const momentumDuration = duration * CAMERA_TRANSITION.momentumRatio
  const m = clamp(elapsed / momentumDuration, 0, 1)
  const momentum = elapsed * (1 - m) ** 2
  const momentumSlope = (1 - m) * (1 - 3 * m)
  const v = offsetVelocity ?? ZERO_VELOCITY
  const residual = addPose(scalePose(offset, remaining), scalePose(v, momentum))
  const raw = addPose(target, residual)
  const displayed = {
    yaw: normalizeAngle(raw.yaw),
    pitch: clamp(raw.pitch, -89 * DEG, 89 * DEG),
    distance: Math.max(0, raw.distance),
    height: raw.height,
    horizontalFov: clamp(raw.horizontalFov, 1, 179),
  }
  const displayedVelocity = addPose(
    targetVelocity,
    addPose(scalePose(offset, slope / duration), scalePose(v, momentumSlope)),
  )
  // At a safety clamp, don't carry a velocity that would drive farther out.
  if (displayed.pitch !== raw.pitch) displayedVelocity.pitch = 0
  if (displayed.distance !== raw.distance) displayedVelocity.distance = 0
  if (displayed.horizontalFov !== raw.horizontalFov) displayedVelocity.horizontalFov = 0
  return {
    mode,
    displayed,
    offset,
    elapsed,
    duration,
    target,
    otherTarget,
    displayedVelocity,
    offsetVelocity,
  }
}
