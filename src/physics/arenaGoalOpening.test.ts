// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { buildArenaGeometry, goalOpeningHalfWidth, type ArenaMesh } from './arenaGeometry'
import { buildArenaCollisionGeometry } from './arenaPhysicsGeometry'

// Project triangles onto the mouth plane. Test both sides of both goals,
// including the curved lintel. Restrict to the front of the goal, not the net.
function frontHits(mesh: ArenaMesh, side: number, x: number, z: number) {
  const p = mesh.positions,
    indices = mesh.indices
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i]! * 3,
      b = indices[i + 1]! * 3,
      c = indices[i + 2]! * 3
    const ay = p[a + 1]! * side,
      by = p[b + 1]! * side,
      cy = p[c + 1]! * side
    if (Math.max(ay, by, cy) < 4900 || Math.min(ay, by, cy) > 5121) continue
    const ax = p[a]!,
      az = p[a + 2]!,
      ux = p[b]! - ax,
      uz = p[b + 2]! - az,
      vx = p[c]! - ax,
      vz = p[c + 2]! - az
    const det = ux * vz - uz * vx
    if (Math.abs(det) < 1e-8) continue
    const dx = x - ax,
      dz = z - az,
      u = (dx * vz - dz * vx) / det,
      v = (ux * dz - uz * dx) / det
    if (u >= -1e-8 && v >= -1e-8 && u + v <= 1 + 1e-8) {
      const y = ay + u * (by - ay) + v * (cy - ay)
      if (y >= 4900 && y <= 5121) return true
    }
  }
  return false
}

describe('goal opening regression: no phantom diagonal face', () => {
  for (const [name, build] of [
    ['render', buildArenaGeometry],
    ['collision', buildArenaCollisionGeometry],
  ] as const) {
    it(`${name}: all four posts leave the nominal opening clear`, { timeout: 20_000 }, () => {
      const mesh = build()
      for (const side of [-1, 1])
        for (const post of [-1, 1]) {
          for (let z = 20; z < 640; z += 10) {
            const width = goalOpeningHalfWidth(z)
            for (let x = 700; x < width - 4; x += 8)
              expect(frontHits(mesh, side, post * x, z)).toBe(false)
          }
          // Negative control: the surrounding wall must still exist.
          expect(frontHits(mesh, side, post * 940, 400)).toBe(true)
          expect(frontHits(mesh, side, post * 750, 660)).toBe(true)
        }
    })
  }
})
