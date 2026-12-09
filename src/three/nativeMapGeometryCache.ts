
import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  SphereGeometry,
} from 'three'
import { buildTorusGeometry, physicsLocalToThreeLocal } from '@/maps/geometry'
import type { Vec3 } from '@/maps/types'

const geometryCache = new Map<string, BufferGeometry>()

function cached(key: string, build: () => BufferGeometry): BufferGeometry {
  const existing = geometryCache.get(key)
  if (existing) return existing
  const geometry = build()
  geometryCache.set(key, geometry)
  return geometry
}

/** Builds the Ring's render mesh from the exact same `buildTorusGeometry()` buffer the physics
 * registration path consumes — see geometry.ts's module doc comment and componentTransform.test.ts's
 * shared-buffer proof. */
export function getRingGeometry(majorRadius: number, minorRadius: number): BufferGeometry {
  return cached(`ring:${majorRadius}:${minorRadius}`, () => {
    const { positions, indices } = buildTorusGeometry(majorRadius, minorRadius)
    const threeLocalPositions = physicsLocalToThreeLocal(positions)
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(threeLocalPositions, 3))
    geometry.setIndex(new BufferAttribute(indices, 1))
    geometry.computeVertexNormals()
    return geometry
  })
}

/** `halfExtents` in this schema's physics-local (forward, right, up) order — see geometry.ts's module
 * doc comment for why Three's BoxGeometry args map as (2*right, 2*up, 2*forward). */
export function getBoxGeometry(signaturePrefix: string, halfExtents: Vec3): BufferGeometry {
  const key = `${signaturePrefix}:${halfExtents[0]}:${halfExtents[1]}:${halfExtents[2]}`
  return cached(
    key,
    () => new BoxGeometry(halfExtents[1] * 2, halfExtents[2] * 2, halfExtents[0] * 2),
  )
}

export function getSphereGeometry(radius: number): BufferGeometry {
  return cached(`sphere:${radius}`, () => new SphereGeometry(radius, 24, 16))
}

/** Three's CylinderGeometry axis is already its local Y — exactly this schema's local "up" axis (see
 * geometry.ts's module doc comment), so no extra rotation is needed here. */
export function getCylinderGeometry(radius: number, halfHeight: number): BufferGeometry {
  return cached(
    `cylinder:${radius}:${halfHeight}`,
    () => new CylinderGeometry(radius, radius, halfHeight * 2, 16),
  )
}
