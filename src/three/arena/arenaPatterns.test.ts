import { describe, expect, it } from 'vitest'
import { ARENA } from '@/physics/arenaGeometry'
import { ARENA_VISUAL } from './arenaVisual'
import { arenaSurfaceLayout } from './arenaSurfaceLayout'
import { buildAlignedArenaShell, splitAlignedArenaShell } from './arenaVisualAlignment'
import { buildArenaPatternAttributes, glassEndV, glassV } from './arenaPatterns'

const mesh = splitAlignedArenaShell(buildAlignedArenaShell())
const cell = arenaSurfaceLayout(ARENA).cell(ARENA_VISUAL.glassCellUU)

describe('arena patterns', () => {
  it('maps both goal nets using the exact current mesh chart', () => {
    const attributes = buildArenaPatternAttributes(mesh, cell)
    expect(attributes.length).toBe(mesh.positions.length)
    expect(attributes.every(Number.isFinite)).toBe(true)
    for (const materialIndex of [3, 4]) {
      const group = mesh.groups.find((candidate) => candidate.materialIndex === materialIndex)!
      const ids = new Set(mesh.indices.slice(group.start, group.start + group.count))
      expect(ids.size).toBe(1653)
      expect([...ids].some((id) => attributes[id * 3 + 1] !== 0)).toBe(true)
      expect([...ids].some((id) => attributes[id * 3 + 2] !== 0)).toBe(true)
    }
  })

  it('ends the curved glass coordinate on the ceiling seam', () => {
    expect(glassV(ARENA.height, cell)).toBeCloseTo(glassEndV(cell), 9)
    expect(glassEndV(cell) / cell).toBeCloseTo(Math.round(glassEndV(cell) / cell), 9)
  })

  it('rejects a stale goal chart after geometry changes', () => {
    const group = mesh.groups.find((candidate) => candidate.materialIndex === 4)!
    const positions = [...mesh.positions]
    const id = mesh.indices[group.start]!
    positions[id * 3] = positions[id * 3]! + 0.1
    expect(() => buildArenaPatternAttributes({ ...mesh, positions }, cell)).toThrow(/fingerprint/)
  })
})
