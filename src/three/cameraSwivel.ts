export interface SwivelState {
  azimuthOffsetRad: number
  elevationOffsetRad: number
  azimuthVelocity: number
  elevationVelocity: number
}

export const INITIAL_SWIVEL_STATE: SwivelState = {
  azimuthOffsetRad: 0,
  elevationOffsetRad: 0,
  azimuthVelocity: 0,
  elevationVelocity: 0,
}

export const MAX_AZIMUTH_RAD = (130 * Math.PI) / 180
export const MAX_ELEVATION_UP_RAD = (45 * Math.PI) / 180
export const MAX_ELEVATION_DOWN_RAD = (30 * Math.PI) / 180

const RELEASED_THRESHOLD = 1e-3
// Below 0.00006 degrees and 0.00006 degrees/s, the filter is visually at rest.
// Snap only when both angle and velocity have settled.
const SETTLED_EPSILON = 1e-6

export interface SwivelInput {
  stickX: number
  stickY: number
  swivelSpeed: number
  transitionSpeed: number
  invertSwivel: boolean
  dtSec: number
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function normalizeAngle(angleRad: number): number {
  const twoPi = Math.PI * 2
  let a = angleRad % twoPi

  if (a > Math.PI) a -= twoPi
  if (a <= -Math.PI) a += twoPi

  return a
}

function smoothDamp(
  current: number,
  target: number,
  velocity: number,
  smoothTime: number,
  dt: number,
) {
  const omega = 2 / Math.max(0.0001, smoothTime)
  const displacement = current - target
  const decay = Math.exp(-omega * dt)

  const temp = (velocity + omega * displacement) * dt

  return {
    value: target + (displacement + temp) * decay,
    velocity: (velocity - omega * temp) * decay,
  }
}

function settleAxis(
  axis: { value: number; velocity: number },
  target: number,
  min: number,
  max: number,
) {
  const value = clamp(axis.value, min, max)
  const velocity =
    (value <= min && axis.velocity < 0) || (value >= max && axis.velocity > 0) ? 0 : axis.velocity
  if (Math.abs(value - target) <= SETTLED_EPSILON && Math.abs(velocity) <= SETTLED_EPSILON) {
    return { value: target, velocity: 0 }
  }
  return { value, velocity }
}

/**
 * Maps right-stick deflection to a bounded camera orbit offset.
 *
 * Unlike velocity-based orbiting, holding the stick in one direction
 * moves the camera toward a fixed angle instead of continuously rotating.
 *
 * Releasing the stick smoothly restores the default chase view.
 */
export function updateSwivel(state: SwivelState, input: SwivelInput): SwivelState {
  const { stickX, stickY, swivelSpeed, invertSwivel, dtSec } = input

  if (!Number.isFinite(dtSec) || dtSec <= 0) return state

  const released = Math.hypot(stickX, stickY) <= RELEASED_THRESHOLD

  const verticalSign = invertSwivel ? -1 : 1

  const targetAzimuth = released ? 0 : clamp(stickX, -1, 1) * MAX_AZIMUTH_RAD

  const verticalInput = -clamp(stickY, -1, 1) * verticalSign

  const targetElevation = released
    ? 0
    : verticalInput * (verticalInput >= 0 ? MAX_ELEVATION_UP_RAD : MAX_ELEVATION_DOWN_RAD)

  const smoothTime = 1.2 / Math.max(0.1, swivelSpeed)

  const azimuth = settleAxis(
    smoothDamp(state.azimuthOffsetRad, targetAzimuth, state.azimuthVelocity, smoothTime, dtSec),
    targetAzimuth,
    -MAX_AZIMUTH_RAD,
    MAX_AZIMUTH_RAD,
  )

  const elevation = settleAxis(
    smoothDamp(
      state.elevationOffsetRad,
      targetElevation,
      state.elevationVelocity,
      smoothTime,
      dtSec,
    ),
    targetElevation,
    -MAX_ELEVATION_DOWN_RAD,
    MAX_ELEVATION_UP_RAD,
  )

  return {
    azimuthOffsetRad: azimuth.value,
    elevationOffsetRad: elevation.value,
    azimuthVelocity: azimuth.velocity,
    elevationVelocity: elevation.velocity,
  }
}
