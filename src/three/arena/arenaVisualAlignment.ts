import {
  ARENA,
  buildArenaGeometry,
  backFloorRadius,
  floorInset,
  type ArenaMesh,
} from '../../physics/arenaGeometry'
import { ARENA_COLLISION } from '../../physics/arenaPhysicsGeometry'
import { ARENA_VISUAL, splitArenaShellAtBank } from './arenaVisual'

export const ARENA_MATERIALS = {
  goalRimDepthUU: 26,
  netCellUU: 96,
  netLineUU: 4,
  netAlpha: 0.53,
  wallLineUU: 7,
  wallAlpha: 0.04,
  wallGridAlpha: 0.36,
  bankColor: '#687987',
  fieldColor: '#365a49',
  blueFloor: '#205779',
  orangeFloor: '#88502d',
  blueRim: '#62caff',
  orangeRim: '#ff9b55',
} as const

/** Same sample positions and triangle ordering as the collider's source,
 * except the native wall/ceiling planes are retained for rendering and the
 * goal ramp is drawn only in buildArenaVisualFloor. */
export function buildAlignedArenaShell(): ArenaMesh {
  return buildArenaGeometry(ARENA_COLLISION.curveSegments, ARENA_COLLISION.sideSegments, false)
}

type Point = readonly [number, number, number]
/** Signed distance along the longitudinal axis from the bank at the mouth.
 * This is a material coordinate, not a physical displacement. */
export function goalMaterialDepth([x, y, z]: Point) {
  return Math.abs(y) - (ARENA.halfLength - floorInset(z, backFloorRadius(x)))
}

/** Distinguish the tunnel and chamfer from the adjacent backboard, including
 * its lower bank. Old width-only classification misses the chamfer faces. */
export function isAlignedGoalFace(points: readonly Point[]) {
  const a = ARENA
  return (
    points.every(
      ([x, y, z]) =>
        Math.abs(x) <= a.goalHalfWidth + 12.01 &&
        Math.abs(y) >= a.halfLength - a.floorRadius - 0.01 &&
        z <= a.goalHeight + 0.01,
    ) && points.some((p) => goalMaterialDepth(p) > 0.01)
  )
}

/** Material-only split. 0..4 retain their meanings; 5/6 are opaque blue and
 * orange rim faces. New vertices lie on original triangle edges. No overlay,
 * no depth offset, no independent tube projecting into the playable volume. */
export function splitAlignedArenaShell(
  mesh: ArenaMesh,
  rimDepth = ARENA_MATERIALS.goalRimDepthUU as number,
) {
  if (!Number.isFinite(rimDepth) || rimDepth <= 0) throw new RangeError('Invalid goal rim depth')
  const split = splitArenaShellAtBank(mesh, ARENA, ARENA_VISUAL.bankTopUU, isAlignedGoalFace)
  const positions = [...split.positions]
  const values = Array.from({ length: positions.length / 3 }, (_, i) =>
    goalMaterialDepth([positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!]),
  )
  const groups = Array.from({ length: 7 }, () => [] as number[])
  const cuts = new Map<string, number>()
  const intersect = (i: number, j: number) => {
    if (values[i] === rimDepth) return i
    if (values[j] === rimDepth) return j
    const key = `${Math.min(i, j)},${Math.max(i, j)}`,
      old = cuts.get(key)
    if (old !== undefined) return old
    const t = (rimDepth - values[i]!) / (values[j]! - values[i]!),
      id = positions.length / 3
    for (let k = 0; k < 3; k++)
      positions.push(positions[i * 3 + k]! + (positions[j * 3 + k]! - positions[i * 3 + k]!) * t)
    values.push(rimDepth)
    cuts.set(key, id)
    return id
  }
  const clip = (ids: number[], inside: (i: number) => boolean) => {
    const out: number[] = []
    for (let i = 0; i < ids.length; i++) {
      const p = ids[i]!,
        q = ids[(i + 1) % ids.length]!,
        ip = inside(p),
        iq = inside(q)
      if (ip) out.push(p)
      if (ip !== iq) out.push(intersect(p, q))
    }
    return out.filter((id, i) => id !== out[(i + out.length - 1) % out.length])
  }
  const emit = (ids: number[], material: number) => {
    for (let i = 1; i < ids.length - 1; i++) {
      const a = ids[0]!,
        b = ids[i]!,
        c = ids[i + 1]!
      if (a !== b && b !== c && a !== c) groups[material]!.push(a, b, c)
    }
  }
  for (const g of split.groups)
    for (let i = g.start; i < g.start + g.count; i += 3) {
      const ids = split.indices.slice(i, i + 3),
        m = g.materialIndex
      if (m < 3) {
        groups[m]!.push(...ids)
        continue
      }
      if (ids.every((id) => values[id]! <= rimDepth)) groups[m + 2]!.push(...ids)
      else if (ids.every((id) => values[id]! >= rimDepth)) groups[m]!.push(...ids)
      else {
        emit(
          clip(ids, (id) => values[id]! <= rimDepth),
          m + 2,
        )
        emit(
          clip(ids, (id) => values[id]! >= rimDepth),
          m,
        )
      }
    }
  const indices: number[] = []
  const ranges = groups.map((g, materialIndex) => {
    const start = indices.length
    for (const id of g) indices.push(id)
    return { start, count: g.length, materialIndex }
  })
  return { positions, indices, groups: ranges }
}
