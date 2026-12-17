import { normalizeAngle } from './cameraSwivel'
import { framedPitchOffset } from './ballCameraFraming'
import type { BallCameraInput, CameraOrbitPose } from './ballCameraPose'

const DEG = Math.PI / 180
const MAX_SPEED_UU = 2300
const UU_PER_METRE = 100
export const CAMERA_REFERENCE_ASPECT = 16 / 9

/** Independent, experimental fit to gameplay camera observations. These
 * are not Rocket League constants or a recovered third-party implementation.
 * Distances are expressed in fitted metres, then converted at the scene boundary. */
export const EMPIRICAL_BALL_CAMERA = {
  yawTau: 0.122,
  pitchTau: 0.111,
  roofPitchDeg: -66,
  roofPitchTau: 0.111,
  signedSpeedTau: 0.1,
  fovTau: 0.15,
  basePitchDeg: -3,
  signedArmM: 0.9,
  tiltArmM: 2.5,
  downHeightM: 3.4203,
  upHeightM: 2.1099,
  speedHeightM: 0.0071,
  elevationLiftMPerDeg: 0.00631,
  nearLiftM: 0.07542,
  regularFovGainDeg: 5.45,
  supersonicFovGainDeg: 10.955,
  minPitchDeg: -75,
  maxPitchDeg: 70,
} as const

export interface EmpiricalBallCameraTracking {
  /** All tracking values are pre-swivel. Dynamic offsets are in scene units. */
  yaw: number
  yawLocked: boolean
  targetYaw?: number
  targetPitchOffset?: number
  signedSpeedFactor: number
  supersonic: boolean
  pitchOffset: number
  distanceOffset: number
  heightOffset: number
  verticalFovOffset: number
}

export type EmpiricalBallCameraInput = BallCameraInput & {
  previousTracking: EmpiricalBallCameraTracking | null
  /** Prefer the actual physics flag. Offline measurements may omit it. */
  isSupersonic?: boolean | undefined
}

export interface EmpiricalBallCameraResult {
  tracking: EmpiricalBallCameraTracking
  pose: CameraOrbitPose
}

const clamp = (x: number, min: number, max: number) => Math.min(max, Math.max(min, x))
const damp = (a: number, b: number, dt: number, tau: number) => a + (b - a) * -Math.expm1(-dt / tau)

const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1)
  return t * t * (3 - 2 * t)
}

/** Relative proximity weights in metres, independent of world altitude.
 * A nearby ball above an airborne car can need the same downward framing
 * as a ground dribble. High relative balls still use normal tracking. */
export function empiricalRoofWeights(horizontalM: number, verticalM: number, _carHeightM: number) {
  void _carHeightM // Retain the public signature; absolute altitude is intentionally irrelevant.
  const band = smoothstep(0.418, 0.919, verticalM) * (1 - smoothstep(1.597, 3.207, verticalM))
  return {
    near: band * (1 - smoothstep(1.38, 2.96, horizontalM)),
    roof: band * (1 - smoothstep(0.07, 0.322, horizontalM)),
  }
}

/** Local near-below correction fitted to airborne camera observations.
 * Fade in before the ball crosses the car's height, and fade out at range.
 * Uses only the current relative geometry; no velocity prediction or yaw changes. */
export function downwardAerialPitchOffset(
  horizontalM: number,
  verticalM: number,
  carHeightM: number,
  normalOffset: number,
) {
  const weight =
    smoothstep(0.5, 1.5, carHeightM) *
    (1 - smoothstep(0.2, 4.83, horizontalM)) *
    (1 - smoothstep(-0.81, 0.7, verticalM))
  const remaining = clamp(1 + normalOffset / (62.1 * DEG), 0, 1)
  return normalOffset - 45.13 * DEG * weight * remaining
}

export function horizontalToVerticalFov(horizontalDeg: number, aspect: number): number {
  return (
    (2 * Math.atan(Math.tan((clamp(horizontalDeg, 1, 175) * DEG) / 2) / Math.max(0.01, aspect))) /
    DEG
  )
}

export function verticalToHorizontalFov(verticalDeg: number, aspect: number): number {
  return (
    (2 * Math.atan(Math.tan((clamp(verticalDeg, 1, 175) * DEG) / 2) * Math.max(0.01, aspect))) / DEG
  )
}

/** The fit supplies offsets, not replacement user settings. The selected
 * distance is the base inclined arm; FOV is referenced to 16:9. */
export function empiricalCameraTargets(elevationDeg: number, speedUU: number, supersonic = false) {
  const speedFactor = clamp(speedUU / MAX_SPEED_UU, 0, 1)
  const pitch = clamp(
    EMPIRICAL_BALL_CAMERA.basePitchDeg -
      1.793 * Math.max(-elevationDeg - 11.44, 0) +
      3.188 * Math.max(elevationDeg - 31.49, 0),
    EMPIRICAL_BALL_CAMERA.minPitchDeg,
    EMPIRICAL_BALL_CAMERA.maxPitchDeg,
  )
  return {
    pitchOffset: (pitch - EMPIRICAL_BALL_CAMERA.basePitchDeg) * DEG,
    verticalFovOffset: supersonic
      ? EMPIRICAL_BALL_CAMERA.supersonicFovGainDeg
      : EMPIRICAL_BALL_CAMERA.regularFovGainDeg * speedFactor,
  }
}

/** The revised empirical geometry uses the already-smoothed pitch. A signed
 * velocity term extends or shortens the horizontal arm depending on motion
 * toward/away from the camera heading. This avoids adding a second, slow
 * filter to the arm and height during vertical crossings. */
export function empiricalGeometryOffsets(
  pitchOffset: number,
  speedFactor: number,
  signedSpeedFactor: number,
) {
  const c = Math.cos(pitchOffset)
  return {
    distanceOffsetM:
      EMPIRICAL_BALL_CAMERA.signedArmM * signedSpeedFactor * c +
      EMPIRICAL_BALL_CAMERA.tiltArmM * (c - 1),
    heightOffsetM:
      EMPIRICAL_BALL_CAMERA.speedHeightM * speedFactor +
      EMPIRICAL_BALL_CAMERA.downHeightM * Math.sin(Math.max(-pitchOffset, 0)) -
      EMPIRICAL_BALL_CAMERA.upHeightM * Math.sin(Math.max(pitchOffset, 0)),
  }
}

/** Only hold the heading at the numerical singularity; no rate cap. */
function trackYaw(input: EmpiricalBallCameraInput, dx: number, dz: number) {
  const previous = input.previousTracking
  const yawLocked = Math.hypot(dx, dz) / input.uuToScene <= 1e-6
  const desired = yawLocked ? (previous?.yaw ?? input.fallbackYaw) : Math.atan2(dx, dz)
  if (!previous || yawLocked) return { yaw: normalizeAngle(desired), yawLocked }
  const error = normalizeAngle(desired - previous.yaw)
  return {
    yaw: normalizeAngle(
      previous.yaw + damp(0, error, Math.max(0, input.dtSec), EMPIRICAL_BALL_CAMERA.yawTau),
    ),
    yawLocked,
  }
}

export function solveEmpiricalBallCamera(
  input: EmpiricalBallCameraInput,
): EmpiricalBallCameraResult {
  const { car, ball, velocity, uuToScene } = input
  const dx = ball.x - car.x
  const dy = ball.y - car.y
  const dz = ball.z - car.z
  const heading = trackYaw(input, dx, dz)
  const horizontal = Math.hypot(dx, dz)
  const elevationDeg = Math.atan2(dy, horizontal) / DEG
  const speedUU = Math.hypot(velocity.x, velocity.y, velocity.z) / uuToScene
  const scenePerMetre = UU_PER_METRE * uuToScene
  const dt = Math.max(0, input.dtSec)
  const prior = input.previousTracking
  // Native telemetry owns the supersonic state, including its hysteresis.
  // The fallback is only for callers that have no native flag (e.g. captures).
  const supersonic =
    input.isSupersonic ?? (speedUU >= 2200 || (!!prior?.supersonic && speedUU >= 2050))
  const fitted = empiricalCameraTargets(elevationDeg, speedUU, supersonic)
  const proximity = empiricalRoofWeights(
    horizontal / scenePerMetre,
    dy / scenePerMetre,
    car.y / scenePerMetre,
  )
  // Close dribbling suppresses the high-ball upward response before blending
  // into a downward view. Keep the existing pitch-driven arm/height geometry
  // so entry and exit cannot move the camera independently of its pitch.
  // Predict framing from a neutral, speed-adjusted orbit. Use the unsmoothed
  // target FOV/velocity here; the existing pitch filter owns temporal response.
  // In the speed-distance diagnostic, use a speed-neutral reference so speed
  // cannot indirectly change the orbit through the framing pitch.
  const speedFactor = clamp(speedUU / MAX_SPEED_UU, 0, 1)
  const alongViewUU =
    (velocity.x * Math.sin(heading.yaw) + velocity.z * Math.cos(heading.yaw)) / uuToScene
  const targetSignedSpeed = clamp(alongViewUU / MAX_SPEED_UU, -1, 1)
  const tightness = clamp(input.stiffness, 0, 1)
  const baseAngle = input.angleDeg * DEG
  const baseDistance = input.distance * Math.cos(baseAngle)
  const baseHeight = input.height - input.distance * Math.sin(baseAngle)
  const neutral = empiricalGeometryOffsets(
    0,
    input.disableSpeedDistance ? 0 : speedFactor,
    input.disableSpeedDistance ? 0 : targetSignedSpeed * (1 - tightness),
  )
  const framed = framedPitchOffset({
    dx,
    dy,
    dz,
    yaw: heading.yaw,
    neutralDistance: Math.max(
      40 * uuToScene,
      baseDistance + neutral.distanceOffsetM * scenePerMetre,
    ),
    neutralHeight: Math.max(
      baseHeight + neutral.heightOffsetM * scenePerMetre,
      10 * uuToScene - car.y,
    ),
    verticalFovDeg:
      horizontalToVerticalFov(input.horizontalFov, CAMERA_REFERENCE_ASPECT) +
      (input.disableSpeedDistance ? 0 : fitted.verticalFovOffset),
    basePitchDeg: EMPIRICAL_BALL_CAMERA.basePitchDeg,
    empiricalPitchOffset: fitted.pitchOffset,
  })
  const normalPitchOffset = framed * (1 - proximity.near)
  const roofPitchOffset =
    (EMPIRICAL_BALL_CAMERA.roofPitchDeg - EMPIRICAL_BALL_CAMERA.basePitchDeg) * DEG
  const roofAdjustedPitchOffset =
    normalPitchOffset + (roofPitchOffset - normalPitchOffset) * proximity.roof
  const targetPitchOffset = clamp(
    downwardAerialPitchOffset(
      horizontal / scenePerMetre,
      dy / scenePerMetre,
      car.y / scenePerMetre,
      roofAdjustedPitchOffset,
    ),
    (EMPIRICAL_BALL_CAMERA.minPitchDeg - EMPIRICAL_BALL_CAMERA.basePitchDeg) * DEG,
    (EMPIRICAL_BALL_CAMERA.maxPitchDeg - EMPIRICAL_BALL_CAMERA.basePitchDeg) * DEG,
  )
  const pitchTau =
    EMPIRICAL_BALL_CAMERA.pitchTau +
    (EMPIRICAL_BALL_CAMERA.roofPitchTau - EMPIRICAL_BALL_CAMERA.pitchTau) * proximity.near
  const pitchOffset = prior
    ? damp(prior.pitchOffset, targetPitchOffset, dt, pitchTau)
    : targetPitchOffset
  const signedSpeedFactor = input.disableSpeedDistance
    ? 0
    : prior
      ? damp(prior.signedSpeedFactor, targetSignedSpeed, dt, EMPIRICAL_BALL_CAMERA.signedSpeedTau)
      : targetSignedSpeed
  const geometry = empiricalGeometryOffsets(
    pitchOffset,
    input.disableSpeedDistance ? 0 : speedFactor,
    signedSpeedFactor * (1 - tightness),
  )
  // Independent elevation lift, faded out as the downward roof orbit takes over.
  // Height lift has its own narrower proximity envelope: the wider pitch
  // suppression region must not also raise the camera prematurely.
  const liftBand =
    smoothstep(0.7, 0.95, dy / scenePerMetre) * (1 - smoothstep(1.8, 2.5, dy / scenePerMetre))
  const liftNear = liftBand * (1 - smoothstep(1.0, 2.0, horizontal / scenePerMetre))
  const liftRoof = liftBand * (1 - smoothstep(0.08, 0.32, horizontal / scenePerMetre))
  const liftM =
    (clamp(elevationDeg, 0, 20) * EMPIRICAL_BALL_CAMERA.elevationLiftMPerDeg +
      EMPIRICAL_BALL_CAMERA.nearLiftM * liftNear) *
    (1 - liftRoof)
  const liftOffset = liftM * scenePerMetre
  const heightTarget = geometry.heightOffsetM * scenePerMetre + liftOffset
  const tracking: EmpiricalBallCameraTracking = {
    ...heading,
    targetYaw: heading.yawLocked ? heading.yaw : Math.atan2(dx, dz),
    targetPitchOffset,
    supersonic,
    signedSpeedFactor,
    pitchOffset,
    distanceOffset: geometry.distanceOffsetM * scenePerMetre,
    heightOffset: heightTarget,
    verticalFovOffset: prior
      ? damp(prior.verticalFovOffset, fitted.verticalFovOffset, dt, EMPIRICAL_BALL_CAMERA.fovTau)
      : fitted.verticalFovOffset,
  }

  const arm = Math.max(40 * uuToScene, baseDistance + tracking.distanceOffset)
  const height = Math.max(
    baseHeight + tracking.heightOffset + arm * Math.sin(input.elevation),
    10 * uuToScene - car.y,
  )
  const verticalFov =
    horizontalToVerticalFov(input.horizontalFov, CAMERA_REFERENCE_ASPECT) +
    tracking.verticalFovOffset
  // Encode the fixed-reference vertical FOV in the existing viewport-horizontal
  // pose contract, so Car Cam and mode transitions retain their original semantics.
  const horizontalFov = verticalToHorizontalFov(verticalFov, input.aspect)
  // The configurable base angle remains independent of the empirical offset.
  const autoPitch = clamp(input.angleDeg * DEG + tracking.pitchOffset, -75 * DEG, 70 * DEG)

  return {
    tracking,
    pose: {
      yaw: normalizeAngle(tracking.yaw - input.azimuth),
      pitch: clamp(autoPitch - input.elevation, -89 * DEG, 89 * DEG),
      distance: arm * Math.cos(input.elevation),
      height,
      horizontalFov,
    },
  }
}
