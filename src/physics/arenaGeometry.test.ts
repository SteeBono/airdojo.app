// @vitest-environment node
import { describe, expect, it } from 'vitest'
import {
  ARENA,
  buildArenaGeometry,
  buildArenaVisualFloor,
  positiveCorner,
  floorInset,
  ceilingInset,
  backFloorRadius,
  goalOpeningHalfWidth,
  goalFloorHeight,
  goalRearY,
  isArenaSafeBallCenter,
  type ArenaMesh,
} from './arenaGeometry'

const mesh = buildArenaGeometry(),
  floor = buildArenaVisualFloor()
const point = (m: ArenaMesh, i: number) =>
  [m.positions[i * 3]!, m.positions[i * 3 + 1]!, m.positions[i * 3 + 2]!] as const
const key = (p: readonly number[]) => p.map((x) => Math.round(x * 1e4)).join(',')
function inspect(m: ArenaMesh) {
  const edges = new Map<
    string,
    {
      a: number
      b: number
      count: number
      direction: number
    }
  >()
  let minArea = Infinity
  const used = new Set<number>()
  for (let i = 0; i < m.indices.length; i += 3) {
    const ids = [m.indices[i]!, m.indices[i + 1]!, m.indices[i + 2]!] as const
    ids.forEach((id) => used.add(id))
    const [a, b, c] = ids.map((id) => point(m, id).map(Math.fround))
    const u = b!.map((v, j) => v - a![j]!),
      v = c!.map((x, j) => x - a![j]!)
    minArea = Math.min(
      minArea,
      Math.hypot(
        u[1]! * v[2]! - u[2]! * v[1]!,
        u[2]! * v[0]! - u[0]! * v[2]!,
        u[0]! * v[1]! - u[1]! * v[0]!,
      ),
    )
    for (let j = 0; j < 3; j++) {
      const a = ids[j]!,
        b = ids[(j + 1) % 3]!,
        k = `${Math.min(a, b)},${Math.max(a, b)}`
      const e = edges.get(k) ?? { a, b, count: 0, direction: 0 }
      e.count++
      e.direction += a < b ? 1 : -1
      edges.set(k, e)
    }
  }
  const boundary = [...edges.values()].filter((e) => e.count === 1)
  const boundaryKeys = boundary
    .map((e) => [key(point(m, e.a)), key(point(m, e.b))].sort().join('|'))
    .sort()
  return { edges, boundary, boundaryKeys, minArea, used }
}
const shellTopology = inspect(mesh),
  floorTopology = inspect(floor)

describe('Procedural arena', () => {
  it('uses the intended bounds and indexed, finite, Float32-safe triangles', () => {
    const p = mesh.positions
    expect(p.every(Number.isFinite)).toBe(true)
    expect(mesh.indices.length % 3).toBe(0)
    expect(mesh.indices.every((i) => Number.isInteger(i) && i >= 0 && i < p.length / 3)).toBe(true)
    expect(shellTopology.used.size).toBe(p.length / 3)
    expect(shellTopology.minArea).toBeGreaterThan(0.001)
    const min = [Infinity, Infinity, Infinity],
      max = [-Infinity, -Infinity, -Infinity]
    for (let i = 0; i < p.length; i++) {
      const k = i % 3
      min[k] = Math.min(min[k]!, p[i]!)
      max[k] = Math.max(max[k]!, p[i]!)
    }
    expect(min).toEqual([-4096, -6000, 0])
    expect(max).toEqual([4096, 6000, 2048])
    expect(mesh.indices.length / 3).toBeLessThan(70000)
  })
  it('has a single open floor boundary and consistent winding on every shared edge', () => {
    expect(
      [...shellTopology.edges.values()].every(
        (e) => e.count <= 2 && (e.count !== 2 || e.direction === 0),
      ),
    ).toBe(true)
    const adj = new Map<number, number[]>()
    for (const { a, b } of shellTopology.boundary) {
      for (const id of [a, b]) {
        const [, y, z] = point(mesh, id)
        expect(z).toBeCloseTo(goalFloorHeight(y), 8)
      }
      adj.set(a, [...(adj.get(a) ?? []), b])
      adj.set(b, [...(adj.get(b) ?? []), a])
    }
    expect([...adj.values()].every((v) => v.length === 2)).toBe(true)
    const seen = new Set<number>(),
      queue = [adj.keys().next().value!]
    while (queue.length) {
      const v = queue.pop()!
      if (seen.has(v)) continue
      seen.add(v)
      queue.push(...adj.get(v)!)
    }
    expect(seen.size).toBe(adj.size)
    expect(mesh.positions.length / 3 - shellTopology.edges.size + mesh.indices.length / 3).toBe(1)
  })
  it('welds the separate visual floor exactly to the shell footprint', () => {
    expect(floorTopology.boundaryKeys).toEqual(shellTopology.boundaryKeys)
    expect(floorTopology.minArea).toBeGreaterThan(0.001)
    expect(
      [...floorTopology.edges.values()].every(
        (e) => e.count <= 2 && (e.count !== 2 || e.direction === 0),
      ),
    ).toBe(true)
    expect(floor.groups.map((g) => g.materialIndex)).toEqual([0, 1, 2])
    expect(floor.groups.reduce((n, g) => n + g.count, 0)).toBe(floor.indices.length)
    for (let i = 0; i < floor.indices.length; i += 3) {
      const a = point(floor, floor.indices[i]!),
        b = point(floor, floor.indices[i + 1]!),
        c = point(floor, floor.indices[i + 2]!)
      expect((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])).toBeGreaterThan(0)
    }
  })
  it('preserves left/right and front/back symmetry of the vertex set', () => {
    const vertices = new Set<string>()
    for (let i = 0; i < mesh.positions.length / 3; i++) vertices.add(key(point(mesh, i)))
    for (let i = 0; i < mesh.positions.length / 3; i++) {
      const [x, y, z] = point(mesh, i)
      expect(vertices.has(key([-x, y, z])) && vertices.has(key([x, -y, z]))).toBe(true)
    }
  })
  it('uses tangent Bézier transitions, a 45 degree diagonal, and a late lower-bank blend', () => {
    const p = positiveCorner(),
      end = ARENA.cornerSegments,
      diag = end + ARENA.diagonalSegments
    expect(p[0]!.p).toEqual([4096, 3584])
    expect(p.at(-1)!.p).toEqual([2560, 5120])
    expect(p[end]!.p).toEqual([3840, 4224])
    expect(p[diag]!.p).toEqual([3200, 4864])
    for (let i = end; i <= diag; i++) {
      expect(p[i]!.p[0] + p[i]!.p[1]).toBeCloseTo(8064)
      expect(p[i]!.floorRadius).toBeCloseTo(256)
      expect(p[i]!.inward[0]).toBeCloseTo(-Math.SQRT1_2)
      expect(p[i]!.inward[1]).toBeCloseTo(-Math.SQRT1_2)
    }
    expect(p.at(-1)!.floorRadius).toBeCloseTo(160)
  })
  it('reconstructs the lower and upper wall banks with the measured radii', () => {
    expect(floorInset(0, 256)).toBe(256)
    expect(floorInset(256, 256)).toBe(0)
    expect(floorInset(160, 160)).toBe(0)
    expect(ceilingInset(1536)).toBe(0)
    expect(ceilingInset(2048)).toBe(512)
    expect(backFloorRadius(1000)).toBeCloseTo(98)
    expect(backFloorRadius(1500)).toBeCloseTo(160)
  })
  it('rounds the goal opening, rear and roof, without a second ground plane', () => {
    expect(goalOpeningHalfWidth(0)).toBe(800)
    expect(goalOpeningHalfWidth(96)).toBe(896)
    expect(goalOpeningHalfWidth(544)).toBe(896)
    expect(goalOpeningHalfWidth(640)).toBe(800)
    expect(goalRearY(0)).toBe(5760)
    expect(goalRearY(256)).toBe(6000)
    expect(goalRearY(640)).toBeCloseTo(5344)
    for (let i = 0; i < mesh.indices.length; i += 3)
      expect(
        [mesh.indices[i]!, mesh.indices[i + 1]!, mesh.indices[i + 2]!].some(
          (id) => point(mesh, id)[2] > 0,
        ),
      ).toBe(true)
  })
  it('keeps safe free-play ball commands in the central polygon, outside banks and goal tunnels', () => {
    expect(isArenaSafeBallCenter(0, 0, 100, 91.25)).toBe(true)
    expect(isArenaSafeBallCenter(3000, 0, 100, 91.25)).toBe(true)
    expect(isArenaSafeBallCenter(4000, 0, 100, 91.25)).toBe(false)
    expect(isArenaSafeBallCenter(3800, 4800, 100, 91.25)).toBe(false)
    expect(isArenaSafeBallCenter(0, 5200, 100, 91.25)).toBe(false)
    expect(isArenaSafeBallCenter(0, 0, 1900, 91.25)).toBe(false)
  })
})
