// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { ARENA, buildArenaGeometry } from './arenaGeometry'
import { ARENA_COLLISION, buildArenaCollisionGeometry } from './arenaPhysicsGeometry'

const mesh = buildArenaCollisionGeometry()
const point = (id: number) => [
  mesh.positions[id * 3]!,
  mesh.positions[id * 3 + 1]!,
  mesh.positions[id * 3 + 2]!,
]
const isPlaneEdge = (a: number[], b: number[]) =>
  (a[2] === 0 && b[2] === 0) ||
  (a[2] === ARENA.height && b[2] === ARENA.height) ||
  (a[0] === ARENA.halfWidth && b[0] === ARENA.halfWidth) ||
  (a[0] === -ARENA.halfWidth && b[0] === -ARENA.halfWidth)

describe('Arena collision geometry', () => {
  it('keeps a high-density visual shell and a separate coarser physics mesh', () => {
    expect(buildArenaGeometry().indices.length / 3).toBeGreaterThan(50000)
    expect(buildArenaGeometry().indices.length / 3).toBeLessThan(70000)
    expect(ARENA_COLLISION.curveSegments).toBe(8)
    expect(mesh.indices.length / 3).toBeLessThan(20000)
    expect(mesh.positions.every(Number.isFinite)).toBe(true)
  })
  it('contains finite, non-degenerate triangles and no duplicate native plane surfaces', () => {
    expect(mesh.indices.length % 3).toBe(0)
    for (let i = 0; i < mesh.indices.length; i += 3) {
      const ids = mesh.indices.slice(i, i + 3)
      expect(
        ids.every((id) => Number.isInteger(id) && id >= 0 && id < mesh.positions.length / 3),
      ).toBe(true)
      const [a, b, c] = ids.map((id) => point(id).map(Math.fround))
      const u = b!.map((v, j) => v - a![j]!),
        v = c!.map((x, j) => x - a![j]!)
      expect(
        Math.hypot(
          u[1]! * v[2]! - u[2]! * v[1]!,
          u[2]! * v[0]! - u[0]! * v[2]!,
          u[0]! * v[1]! - u[1]! * v[0]!,
        ),
      ).toBeGreaterThan(0.001)
      expect(
        [
          [0, -ARENA.halfWidth],
          [0, ARENA.halfWidth],
          [2, 0],
          [2, ARENA.height],
        ].some(([axis, value]) => ids.every((id) => point(id)[axis!] === value)),
      ).toBe(false)
    }
  })
  it('has consistent shared-edge winding and no open edges except on a native plane', () => {
    const edges = new Map<
      string,
      {
        a: number
        b: number
        count: number
        direction: number
      }
    >()
    for (let i = 0; i < mesh.indices.length; i += 3)
      for (let j = 0; j < 3; j++) {
        const a = mesh.indices[i + j]!,
          b = mesh.indices[i + ((j + 1) % 3)]!,
          key = `${Math.min(a, b)},${Math.max(a, b)}`
        const e = edges.get(key) ?? { a, b, count: 0, direction: 0 }
        e.count++
        e.direction += a < b ? 1 : -1
        edges.set(key, e)
      }
    for (const e of edges.values()) {
      expect(e.count <= 2 && (e.count !== 2 || e.direction === 0)).toBe(true)
      if (e.count === 1) expect(isPlaneEdge(point(e.a), point(e.b))).toBe(true)
    }
  })
})
