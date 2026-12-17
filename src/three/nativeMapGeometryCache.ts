import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CylinderGeometry,
  SphereGeometry,
} from 'three'
import { buildTorusGeometry, physicsLocalToThreeLocal } from '@/maps/geometry'
import type { Vec3 } from '@/maps/types'

/** Map-local ownership: never retain procedural dimensions across course changes. */
export class NativeMapGeometryCache {
  private readonly geometries = new Map<string, BufferGeometry>()

  private cached(key: string, build: () => BufferGeometry): BufferGeometry {
    const existing = this.geometries.get(key)
    if (existing) return existing
    const geometry = build()
    this.geometries.set(key, geometry)
    return geometry
  }

  /** Builds the Ring's render mesh from the exact same `buildTorusGeometry()` buffer the physics
   * registration path consumes — see geometry.ts's module doc comment and componentTransform.test.ts's
   * shared-buffer proof. */
  getRingGeometry(majorRadius: number, minorRadius: number): BufferGeometry {
    return this.cached(`ring:${majorRadius}:${minorRadius}`, () => {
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
  getBoxGeometry(signaturePrefix: string, halfExtents: Vec3): BufferGeometry {
    const key = `${signaturePrefix}:${halfExtents[0]}:${halfExtents[1]}:${halfExtents[2]}`
    return this.cached(
      key,
      () => new BoxGeometry(halfExtents[1] * 2, halfExtents[2] * 2, halfExtents[0] * 2),
    )
  }

  getSphereGeometry(radius: number): BufferGeometry {
    return this.cached(`sphere:${radius}`, () => new SphereGeometry(radius, 24, 16))
  }

  /** Three's CylinderGeometry axis is already its local Y — exactly this schema's local "up" axis (see
   * geometry.ts's module doc comment), so no extra rotation is needed here. */
  getCylinderGeometry(radius: number, halfHeight: number): BufferGeometry {
    return this.cached(
      `cylinder:${radius}:${halfHeight}`,
      () => new CylinderGeometry(radius, radius, halfHeight * 2, 16),
    )
  }

  /** Keep JS identities for React StrictMode effect replay; the owner itself is
   * discarded on map change/unmount. Three can upload disposed geometries again. */
  dispose(): void {
    for (const geometry of this.geometries.values()) geometry.dispose()
  }
}
