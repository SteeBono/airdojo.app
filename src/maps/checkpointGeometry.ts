// Use swept segment tests for checkpoint crossings, independent of solid-body collision.

import { Vector3 } from 'three'
import { toQuaternion } from '@/engine/orientation'
import type { Vector3Tuple } from '@/engine/types'
import { UU_TO_SCENE } from '@/physics/coordinates'
import { nativeTransformToThree } from './componentTransform'
import type { TriggerVolumeComponent } from './types'

/** Standard slab-method segment-vs-AABB test, in the box's own local space. */
function segmentIntersectsAABB(p0: Vector3, p1: Vector3, halfExtents: Vector3): boolean {
  const dir = p1.clone().sub(p0)
  let tMin = 0
  let tMax = 1

  for (const axis of ['x', 'y', 'z'] as const) {
    const d = dir[axis]
    const o = p0[axis]
    const h = halfExtents[axis]
    if (Math.abs(d) < 1e-9) {
      if (o < -h || o > h) return false
      continue
    }
    let t1 = (-h - o) / d
    let t2 = (h - o) / d
    if (t1 > t2) [t1, t2] = [t2, t1]
    tMin = Math.max(tMin, t1)
    tMax = Math.min(tMax, t2)
    if (tMin > tMax) return false
  }
  return true
}

/** True if the segment crosses the trigger's local z=0 plane (the "gate" convention — thin along local
 * forward, i.e. Three-local z, per geometry.ts's module doc comment) within the local x/y half-extents. */
function segmentCrossesGatePlane(p0: Vector3, p1: Vector3, halfExtents: Vector3): boolean {
  if (p0.z === p1.z) return false
  if ((p0.z > 0 && p1.z > 0) || (p0.z < 0 && p1.z < 0)) return false
  const t = p0.z / (p0.z - p1.z)
  const crossX = p0.x + (p1.x - p0.x) * t
  const crossY = p0.y + (p1.y - p0.y) * t
  return Math.abs(crossX) <= halfExtents.x && Math.abs(crossY) <= halfExtents.y
}

/**
 * True if the segment [prevPos, currPos] (scene units) crosses `trigger`'s volume — a `box` trigger
 * uses full segment-vs-AABB (drive/dribble *into* it), a `gate` trigger uses segment-vs-plane (pass
 * *through* it), per §4's box-vs-gate distinction.
 */
export function segmentCrossesTriggerVolume(
  trigger: TriggerVolumeComponent,
  prevPos: Vector3Tuple,
  currPos: Vector3Tuple,
): boolean {
  return prepareTriggerVolumeTest(trigger)(prevPos, currPos)
}

/** Precompute the static trigger's transform once. The returned test owns its scratch vectors;
 * native map runtime calls it synchronously and never exposes them. The swept gate/box algorithms,
 * coordinate conversion, tolerances and inclusive boundaries are unchanged. */
export function prepareTriggerVolumeTest(
  trigger: TriggerVolumeComponent,
): (prevPos: Vector3Tuple, currPos: Vector3Tuple) => boolean {
  const { position, orientation } = nativeTransformToThree(trigger.transform)
  const inverseQuat = toQuaternion(orientation).clone().invert()
  const origin = new Vector3(...position)
  const localPrev = new Vector3()
  const localCurr = new Vector3()

  // Physics local (forward, right, up) -> Three local (right, up, -forward).
  const [halfForward, halfRight, halfUp] = trigger.halfExtents
  const localHalfExtents = new Vector3(
    halfRight * UU_TO_SCENE,
    halfUp * UU_TO_SCENE,
    halfForward * UU_TO_SCENE,
  )
  const isGate = trigger.shape === 'gate'

  return (prevPos, currPos) => {
    localPrev
      .set(...prevPos)
      .sub(origin)
      .applyQuaternion(inverseQuat)
    localCurr
      .set(...currPos)
      .sub(origin)
      .applyQuaternion(inverseQuat)
    return isGate
      ? segmentCrossesGatePlane(localPrev, localCurr, localHalfExtents)
      : segmentIntersectsAABB(localPrev, localCurr, localHalfExtents)
  }
}
