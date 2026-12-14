/** Native Z-up UU. Normal points from the contacted object towards the ball.
 * Point is on the world surface for static hits, and on the ball for car hits.
 * The raw solver impulse is diagnostic; special RocketSim contacts may report zero.
 * The normal velocity change is measured across the tick, not an isolated impulse. */
export type BallImpactVector = readonly [number, number, number]
export interface NativeBallImpact {
  point: BallImpactVector
  normal: BallImpactVector
  normalImpulseBT: number
  approachSpeedUU: number
  normalDeltaSpeedUU: number
  tickOffset: number
  /** RocketSim native car ID, NOT the bridge car slot. Absent for world hits. */
  nativeCarId?: number
}
export const LEGACY_BALL_IMPACT_STRIDE = 10
export const BALL_IMPACT_STRIDE = 11
export const BALL_IMPACT_CAPACITY = 64
export function readBallImpacts(
  heap: Float32Array,
  ptr: number,
  count: number,
  stride: number,
): NativeBallImpact[] {
  if (
    (stride !== BALL_IMPACT_STRIDE && stride !== LEGACY_BALL_IMPACT_STRIDE) ||
    !Number.isInteger(count) ||
    count < 0 ||
    count > BALL_IMPACT_CAPACITY
  )
    throw new Error('Ball impact ABI mismatch')
  if (!count) return []
  if (!Number.isInteger(ptr) || ptr < 0 || ptr % 4 !== 0 || ptr / 4 + count * stride > heap.length)
    throw new Error('Invalid ball impact buffer')
  const result: NativeBallImpact[] = []
  for (let i = 0; i < count; i++) {
    const at = ptr / 4 + i * stride,
      p = Array.from(heap.subarray(at, at + stride))
    if (!p.every(Number.isFinite)) continue
    const length = Math.hypot(p[3]!, p[4]!, p[5]!)
    if (length < 0.5 || !Number.isInteger(p[9]) || p[9]! < 0) continue
    const nativeCarId = stride === BALL_IMPACT_STRIDE ? p[10]! : 0
    if (!Number.isInteger(nativeCarId) || nativeCarId < 0 || nativeCarId > 16777215) continue
    result.push({
      ...(nativeCarId ? { nativeCarId } : {}),
      point: [p[0]!, p[1]!, p[2]!],
      normal: [p[3]! / length, p[4]! / length, p[5]! / length],
      normalImpulseBT: p[6]!,
      approachSpeedUU: p[7]!,
      normalDeltaSpeedUU: p[8]!,
      tickOffset: p[9]!,
    })
  }
  return result
}
