import { ARENA, type ArenaFloorMesh } from '../../physics/arenaGeometry'
import { GOAL_PATTERN_CHARTS } from './arenaGoalChartData'

/** End the last row on a full cell at the ceiling tangent. */
export function glassEndV(cell: number) {
  const { height, ceilingRadius } = ARENA
  return Math.round((height - ceilingRadius + (ceilingRadius * Math.PI) / 2) / cell) * cell
}

export function glassV(z: number, cell: number) {
  const { height, ceilingRadius } = ARENA
  const bankStart = height - ceilingRadius
  if (z <= bankStart) return z

  const angle = Math.asin(Math.max(0, Math.min(1, (z - bankStart) / ceilingRadius)))
  return bankStart + ((glassEndV(cell) - bankStart) * angle) / (Math.PI / 2)
}

/**
 * Apply a continuous baked chart to the exact visual net mesh. Canonicalize
 * both goals by rotational symmetry and reject mismatched position fingerprints.
 * This changes render attributes only, never physics vertices or indices.
 */
export function buildArenaPatternAttributes(mesh: ArenaFloorMesh, cell: number) {
  const { positions, indices, groups } = mesh
  const uv = new Float32Array(positions.length)

  for (let i = 0; i < positions.length; i += 3) {
    uv[i] = glassV(positions[i + 2]!, cell)
  }

  for (const materialIndex of [3, 4]) {
    const group = groups.find((candidate) => candidate.materialIndex === materialIndex)
    if (!group || !group.count) {
      throw new Error('Missing arena goal net material group')
    }

    const sign = materialIndex === 3 ? -1 : 1
    const quantizedPosition = (id: number) => [
      Math.round(positions[id * 3]! * sign * 1e4),
      Math.round(positions[id * 3 + 1]! * sign * 1e4),
      Math.round(positions[id * 3 + 2]! * 1e4),
    ]

    const vertexIds = [...new Set(indices.slice(group.start, group.start + group.count))]
    vertexIds.sort((a, b) => {
      const first = quantizedPosition(a)
      const second = quantizedPosition(b)
      return first[0]! - second[0]! || first[1]! - second[1]! || first[2]! - second[2]!
    })

    let hash = 2166136261
    for (const id of vertexIds) {
      for (const value of quantizedPosition(id)) {
        hash = Math.imul(hash ^ value, 16777619) >>> 0
      }
    }

    const chart = GOAL_PATTERN_CHARTS[hash]
    if (!chart || chart.length !== vertexIds.length * 2) {
      throw new Error(`Missing goal UV chart for mesh fingerprint ${hash}`)
    }

    for (let i = 0; i < vertexIds.length; i++) {
      const id = vertexIds[i]!
      uv[id * 3 + 1] = chart[i * 2]!
      uv[id * 3 + 2] = chart[i * 2 + 1]!
    }
  }

  return uv
}
