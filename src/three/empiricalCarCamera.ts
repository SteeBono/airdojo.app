/** Independent camera fit from ground-driving recordings at FOV 110,
 * distance 270, angle -3, stiffness .35. Heights 110/160 are normalized
 * as user settings, not as fitted offsets. Airborne and other presets
 * are not calibrated by this dataset. */
export const EMPIRICAL_CAR_CAMERA = {
  referenceStiffness: 0.35,
  groundYawTau: 0.04182,
  distanceTau: 0.2436,
  heightTau: 0.0559,
  pitchTau: 0.0761,
  fovTau: 0.0461,
  distanceGainUU: 74.85,
  baseArmRatio: 0.9943,
  forwardHeightUU: -3.61,
  reverseHeightUU: 0.53,
  pitchGainDeg: 0.596,
  regularFovGainDeg: 5.314,
  supersonicFovGainDeg: 10.943,
} as const

const C = EMPIRICAL_CAR_CAMERA
const DEG = Math.PI / 180
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x))
const damp = (a: number, b: number, dt: number, tau: number) =>
  a + (b - a) * -Math.expm1(-Math.max(0, dt) / tau)

export interface CarCameraDynamics {
  distanceOffsetUU: number
  heightOffsetUU: number
  pitchOffsetDeg: number
  verticalFovOffsetDeg: number
}

export function empiricalGroundTrackingRate(stiffness: number): number {
  // Preserve the shape of the previous stiffness control; only the .35
  // reference point is calibrated. Other stiffness values need captures.
  const oldRate = 0.5 + 13.5 * clamp(stiffness, 0, 1)
  const referenceRate = 0.5 + 13.5 * C.referenceStiffness
  return oldRate / (referenceRate * C.groundYawTau)
}

export function stepCarCameraDynamics(
  input: {
    signedSpeedUU: number
    speedUU: number
    stiffness: number
    isSupersonic: boolean
    disableSpeedDistance: boolean
    dtSec: number
  },
  prior: CarCameraDynamics | null,
): CarCameraDynamics {
  const v = clamp(input.signedSpeedUU, -2300, 2300)
  const speed = clamp(input.speedUU, 0, 2300)
  // Only reference stiffness is measured; extrapolate the existing
  // convention that tighter cameras have less speed-dependent arm motion.
  const armFactor = (1 - clamp(input.stiffness, 0, 1)) / (1 - C.referenceStiffness)
  const target: CarCameraDynamics = input.disableSpeedDistance
    ? {
        distanceOffsetUU: 0,
        heightOffsetUU: 0,
        pitchOffsetDeg: 0,
        verticalFovOffsetDeg: 0,
      }
    : {
        distanceOffsetUU: ((C.distanceGainUU * v) / 2300) * armFactor,
        heightOffsetUU:
          C.forwardHeightUU * clamp(v / 1400, 0, 1) + C.reverseHeightUU * clamp(-v / 1400, 0, 1),
        pitchOffsetDeg: C.pitchGainDeg * Math.min(speed / 1500, 1),
        verticalFovOffsetDeg: input.isSupersonic
          ? C.supersonicFovGainDeg
          : (C.regularFovGainDeg * speed) / 2300,
      }
  if (!prior || input.disableSpeedDistance) return target
  return {
    distanceOffsetUU: damp(
      prior.distanceOffsetUU,
      target.distanceOffsetUU,
      input.dtSec,
      C.distanceTau,
    ),
    heightOffsetUU: damp(prior.heightOffsetUU, target.heightOffsetUU, input.dtSec, C.heightTau),
    pitchOffsetDeg: damp(prior.pitchOffsetDeg, target.pitchOffsetDeg, input.dtSec, C.pitchTau),
    verticalFovOffsetDeg: damp(
      prior.verticalFovOffsetDeg,
      target.verticalFovOffsetDeg,
      input.dtSec,
      C.fovTau,
    ),
  }
}

export function empiricalCarArm(
  distance: number,
  height: number,
  angleDeg: number,
  uuToScene: number,
  dynamics: CarCameraDynamics,
) {
  const angle = angleDeg * DEG
  return {
    distance: Math.max(
      40 * uuToScene,
      distance * Math.cos(angle) * C.baseArmRatio + dynamics.distanceOffsetUU * uuToScene,
    ),
    height: height - distance * Math.sin(angle) + dynamics.heightOffsetUU * uuToScene,
    pitch: angle + dynamics.pitchOffsetDeg * DEG,
  }
}

/** Horizontal travel must be meaningful before it can determine a camera yaw.
 * Vertical motion alone does not define a world-up heading. Retain the
 * existing aerial thresholds/rate, but apply them to the horizontal speed. */
export function empiricalAirborneHeading(vx: number, vz: number, uuToScene: number) {
  const speedUU = Math.hypot(vx, vz) / uuToScene
  if (!Number.isFinite(speedUU) || speedUU <= 350) return null
  return {
    yaw: Math.atan2(vx, vz),
    rate: 1.5 * clamp((speedUU - 350) / (1000 - 350), 0, 1),
  }
}
