/** Independent procedural standard arena, RocketSim UU (X/Y horizontal, Z up).
 * Dimensions are reference-derived; goal junctions and local radii are approximations.
 * Default visual shell; collision variants may use coarser tessellation. No captured assets. */
export const ARENA = {
  halfWidth: 4096,
  halfLength: 5120,
  height: 2048,
  cornerExtent: 1536,
  floorRadius: 256,
  backFloorRadius: 160,
  ceilingRadius: 512,
  goalHalfWidth: 896,
  goalHeight: 640,
  goalDepth: 880,
  goalSideRadius: 96,
  goalRearRadius: 240,
  goalRearCenterHeight: 256,
  goalRearCenterY: 5760,
  goalRoofEndY: 5344,
  curveSegments: 32,
  cornerSegments: 24,
  diagonalSegments: 8,
} as const

/** Raised goal floor and curved upper rear transition. */
export const GOAL_GEOMETRY = {
  rampStartY: 5355,
  rampRise: 16,
  upperBlendStart: 420,
  upperBlendEnd: 500,
} as const

export function goalFloorHeight(y: number) {
  const { rampStartY, rampRise } = GOAL_GEOMETRY
  return (
    rampRise *
    Math.max(0, Math.min(1, (Math.abs(y) - rampStartY) / (ARENA.goalRearCenterY - rampStartY)))
  )
}

type XY = readonly [number, number]
type Point = readonly [number, number, number]
export interface ArenaMesh {
  positions: number[]
  indices: number[]
}
interface PerimeterPoint {
  p: XY
  inward: XY
  floorRadius: number
  mouth?: 1 | -1
}
const a = ARENA
const GOAL_FLAT_HALF_WIDTH = a.goalHalfWidth - a.goalSideRadius
const GOAL_ARCH_TOP = a.goalHeight - a.goalSideRadius
const CEILING_START = a.height - a.ceilingRadius
const clamp = (x: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, x))
const smooth = (t: number) => {
  const q = clamp(t, 0, 1)
  return q * q * (3 - 2 * q)
}
const mix = (x: number, y: number, t: number) => x + (y - x) * t
export function floorInset(z: number, r: number) {
  return z >= r ? 0 : r - Math.sqrt(Math.max(0, r * r - (r - z) ** 2))
}
export function ceilingInset(z: number) {
  const r = a.ceilingRadius,
    start = a.height - r
  return z <= start ? 0 : r - Math.sqrt(Math.max(0, r * r - (z - start) ** 2))
}
/** Rear wall banks become shallower near the goal posts. Knots are approximate. */
export function backFloorRadius(x: number) {
  const u = Math.abs(x)
  const knots = [
    [896, 96],
    [1000, 98],
    [1100, 115],
    [1250, 150],
    [1500, 160],
  ] as const
  for (let i = 1; i < knots.length; i++) {
    const [x0, r0] = knots[i - 1]!,
      [x1, r1] = knots[i]!
    if (u <= x1) return mix(r0, r1, smooth((u - x0) / (x1 - x0)))
  }
  return a.backFloorRadius
}
export function goalOpeningHalfWidth(z: number) {
  const r = a.goalSideRadius,
    h = a.goalHeight
  const dz = Math.max(r - z, z - (h - r), 0)
  return a.goalHalfWidth - r + Math.sqrt(Math.max(0, r * r - dz * dz))
}

/** CCW in the +X,+Y quadrant: side -> back. Both Béziers meet the diagonal tangentially. */
export function positiveCorner(): PerimeterPoint[] {
  const points: PerimeterPoint[] = []
  const add = (p: XY, d: XY, t: number) => {
    const len = Math.hypot(...d)
    points.push({
      p,
      inward: [-d[1] / len, d[0] / len], // Reference sections keep R256 through the diagonal; the back-wall blend
      // starts only at the final Bézier.
      floorRadius: mix(a.floorRadius, a.backFloorRadius, smooth((t - 2 / 3) * 3)),
    })
  }
  const bezier = (p: XY, q: XY, r: XY, t: number, progress: number) => {
    const s = 1 - t
    add(
      [
        s * s * p[0] + 2 * s * t * q[0] + t * t * r[0],
        s * s * p[1] + 2 * s * t * q[1] + t * t * r[1],
      ],
      [
        2 * s * (q[0] - p[0]) + 2 * t * (r[0] - q[0]),
        2 * s * (q[1] - p[1]) + 2 * t * (r[1] - q[1]),
      ],
      progress,
    )
  }
  for (let i = 0; i <= a.cornerSegments; i++) {
    const t = i / a.cornerSegments
    bezier([4096, 3584], [4096, 3968], [3840, 4224], t, t / 3)
  }
  for (let i = 1; i <= a.diagonalSegments; i++) {
    const t = i / a.diagonalSegments
    add([3840 - 640 * t, 4224 + 640 * t], [-1, 1], (1 + t) / 3)
  }
  for (let i = 1; i <= a.cornerSegments; i++) {
    const t = i / a.cornerSegments
    bezier([3200, 4864], [2944, 5120], [2560, 5120], t, (2 + t) / 3)
  }
  return points
}
const corner = positiveCorner()
const REAR_X = [1500, 1400, 1300, 1250, 1200, 1150, 1100, 1050, 1000, 950, 900] as const
/** Goal mouth is a skipped edge chain below the lintel; above it this is an ordinary wall. */
function perimeter(z: number, sideSegments = 1): PerimeterPoint[] {
  const width = z <= a.goalHeight ? goalOpeningHalfWidth(z) : goalOpeningHalfWidth(a.goalHeight)
  const rear: PerimeterPoint[] = []
  const back = (x: number, mouth?: 1 | -1): PerimeterPoint => ({
    p: [x, a.halfLength],
    inward: [0, -1],
    floorRadius: backFloorRadius(x),
    ...(mouth === undefined ? {} : { mouth }),
  })
  for (const x of REAR_X) rear.push(back(x))
  // 16 equally spaced segments across the mouth, matching goal ceiling tessellation.
  for (let i = 0; i <= 16; i++) rear.push(back(width * (1 - i / 8), i < 16 ? 1 : undefined))
  for (const x of [...REAR_X].reverse()) rear.push(back(-x))
  const reflect = (p: PerimeterPoint, sx: number, sy: number): PerimeterPoint => ({
    p: [p.p[0] * sx, p.p[1] * sy],
    inward: [p.inward[0] * sx, p.inward[1] * sy],
    floorRadius: p.floorRadius,
    ...(p.mouth === undefined ? {} : { mouth: sy as 1 | -1 }),
  })
  const straightLeft: PerimeterPoint[] = Array.from({ length: sideSegments - 1 }, (_, i) => ({
    p: [-a.halfWidth, (a.halfLength - a.cornerExtent) * (1 - (2 * (i + 1)) / sideSegments)],
    inward: [1, 0],
    floorRadius: a.floorRadius,
  }))
  return [
    ...corner,
    ...rear,
    ...[...corner].reverse().map((p) => reflect(p, -1, 1)),
    ...straightLeft,
    ...corner.map((p) => reflect(p, -1, -1)),
    ...rear.map((p) => reflect(p, -1, -1)),
    ...[...corner].reverse().map((p) => reflect(p, 1, -1)),
    ...straightLeft.map((p) => reflect(p, -1, -1)),
  ]
}
// Conservative central field only: the goal opening is considered closed for
// teleport commands. The inset margin bounds the largest lower/upper bank.
const safePerimeter = perimeter(a.goalHeight)
export function isArenaSafeBallCenter(
  x: number,
  y: number,
  z: number,
  radius: number,
  fullHeight = false,
) {
  const top = fullHeight ? a.height : CEILING_START
  if (![x, y, z, radius].every(Number.isFinite) || radius <= 0 || z < radius || z > top - radius)
    return false
  // Extra clearance for the coarser collision tessellation.
  const margin =
    radius +
    floorInset(z - radius, a.floorRadius) +
    ceilingInset(z + radius) +
    (fullHeight ? 12 : 2)
  for (let i = 0; i < safePerimeter.length; i++) {
    const [px, py] = safePerimeter[i]!.p,
      [qx, qy] = safePerimeter[(i + 1) % safePerimeter.length]!.p
    const dx = qx - px,
      dy = qy - py
    if ((dx * (y - py) - dy * (x - px)) / Math.hypot(dx, dy) < margin) return false
  }
  return true
}
function worldPoint(p: PerimeterPoint, z: number): Point {
  const d = floorInset(z, p.floorRadius) + ceilingInset(z)
  return [p.p[0] + p.inward[0] * d, p.p[1] + p.inward[1] * d, z]
}
/** Sample the lower goal arch with the same angles as the main lower wall band.
 * Other goal rows are sampled in their own curved bands, not broadcast across the field. */
function goalHeights(curveSegments: number) {
  const key = [a.goalSideRadius, a.goalRearCenterHeight, GOAL_ARCH_TOP, a.goalHeight, goalSlope.z]
  const candidates: number[] = []
  for (let i = 1; i < curveSegments; i++) {
    const t = (i * Math.PI) / (2 * curveSegments)
    const lower = a.goalRearCenterHeight * (1 - Math.cos(t))
    const upper = a.goalRearCenterHeight + a.goalRearRadius * Math.sin(t)
    if (lower > a.goalSideRadius) candidates.push(lower)
    if (upper < goalSlope.z) candidates.push(upper)
    candidates.push(GOAL_ARCH_TOP + a.goalSideRadius * Math.sin(t))
  }
  for (let i = 1; i < 8; i++) candidates.push(mix(goalSlope.z, GOAL_ARCH_TOP, i / 8))
  for (const z of candidates.sort((x, y) => x - y))
    if (key.every((k) => Math.abs(k - z) > 0.25)) key.push(z)
  const lower = Array.from(
    { length: curveSegments },
    (_, i) => a.goalSideRadius * (1 - Math.cos((i * Math.PI) / (2 * curveSegments))),
  )
  return [...lower, ...key.sort((x, y) => x - y)]
}

/** Geometry is welded at shared boundaries (not by approximate nearest-neighbour merging). */
class MeshBuilder {
  positions: number[] = []
  indices: number[] = []
  private ids = new Map<string, number>()
  add(p: Point) {
    const key = p.map((v) => Math.round(v * 1e6)).join(',')
    const old = this.ids.get(key)
    if (old !== undefined) return old
    const id = this.positions.length / 3
    this.positions.push(...p)
    this.ids.set(key, id)
    return id
  }
  tri(a: number, b: number, c: number) {
    if (a === b || b === c || a === c) return
    const p = this.positions
    const ux = p[b * 3]! - p[a * 3]!,
      uy = p[b * 3 + 1]! - p[a * 3 + 1]!,
      uz = p[b * 3 + 2]! - p[a * 3 + 2]!
    const vx = p[c * 3]! - p[a * 3]!,
      vy = p[c * 3 + 1]! - p[a * 3 + 1]!,
      vz = p[c * 3 + 2]! - p[a * 3 + 2]!
    if (Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx) < 1e-8) return
    this.indices.push(a, b, c)
  }
  quad(a: number, b: number, c: number, d: number) {
    this.tri(a, b, c)
    this.tri(a, c, d)
  }
  mesh(): ArenaMesh {
    // Mouth vertices omitted below the lintel are intentionally unreferenced.
    // Compact the array before sending it to WASM or the GPU.
    const remap = new Int32Array(this.positions.length / 3).fill(-1)
    const positions: number[] = [],
      indices: number[] = []
    for (const old of this.indices) {
      let id = remap[old]!
      if (id < 0) {
        id = positions.length / 3
        remap[old] = id
        positions.push(
          this.positions[old * 3]!,
          this.positions[old * 3 + 1]!,
          this.positions[old * 3 + 2]!,
        )
      }
      indices.push(id)
    }
    return { positions, indices }
  }
}
// Rounded goal rear in a vertical centre section, tangent to a sloped roof.
const goalSlope = (() => {
  const d = a.goalRearCenterY - a.goalRoofEndY,
    h = a.goalHeight - a.goalRearCenterHeight,
    r = a.goalRearRadius
  // Tangent from (roofEndY,goalHeight) to the circle, choose the upper/rear contact.
  const L2 = d * d + h * h
  const q = Math.sqrt(L2 - r * r)
  const cy = (-d * r * r + h * r * q) / L2
  const cz = (h * r * r + d * r * q) / L2
  return {
    z: a.goalRearCenterHeight + cz,
    y: a.goalRearCenterY + cy,
    slope: (a.goalRoofEndY - a.goalRearCenterY - cy) / (a.goalHeight - a.goalRearCenterHeight - cz),
  }
})()
export function goalRearY(z: number) {
  if (z >= goalSlope.z) return a.goalRoofEndY + goalSlope.slope * (z - a.goalHeight)
  // The rear ellipse lifts the lower rows at the goal ramp,
  // preserving the rear centre and smoothly reducing the lift toward it.
  const rz = z < a.goalRearCenterHeight ? a.goalRearCenterHeight : a.goalRearRadius
  const d = clamp((z - a.goalRearCenterHeight) / rz, -1, 1)
  return a.goalRearCenterY + a.goalRearRadius * Math.sqrt(Math.max(0, 1 - d * d))
}
/** CCW positive goal extension, right mouth -> back -> left mouth. The opposite goal is a 180° rotation. */
function goalRow(z: number, sign: 1 | -1): Point[] {
  const w = goalOpeningHalfWidth(z),
    mouthY = a.halfLength - floorInset(z, backFloorRadius(w))
  const rear = goalRearY(z),
    rx = w - (a.goalHalfWidth - a.goalSideRadius)
  // Approximation of rounded rear plan corners; narrower at floor/roof junctions.
  const dyDz =
    (goalRearY(Math.min(a.goalHeight, z + 0.1)) - goalRearY(Math.max(0, z - 0.1))) /
    (Math.min(a.goalHeight, z + 0.1) - Math.max(0, z - 0.1))
  const ry = Math.min(rx * Math.hypot(1, clamp(dyDz, -4, 4)), Math.max(0, (rear - mouthY) * 0.7))
  // Use a fixed transverse fillet radius for the inclined upper rear surface.
  // Its longitudinal projection grows with the roof slope, not with the
  // shrinking arch width. Keep the existing lower corner model.
  const upperWeight = smooth(
    (z - GOAL_GEOMETRY.upperBlendStart) /
      (GOAL_GEOMETRY.upperBlendEnd - GOAL_GEOMETRY.upperBlendStart),
  )
  const cornerY = (t: number) => {
    if (upperWeight === 0) return rear - ry + ry * Math.sin(t)
    const lateral = rx * Math.cos(t)
    const sag = a.goalSideRadius - Math.sqrt(Math.max(0, a.goalSideRadius ** 2 - lateral ** 2))
    const projected = Math.min(
      sag * Math.hypot(1, clamp(dyDz, -4, 4)),
      Math.max(0, (rear - mouthY) * 0.7),
    )
    return rear - mix(ry * (1 - Math.sin(t)), projected, upperWeight)
  }
  const sideEndY = cornerY(0)
  const rampY = clamp(GOAL_GEOMETRY.rampStartY, mouthY, sideEndY)
  const p: Point[] = [[w, mouthY, z]]
  p.push([w, mouthY, z])
  p.push([w, rampY, z])
  for (let i = 0; i <= 12; i++) {
    const t = (i * Math.PI) / 24
    p.push([w - rx + rx * Math.cos(t), cornerY(t), z])
  }
  for (let i = 1; i < 16; i++) p.push([GOAL_FLAT_HALF_WIDTH * (1 - i / 8), rear, z])
  for (let i = 12; i >= 0; i--) {
    const t = (i * Math.PI) / 24
    p.push([-w + rx - rx * Math.cos(t), cornerY(t), z])
  }
  p.push([-w, rampY, z])
  p.push([-w, mouthY, z], [-w, mouthY, z])
  return p.map(([x, y, h]) => [
    x * sign,
    y * sign,
    h + goalFloorHeight(y) * Math.max(0, 1 - h / a.goalRearCenterHeight),
  ])
}

// Shared ramp tessellation: visual floor and native collision must meet the
// exact same shell boundary. Native plane supplies the flat part.
function appendGoalFloor(b: MeshBuilder, sign: 1 | -1, includeFlat: boolean) {
  const mouthY = a.halfLength - floorInset(0, backFloorRadius(GOAL_FLAT_HALF_WIDTH))
  const rows = includeFlat
    ? [mouthY, GOAL_GEOMETRY.rampStartY, a.goalRearCenterY]
    : [GOAL_GEOMETRY.rampStartY, a.goalRearCenterY]
  const ids = rows.map((y) =>
    Array.from({ length: 17 }, (_, i) =>
      b.add([GOAL_FLAT_HALF_WIDTH * (1 - i / 8) * sign, y * sign, goalFloorHeight(y)]),
    ),
  )
  for (let j = 0; j < ids.length - 1; j++)
    for (let i = 0; i < 16; i++)
      b.quad(ids[j]![i]!, ids[j + 1]![i]!, ids[j + 1]![i + 1]!, ids[j]![i + 1]!)
}

export function buildArenaGeometry(
  curveSegments: number = a.curveSegments,
  sideSegments: number = 1,
  includeGoalRamp = false,
): ArenaMesh {
  if (!Number.isInteger(curveSegments) || curveSegments < 4 || curveSegments > 64)
    throw new RangeError('Arena curveSegments must be an integer in [4,64]')
  if (!Number.isInteger(sideSegments) || sideSegments < 1 || sideSegments > 64)
    throw new RangeError('Arena sideSegments must be an integer in [1,64]')
  const b = new MeshBuilder(),
    zs = goalHeights(curveSegments)
  const ring = (z: number) => perimeter(z, sideSegments)
  // Lower rings share the same arc angle, not height: the local floor radius
  // changes smoothly through the corner and along the back wall.
  const lower = Array.from({ length: curveSegments + 1 }, (_, i) => {
    const h = 1 - Math.cos((i * Math.PI) / (2 * curveSegments))
    return ring(a.goalSideRadius * h).map((p) => ({
      ...p,
      z: p.floorRadius * h,
      id: b.add(worldPoint(p, p.floorRadius * h)),
    }))
  })
  const upper = Array.from({ length: curveSegments + 1 }, (_, i) => {
    const z = CEILING_START + a.ceilingRadius * Math.sin((i * Math.PI) / (2 * curveSegments))
    return ring(z).map((p) => ({ ...p, z, id: b.add(worldPoint(p, z)) }))
  })
  const last = lower.at(-1)!,
    first = upper[0]!,
    mouthTop = ring(a.goalHeight)
  const columns = last.map((p, j) => {
    const prev = last[(j + last.length - 1) % last.length]!
    const onMouth = Boolean(p.mouth || prev.mouth)
    const boundary = Boolean(p.mouth) !== Boolean(prev.mouth)
    // The column immediately outside each post must have the same height
    // samples as the arch. A fan from its bottom to the inward-curving
    // lintel is non-convex and the zipper can cover the open goal mouth.
    const isBoundary = (k: number) =>
      Boolean(last[k]!.mouth) !== Boolean(last[(k + last.length - 1) % last.length]!.mouth)
    const nextToPost =
      isBoundary((j + 1) % last.length) || isBoundary((j + last.length - 1) % last.length)
    if (!onMouth) {
      const heights = nextToPost ? zs.filter((z) => z > p.z + 1e-6 && z < first[j]!.z) : []
      return [
        { id: p.id, z: p.z },
        ...heights.map((z) => ({ id: b.add(worldPoint(ring(z)[j]!, z)), z })),
        { id: first[j]!.id, z: first[j]!.z },
      ]
    }
    const top = { id: b.add(worldPoint(mouthTop[j]!, a.goalHeight)), z: a.goalHeight }
    if (!boundary) return [top, { id: first[j]!.id, z: first[j]!.z }]
    // Goal mouth endpoint: include the entire rounded arch so that the tunnel
    // and back wall have exactly matching seam vertices.
    return [
      { id: p.id, z: p.z },
      ...zs
        .filter((z) => z > a.goalSideRadius && z < a.goalHeight)
        .map((z) => ({ id: b.add(worldPoint(ring(z)[j]!, z)), z })),
      top,
      { id: first[j]!.id, z: first[j]!.z },
    ]
  })
  const connectRows = (rows: typeof lower, skipMouth: boolean) => {
    for (let i = 0; i < rows.length - 1; i++) {
      const lo = rows[i]!,
        hi = rows[i + 1]!
      for (let j = 0; j < lo.length; j++) {
        if (skipMouth && lo[j]!.mouth) continue
        const k = (j + 1) % lo.length
        b.quad(lo[j]!.id, hi[j]!.id, hi[k]!.id, lo[k]!.id)
      }
    }
  }
  connectRows(lower, true)
  connectRows(upper, false)
  // Zipper each middle strip: large flat walls remain large triangles, while
  // the rounded goal opening contributes extra vertices only near the posts.
  for (let j = 0; j < last.length; j++) {
    const k = (j + 1) % last.length
    const A = last[j]!.mouth ? columns[j]!.filter((p) => p.z >= a.goalHeight) : columns[j]!
    const B = last[j]!.mouth ? columns[k]!.filter((p) => p.z >= a.goalHeight) : columns[k]!
    let x = 0,
      y = 0
    while (x < A.length - 1 || y < B.length - 1) {
      const an = A[x + 1],
        bn = B[y + 1]
      if (an && bn && Math.abs(an.z - bn.z) < 1e-6) {
        b.quad(A[x]!.id, an.id, bn.id, B[y]!.id)
        x++
        y++
      } else if (an && (!bn || an.z < bn.z)) {
        b.tri(A[x]!.id, an.id, B[y]!.id)
        x++
      } else if (bn) {
        b.tri(A[x]!.id, bn.id, B[y]!.id)
        y++
      }
    }
  }
  const ceiling = upper.at(-1)!,
    center = b.add([0, 0, a.height])
  for (let j = 0; j < ceiling.length; j++)
    b.tri(center, ceiling[(j + 1) % ceiling.length]!.id, ceiling[j]!.id)
  for (const sign of [1, -1] as const) {
    const g = zs.map((z) => goalRow(z, sign).map((p) => b.add(p)))
    for (let i = 0; i < g.length - 1; i++) {
      const lo = g[i]!,
        hi = g[i + 1]!
      for (let j = 0; j < lo.length - 1; j++) b.quad(lo[j]!, hi[j]!, hi[j + 1]!, lo[j + 1]!)
    }
    if (includeGoalRamp) appendGoalFloor(b, sign, false)
    // At roof height the rear corner arcs collapse; cap with the same 16 x segments as the mouth.
    for (let i = 0; i < 16; i++) {
      const x = GOAL_FLAT_HALF_WIDTH * (1 - i / 8) * sign,
        nx = GOAL_FLAT_HALF_WIDTH * (1 - (i + 1) / 8) * sign
      b.quad(
        b.add([x, a.halfLength * sign, a.goalHeight]),
        b.add([nx, a.halfLength * sign, a.goalHeight]),
        b.add([nx, a.goalRoofEndY * sign, a.goalHeight]),
        b.add([x, a.goalRoofEndY * sign, a.goalHeight]),
      )
    }
  }
  // No coincident collision floor: native bridge supplies the infinite plane.
  return b.mesh()
}

export interface ArenaFloorMesh extends ArenaMesh {
  groups: {
    start: number
    count: number
    materialIndex: number
  }[]
}
/** Finite visual floor follows the actual shell footprint; never registered as collision. */
export function buildArenaVisualFloor(): ArenaFloorMesh {
  const b = new MeshBuilder(),
    groups: ArenaFloorMesh['groups'] = []
  const fan = (points: Point[], origin: Point, materialIndex: number) => {
    const start = b.indices.length,
      center = b.add(origin),
      ring = points.map((p) => b.add(p))
    for (let i = 0; i < ring.length; i++) b.tri(center, ring[i]!, ring[(i + 1) % ring.length]!)
    groups.push({
      start,
      count: b.indices.length - start,
      materialIndex,
    })
  }
  fan(
    perimeter(0).map((p) => worldPoint(p, 0)),
    [0, 0, 0],
    0,
  )
  for (const sign of [-1, 1] as const) {
    const start = b.indices.length
    appendGoalFloor(b, sign, true)
    groups.push({
      start,
      count: b.indices.length - start,
      materialIndex: sign < 0 ? 1 : 2,
    })
  }
  return { ...b.mesh(), groups }
}
