// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { registerArenaCollisionMesh } from './arenaCollision'
import type { EmbindModule, EmbindPhysicsWorld } from './rocketSimBridge'

const mesh = { positions: [0, 0, 0, 1, 0, 0, 0, 1, 0], indices: [0, 1, 2] }
function mockWorld(hasAPI = true, fail = false) {
  const calls: string[] = []
  const module = { HEAPF32: new Float32Array(32) } as EmbindModule
  const world = {
    ensureScratchFloats() {},
    getScratchPtr() {
      return 0
    },
    ...(hasAPI
      ? {
          setTriangleMeshInternalEdges(v: boolean) {
            calls.push(`edges:${v}`)
          },
        }
      : {}),
    addShapeTriangleMesh() {
      calls.push('shape')
      if (fail) throw Error('shape failed')
      return 0
    },
    addStaticBody() {
      calls.push('body')
      return 0
    },
  } as unknown as EmbindPhysicsWorld
  return { calls, module, world }
}
describe('arena internal-edge opt-in', () => {
  it('does not change old bridge calls by default', () => {
    const { calls, module, world } = mockWorld(false)
    expect(registerArenaCollisionMesh(module, world, mesh)).toBe(0)
    expect(calls).toEqual(['shape', 'body'])
  })
  it('scope is limited to creating the arena mesh', () => {
    const { calls, module, world } = mockWorld()
    registerArenaCollisionMesh(module, world, mesh, true)
    expect(calls).toEqual(['edges:true', 'shape', 'edges:false', 'body'])
  })
  it('resets the option when shape creation fails', () => {
    const { calls, module, world } = mockWorld(true, true)
    expect(() => registerArenaCollisionMesh(module, world, mesh, true)).toThrow('shape failed')
    expect(calls).toEqual(['edges:true', 'shape', 'edges:false'])
  })
  it('explicit request cannot silently use an old WASM', () => {
    const { calls, module, world } = mockWorld(false)
    expect(() => registerArenaCollisionMesh(module, world, mesh, true)).toThrow(
      'has not been rebuilt',
    )
    expect(calls).toEqual([])
  })
})
