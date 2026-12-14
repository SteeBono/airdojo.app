/** Independent screen-space pitch correction. All distances use the same scene scale.
 * The reference is the neutral camera, not the previously displayed (swiveled) pose:
 * this avoids a feedback loop between pitch and the pitch-dependent camera arm. */
export const BALL_FRAMING = {
  blend: 0.587,
  upperHalfFovFraction: 0.454,
  lowerHalfFovFraction: 0.279,
} as const

const DEG = Math.PI / 180

export interface BallFramingInput {
  dx: number
  dy: number
  dz: number
  yaw: number
  neutralDistance: number
  neutralHeight: number
  verticalFovDeg: number
  basePitchDeg: number
  empiricalPitchOffset: number
}

/** Blend the elevation model with the minimum angular correction needed to
 * place the ball centre inside a preferred vertical screen-space band.
 * A target behind the neutral camera has no meaningful forward projection. */
export function framedPitchOffset(input: BallFramingInput): number {
  const {
    dx,
    dy,
    dz,
    yaw,
    neutralDistance,
    neutralHeight,
    verticalFovDeg,
    basePitchDeg,
    empiricalPitchOffset,
  } = input
  const depth = neutralDistance + dx * Math.sin(yaw) + dz * Math.cos(yaw)
  if (depth <= 0) return empiricalPitchOffset
  const angle = Math.atan2(dy - neutralHeight, depth) / DEG - basePitchDeg
  const halfFov = Math.max(1, Math.min(175, verticalFovDeg)) / 2
  const correction =
    Math.max(0, angle - halfFov * BALL_FRAMING.upperHalfFovFraction) -
    Math.max(0, -angle - halfFov * BALL_FRAMING.lowerHalfFovFraction)
  return empiricalPitchOffset + BALL_FRAMING.blend * (correction * DEG - empiricalPitchOffset)
}
