// @vitest-environment node
//
// This file loads the actual Emscripten/Embind WASM module, which breaks under jsdom's fake
// `http://localhost:3000` origin (see src/physics/freeFall.goldenFixture.test.ts's identical
// directive/comment for the full explanation — same root cause, same fix).

import { describe, expect, it } from 'vitest'
import { createPhysicsWorld, type EmbindModule } from './rocketSimBridge'

const IDENTITY = {
  fwd: [1, 0, 0],
  right: [0, 1, 0],
  up: [0, 0, 1],
} as const

/** Writes `floats` into the world's scratch buffer (growing it first) and returns the written count. */
function writeScratch(
  module: EmbindModule,
  world: {
    ensureScratchFloats(n: number): void
    getScratchPtr(): number
  },
  floats: number[],
): void {
  world.ensureScratchFloats(floats.length)
  const view = new Float32Array(module.HEAPF32.buffer, world.getScratchPtr(), floats.length)
  view.set(floats)
}

/** Flat 4-corner rectangle (2 triangles) lying in the local XY plane, facing local +Z. */
const FLAT_RECT_VERTS = [-300, -300, 0, 300, -300, 0, 300, 300, 0, -300, 300, 0]
const FLAT_RECT_INDICES = [0, 1, 2, 0, 2, 3]

describe('rocketSimBridge — native static/kinematic geometry', () => {
  it('registers a box shape and attaches it as a static body', async () => {
    const { world } = await createPhysicsWorld(120)
    try {
      const shapeId = world.addShapeBox(300, 300, 50)
      expect(shapeId).toBeGreaterThanOrEqual(0)
      const bodyId = world.addStaticBody(
        shapeId,
        0,
        0,
        450,
        ...IDENTITY.fwd,
        ...IDENTITY.right,
        ...IDENTITY.up,
        0.6,
        0.3,
      )
      expect(bodyId).toBeGreaterThanOrEqual(0)
    } finally {
      world.delete()
    }
  })

  it('registers a triangle-mesh shape via the scratch buffer and attaches it as a static body', async () => {
    const { module, world } = await createPhysicsWorld(120)
    try {
      writeScratch(module, world, [...FLAT_RECT_VERTS, ...FLAT_RECT_INDICES])
      // The world transform is baked into the shape itself here (0,0,500) — the body below must then
      // be placed at the IDENTITY transform, never a real one (see addShapeTriangleMesh's doc comment:
      // a real RocketSim broadphase bug, confirmed via scripts/physics/scenarios/
      // resting-on-triangle-mesh.json free-falling straight through before this fix).
      const shapeId = world.addShapeTriangleMesh(
        FLAT_RECT_VERTS.length,
        FLAT_RECT_INDICES.length,
        0,
        0,
        500,
        ...IDENTITY.fwd,
        ...IDENTITY.right,
        ...IDENTITY.up,
      )
      const bodyId = world.addStaticBody(
        shapeId,
        0,
        0,
        0,
        ...IDENTITY.fwd,
        ...IDENTITY.right,
        ...IDENTITY.up,
        0.6,
        0.3,
      )
      expect(bodyId).toBeGreaterThanOrEqual(0)
    } finally {
      world.delete()
    }
  })

  it('registers a convex hull shape via the scratch buffer', async () => {
    const { module, world } = await createPhysicsWorld(120)
    try {
      // 8 corners of a 200x200x200 box, as a point cloud (not pre-built as a btBoxShape) — exercises
      // the hull-building path (addPoint + optimizeConvexHull), distinct from addShapeBox.
      const points: number[] = []
      for (const x of [-100, 100])
        for (const y of [-100, 100]) for (const z of [-100, 100]) points.push(x, y, z)
      writeScratch(module, world, points)
      const shapeId = world.addShapeConvexHull(points.length)
      const bodyId = world.addStaticBody(
        shapeId,
        0,
        0,
        450,
        ...IDENTITY.fwd,
        ...IDENTITY.right,
        ...IDENTITY.up,
        0.6,
        0.3,
      )
      expect(bodyId).toBeGreaterThanOrEqual(0)
    } finally {
      world.delete()
    }
  })

  it('composes an existing shape into a compound shape and attaches it as a static body', async () => {
    const { module, world } = await createPhysicsWorld(120)
    try {
      const childShapeId = world.addShapeBox(300, 300, 50)
      // One child, at the compound's own local origin, identity orientation: [shapeId, pos xyz, fwd xyz, right xyz, up xyz].
      writeScratch(module, world, [
        childShapeId,
        0,
        0,
        0,
        ...IDENTITY.fwd,
        ...IDENTITY.right,
        ...IDENTITY.up,
      ])
      const compoundShapeId = world.addCompoundShape(1)
      const bodyId = world.addStaticBody(
        compoundShapeId,
        0,
        0,
        450,
        ...IDENTITY.fwd,
        ...IDENTITY.right,
        ...IDENTITY.up,
        0.6,
        0.3,
      )
      expect(bodyId).toBeGreaterThanOrEqual(0)
    } finally {
      world.delete()
    }
  })

  it('registers a kinematic body and updates its transform across ticks without throwing', async () => {
    const { world } = await createPhysicsWorld(120)
    try {
      world.spawnCarOctane()
      const shapeId = world.addShapeBox(300, 300, 50)
      const bodyId = world.addKinematicBody(
        shapeId,
        0,
        0,
        450,
        ...IDENTITY.fwd,
        ...IDENTITY.right,
        ...IDENTITY.up,
        0.6,
        0.3,
      )
      world.step(1)
      world.setKinematicTransform(
        bodyId,
        0,
        0,
        480,
        ...IDENTITY.fwd,
        ...IDENTITY.right,
        ...IDENTITY.up,
      )
      world.step(1)
    } finally {
      world.delete()
    }
  })

  it('creates and tears down repeated worlds with mixed static/kinematic geometry without throwing', async () => {
    for (let i = 0; i < 10; i++) {
      const { module, world } = await createPhysicsWorld(120)

      const boxShapeId = world.addShapeBox(300, 300, 50)
      world.addStaticBody(
        boxShapeId,
        0,
        0,
        450,
        ...IDENTITY.fwd,
        ...IDENTITY.right,
        ...IDENTITY.up,
        0.6,
        0.3,
      )

      writeScratch(module, world, [...FLAT_RECT_VERTS, ...FLAT_RECT_INDICES])
      const meshShapeId = world.addShapeTriangleMesh(
        FLAT_RECT_VERTS.length,
        FLAT_RECT_INDICES.length,
        600,
        0,
        500,
        ...IDENTITY.fwd,
        ...IDENTITY.right,
        ...IDENTITY.up,
      )
      world.addStaticBody(
        meshShapeId,
        0,
        0,
        0,
        ...IDENTITY.fwd,
        ...IDENTITY.right,
        ...IDENTITY.up,
        0.6,
        0.3,
      )

      const compoundChildId = world.addShapeBox(300, 300, 50)
      writeScratch(module, world, [
        compoundChildId,
        0,
        0,
        0,
        ...IDENTITY.fwd,
        ...IDENTITY.right,
        ...IDENTITY.up,
      ])
      const compoundShapeId = world.addCompoundShape(1)
      world.addStaticBody(
        compoundShapeId,
        1200,
        0,
        450,
        ...IDENTITY.fwd,
        ...IDENTITY.right,
        ...IDENTITY.up,
        0.6,
        0.3,
      )

      const kinematicShapeId = world.addShapeBox(300, 300, 50)
      const kinematicBodyId = world.addKinematicBody(
        kinematicShapeId,
        0,
        1200,
        450,
        ...IDENTITY.fwd,
        ...IDENTITY.right,
        ...IDENTITY.up,
        0.6,
        0.3,
      )

      world.spawnCarOctane()
      world.step(5)
      world.setKinematicTransform(
        kinematicBodyId,
        0,
        1200,
        470,
        ...IDENTITY.fwd,
        ...IDENTITY.right,
        ...IDENTITY.up,
      )
      world.step(5)

      world.delete()
    }
  })
})
