import { ARENA, buildArenaGeometry, USE_ARENA_V2 } from './arenaGeometry'
import type { EmbindModule, EmbindPhysicsWorld, PhysicsWorldBounds } from './rocketSimBridge'
import { buildArenaCollisionGeometryV3 } from './arenaPhysicsGeometry'
import type { ArenaMesh } from './arenaGeometryV2'

/** Experimental physics-only variant. Set false and reload for V2 A/B. */
export const USE_ARENA_COLLISION_V3: boolean = true
/** Native experiment: turn on only after rebuilding the WASM. */
export const USE_ARENA_INTERNAL_EDGES: boolean = true
const useV3 = USE_ARENA_V2 && USE_ARENA_COLLISION_V3

export const ARENA_WORLD_BOUNDS: PhysicsWorldBounds = {
  useCustomBroadphase: false,
  min: [-4500, -6300, -500], max: [4500, 6300, 2500],
  includeDefaultWalls: useV3, wallExtentX: ARENA.halfWidth, wallHeight: ARENA.height,
}

/** The bridge already creates the infinite Z=0 floor; do not register a coincident floor mesh. */
export function registerArenaCollision(module: EmbindModule, world: EmbindPhysicsWorld) {
  return registerArenaCollisionMesh(module, world, useV3 ? buildArenaCollisionGeometryV3() : buildArenaGeometry(), USE_ARENA_INTERNAL_EDGES)
}

/** Used by the offline arena lab as well; caller must select matching world bounds. */
export function registerArenaCollisionMesh(module: EmbindModule, world: EmbindPhysicsWorld, { positions, indices }: ArenaMesh, internalEdges = false) {
  if (internalEdges && !world.setTriangleMeshInternalEdges) {
    throw new Error('Internal-edge experiment requested but WASM bridge has not been rebuilt')
  }
  const count = positions.length + indices.length
  world.ensureScratchFloats(count)
  const scratch = new Float32Array(module.HEAPF32.buffer, world.getScratchPtr(), count)
  scratch.set(positions)
  scratch.set(indices, positions.length)
  let shape: number
  if (internalEdges) world.setTriangleMeshInternalEdges!(true)
  try {
    shape = world.addShapeTriangleMesh(positions.length, indices.length, 0,0,0, 1,0,0, 0,1,0, 0,0,1)
  } finally {
    if (internalEdges) world.setTriangleMeshInternalEdges!(false)
  }
  if (shape < 0) throw new Error('Arena triangle mesh registration failed')
  const body = world.addStaticBody(shape, 0,0,0, 1,0,0, 0,1,0, 0,0,1, 0.6, 0.3)
  if (body < 0) throw new Error('Arena collision body registration failed')
  return body
}
