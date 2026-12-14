import { positiveCorner, backFloorRadius } from '../../physics/arenaGeometry'
import type { ArenaFloorMesh, ArenaMesh } from '../../physics/arenaGeometry'
import { ARENA_VISUAL, type VisualBounds } from './arenaVisual'

type XY = readonly [number, number]
type Sample = { p: XY; n: XY; r: number }
const { bankTopUU: top, bankFootprintUU: footprint } = ARENA_VISUAL
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x))
const smooth = (t: number) => {
  const q = clamp(t, 0, 1)
  return q * q * (3 - 2 * q)
}

/** Nominal wall loop in physics X/Y, CCW. Origin of U is the middle of
 * the positive goal; the only wrap is therefore away from the metal bank. */
export function arenaSurfaceLayout(a: VisualBounds) {
  const corner: Sample[] = positiveCorner().map((p) => ({ p: p.p, n: p.inward, r: p.floorRadius }))
  const reflect = (p: Sample, x: number, y: number): Sample => ({
    p: [p.p[0] * x, p.p[1] * y],
    n: [p.n[0] * x, p.n[1] * y],
    r: p.r,
  })
  const ring: Sample[] = [
    {
      p: [0, a.halfLength],
      n: [0, -1],
      r: backFloorRadius(0),
    },
    ...[...corner].reverse().map((p) => reflect(p, -1, 1)),
    ...corner.map((p) => reflect(p, -1, -1)),
    ...[...corner].reverse().map((p) => reflect(p, 1, -1)),
    ...corner,
  ]
  const starts: number[] = [0]
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!.p,
      q = ring[(i + 1) % ring.length]!.p
    starts.push(starts[i]! + Math.hypot(q[0] - p[0], q[1] - p[1]))
  }
  const length = starts.at(-1)!
  // Fit a whole number of cells to the loop so the grid repeats at the U seam.
  const cell = (target: number) => length / Math.max(1, Math.round(length / target))
  const project = (x: number, y: number) => {
    let best = Infinity,
      u = 0,
      inset = 0,
      r = 0,
      normal: XY = [0, 0],
      q: XY = [0, 0]
    for (let i = 0; i < ring.length; i++) {
      const p = ring[i]!,
        next = ring[(i + 1) % ring.length]!
      const dx = next.p[0] - p.p[0],
        dy = next.p[1] - p.p[1],
        l = starts[i + 1]! - starts[i]!
      const t = clamp(((x - p.p[0]) * dx + (y - p.p[1]) * dy) / (l * l), 0, 1)
      const px = p.p[0] + t * dx,
        py = p.p[1] + t * dy,
        d = (x - px) ** 2 + (y - py) ** 2
      if (d >= best) continue
      best = d
      q = [px, py]
      u = starts[i]! + t * l
      const nx = p.n[0] + t * (next.n[0] - p.n[0]),
        ny = p.n[1] + t * (next.n[1] - p.n[1]),
        n = Math.hypot(nx, ny)
      normal = [nx / n, ny / n]
      inset = (x - px) * normal[0] + (y - py) * normal[1]
      r = p.r + t * (next.r - p.r)
      if (Math.abs(py) >= a.halfLength - 1e-6) r = backFloorRadius(px)
    }
    // Taper the decorative floor apron only at the two open goal mouths.
    const taper =
      Math.abs(q[1]) >= a.halfLength - 1e-6
        ? smooth((Math.abs(q[0]) - (a.goalHalfWidth - 96)) / 160)
        : 1
    const apron = Math.max(0, footprint - r) * taper
    return { u, inset, radius: r, normal, apron, q }
  }
  const uv = (x: number, y: number, z: number): XY => {
    const p = project(x, y),
      r = p.radius
    const arc = r * Math.acos(clamp(1 - z / r, 0, 1)) + Math.max(0, z - r)
    const total = p.apron + (Math.PI * r) / 2 + Math.max(0, top - r)
    // At the toe, floor and wall use the exact same V. On the floor the
    // inner edge is V=0; at the top of the bank V=bankTopUU.
    const distance = z <= 0 ? clamp(p.apron - (p.inset - r), 0, p.apron) : p.apron + arc
    return [p.u, (top * distance) / total]
  }
  return { ring, length, cell, project, uv }
}
export type ArenaSurfaceLayout = ReturnType<typeof arenaSurfaceLayout>

/** Split only the main visual floor fan. The original boundary and goal
 * floor triangles stay in place; the apron occupies part of the existing floor. */
export function claddingFloor(floor: ArenaFloorMesh, layout: ArenaSurfaceLayout) {
  const positions = [...floor.positions],
    indices: number[] = [],
    apron: number[] = [],
    inner = new Map<number, number>()
  const innerId = (id: number) => {
    const cached = inner.get(id)
    if (cached !== undefined) return cached
    const x = positions[id * 3]!,
      y = positions[id * 3 + 1]!,
      z = positions[id * 3 + 2]!,
      p = layout.project(x, y)
    // The true toe can deviate slightly from the fitted normal at corners.
    const d = Math.max(0, p.apron + p.radius - p.inset)
    const next = d < 1e-6 || p.apron < 1e-6 ? id : positions.length / 3
    if (next !== id) positions.push(x + p.normal[0] * d, y + p.normal[1] * d, z)
    inner.set(id, next)
    return next
  }
  const tri = (list: number[], a: number, b: number, c: number) => {
    if (a === b || b === c || a === c) return
    const dx = positions[b * 3]! - positions[a * 3]!,
      dy = positions[b * 3 + 1]! - positions[a * 3 + 1]!
    const ex = positions[c * 3]! - positions[a * 3]!,
      ey = positions[c * 3 + 1]! - positions[a * 3 + 1]!
    if (Math.abs(dx * ey - dy * ex) > 1e-8) list.push(a, b, c)
  }
  const groups = floor.groups.map((g) => {
    const start = indices.length
    for (let i = g.start; i < g.start + g.count; i += 3) {
      const c = floor.indices[i]!,
        a = floor.indices[i + 1]!,
        b = floor.indices[i + 2]!
      if (g.materialIndex !== 0) {
        indices.push(c, a, b)
        continue
      }
      const ia = innerId(a),
        ib = innerId(b)
      tri(indices, c, ia, ib)
      tri(apron, ia, a, b)
      tri(apron, ia, b, ib)
    }
    return {
      start,
      count: indices.length - start,
      materialIndex: g.materialIndex,
    }
  })
  groups.push({
    start: indices.length,
    count: apron.length,
    materialIndex: 3,
  })
  indices.push(...apron)
  return { positions, indices, groups }
}

/** Field paint geometry in UU. Offset along the analytic horizontal normals,
 * rather than drawing truncated X/Z lines. The line joins at every corner. */
export function arenaFieldMarkings(a: VisualBounds, layout: ArenaSurfaceLayout): ArenaMesh {
  const positions: number[] = [],
    indices: number[] = [],
    half = ARENA_VISUAL.lineWidthUU / 2
  const add = (x: number, y: number) => {
    const i = positions.length / 3
    positions.push(x, y, 0)
    return i
  }
  const quad = (p: XY, q: XY, r: XY, s: XY) => {
    const i = add(...p),
      j = add(...q),
      k = add(...r),
      l = add(...s)
    const ccw = (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]) > 0
    indices.push(...(ccw ? [i, j, k, i, k, l] : [i, k, j, i, l, k]))
  }
  const at = (p: Sample, d: number): XY => [p.p[0] + p.n[0] * d, p.p[1] + p.n[1] * d]
  const d = ARENA_VISUAL.fieldLineInsetUU
  for (let i = 0; i < layout.ring.length; i++) {
    const p = layout.ring[i]!,
      q = layout.ring[(i + 1) % layout.ring.length]!
    quad(at(p, d - half), at(q, d - half), at(q, d + half), at(p, d + half))
  }
  // U-shaped goal areas join the endline without extending into the goal.
  const w = ARENA_VISUAL.goalAreaHalfWidthUU,
    end = a.halfLength - d,
    front = end - ARENA_VISUAL.goalAreaDepthUU
  for (const sign of [-1, 1]) {
    const rect = (x0: number, x1: number, y0: number, y1: number) =>
      quad([x0, sign * y0], [x1, sign * y0], [x1, sign * y1], [x0, sign * y1])
    rect(-w - half, w + half, front - half, front + half)
    rect(-w - half, -w + half, front + half, end - half)
    rect(w - half, w + half, front + half, end - half)
  }
  return { positions, indices }
}

/** Duplicate only vertices at the periodic U seam, never the entire mesh.
 * Copy position/normal from originals in the renderer to keep smooth lighting. */
export function unwrapSurfaceUV(mesh: ArenaMesh, layout: ArenaSurfaceLayout) {
  const uv: number[] = [],
    indices = [...mesh.indices],
    duplicates: number[] = []
  for (let i = 0; i < mesh.positions.length; i += 3)
    uv.push(...layout.uv(mesh.positions[i]!, mesh.positions[i + 1]!, mesh.positions[i + 2]!))
  const wrapped = new Map<number, number>()
  for (let i = 0; i < indices.length; i += 3) {
    const ids = indices.slice(i, i + 3),
      us = ids.map((id) => uv[id * 2]!)
    if (Math.max(...us) - Math.min(...us) <= layout.length / 2) continue
    for (let j = 0; j < 3; j++)
      if (us[j]! < layout.length / 2) {
        const id = ids[j]!
        let next = wrapped.get(id)
        if (next === undefined) {
          next = uv.length / 2
          uv.push(uv[id * 2]! + layout.length, uv[id * 2 + 1]!)
          duplicates.push(id)
          wrapped.set(id, next)
        }
        indices[i + j] = next
      }
  }
  return { uv, indices, duplicates }
}
