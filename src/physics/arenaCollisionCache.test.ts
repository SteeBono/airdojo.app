// @vitest-environment node
import { describe, expect, it, vi } from 'vitest'
import { buildArenaCollisionGeometry } from './arenaPhysicsGeometry'
import { prewarmArenaCollisionGeometry, registerArenaCollision } from './arenaCollision'
import type { EmbindModule, EmbindPhysicsWorld } from './rocketSimBridge'

describe('cached arena collision data', () => {
  it('copies exactly the original geometry into each independently owned world', () => {
    const { positions, indices } = buildArenaCollisionGeometry()
    const expected = Float32Array.from([...positions, ...indices])
    prewarmArenaCollisionGeometry()
    for (let i = 0; i < 2; i++) {
      const heap = new Float32Array(expected.length)
      const module = { HEAPF32: heap } as unknown as EmbindModule
      const addShape = vi.fn(() => 7)
      const addBody = vi.fn(() => 9)
      const internalEdges = vi.fn()
      const world = {
        ensureScratchFloats: vi.fn(),
        getScratchPtr: () => 0,
        setTriangleMeshInternalEdges: internalEdges,
        addShapeTriangleMesh: addShape,
        addStaticBody: addBody,
      } as unknown as EmbindPhysicsWorld
      expect(registerArenaCollision(module, world)).toBe(9)
      expect(heap.every((value, index) => value === expected[index])).toBe(true)
      expect(addShape).toHaveBeenCalledTimes(1)
      expect(addBody).toHaveBeenCalledTimes(1)
      expect(internalEdges.mock.calls).toEqual([[true], [false]])
      heap.fill(0) // Native scratch changes must never modify the next world's source data.
    }
  }, 15_000)
})
