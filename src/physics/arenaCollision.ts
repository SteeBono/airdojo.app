import { ARENA, buildArenaGeometry } from './arenaGeometry'
import type { EmbindModule, EmbindPhysicsWorld, PhysicsWorldBounds } from './rocketSimBridge'

export const ARENA_WORLD_BOUNDS: PhysicsWorldBounds = {
  useCustomBroadphase: false,
  min: [-4500, -6300, -500], max: [4500, 6300, 2500],
  includeDefaultWalls: false, wallExtentX: ARENA.halfWidth, wallHeight: ARENA.height,
}

/** The bridge already creates the infinite Z=0 floor; do not register a coincident floor mesh. */
export function registerArenaCollision(module: EmbindModule, world: EmbindPhysicsWorld) {
  const { positions, indices } = buildArenaGeometry()
  const count = positions.length + indices.length
  world.ensureScratchFloats(count)
  const scratch = new Float32Array(module.HEAPF32.buffer, world.getScratchPtr(), count)
  scratch.set(positions)
  scratch.set(indices, positions.length)
  const shape = world.addShapeTriangleMesh(positions.length, indices.length, 0,0,0, 1,0,0, 0,1,0, 0,0,1)
  if (shape < 0) throw new Error('Arena triangle mesh registration failed')
  const body = world.addStaticBody(shape, 0,0,0, 1,0,0, 0,1,0, 0,0,1, 0.6, 0.3)
  if (body < 0) throw new Error('Arena collision body registration failed')
  return body
}
