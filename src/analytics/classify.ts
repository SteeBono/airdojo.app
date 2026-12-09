import { computeRecommendedInput } from '@/engine/targeting'
import type { Orientation, TargetDirection } from '@/engine/types'
import type { TargetLabel } from '@/persistence/db'

const CARDINAL_TARGET_LABELS: { vector: readonly [number, number, number]; label: TargetLabel }[] =
  [
    { vector: [0, 1, 0], label: 'up' },
    { vector: [0, -1, 0], label: 'down' },
    { vector: [-1, 0, 0], label: 'left' },
    { vector: [1, 0, 0], label: 'right' },
  ]

/** Labels a target for weakness breakdowns; 'other' covers future diagonal/arbitrary targets. */
export function classifyTarget(target: TargetDirection): TargetLabel {
  const match = CARDINAL_TARGET_LABELS.find(({ vector }) =>
    vector.every((v, i) => Math.abs(v - target.vector[i]!) < 1e-6),
  )
  return match?.label ?? 'other'
}

const WORLD_UP: TargetDirection = { kind: 'world-space', vector: [0, 1, 0] }
export const ROLL_BUCKET_DEG = 45

export function rollDegFor(orientation: Orientation): number {
  const { angleRad } = computeRecommendedInput(orientation, WORLD_UP)
  return ((angleRad * 180) / Math.PI + 360) % 360
}

/** Buckets a raw roll angle to the nearest `ROLL_BUCKET_DEG` for grouping (0/45/90/.../315). */
export function bucketRollDeg(rollDeg: number): number {
  return (Math.round(rollDeg / ROLL_BUCKET_DEG) * ROLL_BUCKET_DEG) % 360
}
