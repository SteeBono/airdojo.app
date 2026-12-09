import { Vector3 } from 'three'
import { getLocalAxes } from './orientation'
import type { Orientation, StickInput, TargetDirection } from './types'

const MIN_PROJECTION_LENGTH = 1e-6

export interface RecommendedInput extends StickInput {
  /** Signed angle (radians) from "straight up" to the target, in stick space. */
  angleRad: number
  /** True when the target is already aligned with forward (or its antipode) within numerical precision. */
  degenerate: boolean
}

export function computeRecommendedInput(
  orientation: Orientation,
  target: TargetDirection,
): RecommendedInput {
  const { up, right } = getLocalAxes(orientation)
  const targetVec = new Vector3(...target.vector).normalize()

  const onRight = targetVec.dot(right)
  const onUp = targetVec.dot(up)
  const projectionLength = Math.hypot(onRight, onUp)

  if (projectionLength < MIN_PROJECTION_LENGTH) {
    // Target is dead-ahead or directly behind: no well-defined correction
    // direction. Default to "no input" rather than an arbitrary angle.
    return { x: 0, y: 0, angleRad: 0, degenerate: true }
  }

  const angleRad = Math.atan2(onRight, -onUp)
  return {
    x: Math.sin(angleRad),
    y: Math.cos(angleRad),
    angleRad,
    degenerate: false,
  }
}
