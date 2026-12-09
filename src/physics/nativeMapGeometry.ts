
import type { NativeMapComponent, NativeMapDefinitionV1, Vec3 } from '@/maps/types'
import { nativeRotationToRocketSimRotMat } from '@/maps/componentTransform'
import { buildCylinderPoints, buildSpherePoints, buildTorusGeometry } from '@/maps/geometry'
import type { EmbindModule, EmbindPhysicsWorld } from './rocketSimBridge'

export interface NativeMapGeometryHandle {
  /** Static/kinematic body id per non-trigger component — trigger-volumes are intentionally absent (see module doc comment). */
  bodyIdByComponentId: ReadonlyMap<string, number>
  /** One Bullet shape per non-trigger component — see module doc comment on why this is never deduplicated. */
  shapeCount: number
}

const DEFAULT_FRICTION = 0.6
const DEFAULT_RESTITUTION = 0.3

const IDENTITY_ROTMAT = {
  forward: { x: 1, y: 0, z: 0 },
  right: { x: 0, y: 1, z: 0 },
  up: { x: 0, y: 0, z: 1 },
}

function writeScratchFloats(
  module: EmbindModule,
  world: EmbindPhysicsWorld,
  floats: readonly number[],
): void {
  world.ensureScratchFloats(floats.length)
  const view = new Float32Array(module.HEAPF32.buffer, world.getScratchPtr(), floats.length)
  view.set(floats)
}

/** Ring is handled separately in the main loop below (its own triangle-mesh path) — never passed here. */
type NonMeshComponent = Exclude<NativeMapComponent, { type: 'trigger-volume' } | { type: 'ring' }>

/** Always builds a fresh shape — see module doc comment: box/convex-hull shapes must never be reused
 * across more than one body with this bridge. */
function createNonMeshShape(
  module: EmbindModule,
  world: EmbindPhysicsWorld,
  component: NonMeshComponent,
): number {
  switch (component.type) {
    case 'platform':
    case 'wall':
    case 'ramp':
      // `angleDeg` on Ramp is informational metadata only, per §4 — `transform.rotation` (already
      // applied generically to every component below) is the sole source of a ramp's actual orientation.
      return world.addShapeBox(...component.halfExtents)
    case 'obstacle': {
      if (component.shape === 'box') {
        return world.addShapeBox(...component.dimensions)
      }
      if (component.shape === 'sphere') {
        const points = buildSpherePoints(component.dimensions[0])
        writeScratchFloats(module, world, Array.from(points))
        return world.addShapeConvexHull(points.length)
      }

      const points = buildCylinderPoints(component.dimensions[0], component.dimensions[2])
      writeScratchFloats(module, world, Array.from(points))
      return world.addShapeConvexHull(points.length)
    }
  }
}

export function registerNativeMapGeometry(
  module: EmbindModule,
  world: EmbindPhysicsWorld,
  map: NativeMapDefinitionV1,
): NativeMapGeometryHandle {
  const bodyIdByComponentId = new Map<string, number>()
  const kinematicComponentIds = new Set(map.movingObjects.map((m) => m.componentId))
  let shapeCount = 0

  for (const component of map.components) {
    if (component.type === 'trigger-volume') continue

    const friction = component.physicalMaterial?.friction ?? DEFAULT_FRICTION
    const restitution = component.physicalMaterial?.restitution ?? DEFAULT_RESTITUTION
    const isKinematic = kinematicComponentIds.has(component.id)

    let shapeId: number
    let placementPos: Vec3
    let placementRotMat = IDENTITY_ROTMAT

    if (component.type === 'ring') {
      const { positions, indices } = buildTorusGeometry(
        component.majorRadius,
        component.minorRadius,
      )
      const rotMat = nativeRotationToRocketSimRotMat(component.transform.rotation)
      writeScratchFloats(module, world, [...positions, ...indices])
      shapeId = world.addShapeTriangleMesh(
        positions.length,
        indices.length,
        component.transform.position[0],
        component.transform.position[1],
        component.transform.position[2],
        rotMat.forward.x,
        rotMat.forward.y,
        rotMat.forward.z,
        rotMat.right.x,
        rotMat.right.y,
        rotMat.right.z,
        rotMat.up.x,
        rotMat.up.y,
        rotMat.up.z,
      )
      // The world transform is already baked into the mesh vertices above — the body itself must sit
      // at the identity transform (rocketSimBridge.ts's addShapeTriangleMesh doc comment).
      placementPos = [0, 0, 0]
    } else {
      shapeId = createNonMeshShape(module, world, component)
      placementPos = component.transform.position
      placementRotMat = nativeRotationToRocketSimRotMat(component.transform.rotation)
    }
    shapeCount += 1

    const placeArgs = [
      shapeId,
      placementPos[0],
      placementPos[1],
      placementPos[2],
      placementRotMat.forward.x,
      placementRotMat.forward.y,
      placementRotMat.forward.z,
      placementRotMat.right.x,
      placementRotMat.right.y,
      placementRotMat.right.z,
      placementRotMat.up.x,
      placementRotMat.up.y,
      placementRotMat.up.z,
      friction,
      restitution,
    ] as const

    const bodyId = isKinematic
      ? world.addKinematicBody(...placeArgs)
      : world.addStaticBody(...placeArgs)
    bodyIdByComponentId.set(component.id, bodyId)
  }

  return { bodyIdByComponentId, shapeCount }
}
