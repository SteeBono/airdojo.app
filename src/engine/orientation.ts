import { Quaternion, Vector3 } from 'three'
import { LOCAL_FORWARD, LOCAL_RIGHT, LOCAL_UP } from './conventions'
import type { Orientation } from './types'

export interface LocalAxes {
  forward: Vector3
  up: Vector3
  right: Vector3
}

export function toQuaternion(orientation: Orientation): Quaternion {
  const [x, y, z, w] = orientation.quaternion
  return new Quaternion(x, y, z, w)
}

export function fromQuaternion(q: Quaternion): Orientation {
  return { quaternion: [q.x, q.y, q.z, q.w] }
}

/** Identity orientation: vehicle facing -Z, roof toward +Y (as spawned, unrotated). */
export const IDENTITY_ORIENTATION: Orientation = { quaternion: [0, 0, 0, 1] }

/**
 * Extracts the vehicle's current forward/up/right axes (world-space unit
 * vectors) from its orientation quaternion. This is the only place local
 * axes are derived — every other module (targeting, 3D rendering, SVG
 * demos) calls this instead of re-deriving axes from Euler angles.
 */
export function getLocalAxes(orientation: Orientation): LocalAxes {
  const q = toQuaternion(orientation)
  return {
    forward: LOCAL_FORWARD.clone().applyQuaternion(q),
    up: LOCAL_UP.clone().applyQuaternion(q),
    right: LOCAL_RIGHT.clone().applyQuaternion(q),
  }
}

export function angleBetweenAxesDeg(a: Vector3, b: Vector3): number {
  const cos = Math.min(1, Math.max(-1, a.clone().normalize().dot(b.clone().normalize())))
  return (Math.acos(cos) * 180) / Math.PI
}
