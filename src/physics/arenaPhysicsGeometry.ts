import { ARENA, buildArenaGeometry, type ArenaMesh } from './arenaGeometry'

/** Native planes cover the flat floor, side walls and ceiling. The procedural collision mesh supplies the curved banks, corners, backboards and goals. */
export const ARENA_COLLISION = {
  curveSegments: 8,
  sideSegments: 14,
} as const

export function buildArenaCollisionGeometry(): ArenaMesh {
  const source = buildArenaGeometry(
    ARENA_COLLISION.curveSegments,
    ARENA_COLLISION.sideSegments,
    true,
  )
  const { halfWidth, height } = ARENA
  const positions: number[] = [],
    indices: number[] = []
  const remap = new Int32Array(source.positions.length / 3).fill(-1)
  for (let i = 0; i < source.indices.length; i += 3) {
    const ids = [source.indices[i]!, source.indices[i + 1]!, source.indices[i + 2]!]
    // Strict equality is intentional: discard only triangles actually lying
    // on native planes, never a curved face near a tangent endpoint.
    if (
      ids.every((id) => source.positions[id * 3 + 2] === height) ||
      ids.every((id) => source.positions[id * 3] === halfWidth) ||
      ids.every((id) => source.positions[id * 3] === -halfWidth)
    )
      continue
    for (const old of ids) {
      let id = remap[old]!
      if (id < 0) {
        id = positions.length / 3
        remap[old] = id
        positions.push(
          source.positions[old * 3]!,
          source.positions[old * 3 + 1]!,
          source.positions[old * 3 + 2]!,
        )
      }
      indices.push(id)
    }
  }
  return { positions, indices }
}
