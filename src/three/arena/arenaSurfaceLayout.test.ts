import { describe, expect, it } from 'vitest'
import { ARENA as a, buildArenaVisualFloor, buildArenaGeometry } from '@/physics/arenaGeometry'
import { ARENA_VISUAL, splitArenaShellAtBank } from './arenaVisual'
import {
  arenaSurfaceLayout,
  claddingFloor,
  arenaFieldMarkings,
  unwrapSurfaceUV,
} from './arenaSurfaceLayout'
import { injectArenaPattern } from './arenaShaders'
import { injectArenaViewFade } from '../arenaViewFade'

const layout = arenaSurfaceLayout(a)
const area = (positions: number[], indices: number[]) => {
  let sum = 0
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i]! * 3,
      b = indices[i + 1]! * 3,
      c = indices[i + 2]! * 3
    const cross =
      (positions[b]! - positions[a]!) * (positions[c + 1]! - positions[a + 1]!) -
      (positions[b + 1]! - positions[a + 1]!) * (positions[c]! - positions[a]!)
    expect(cross).toBeGreaterThan(0)
    sum += cross / 2
  }
  return sum
}

describe('arena continuous visual layout', () => {
  it('uses a periodic single U with no discontinuity between straight sections and corners', () => {
    const step = layout.cell(ARENA_VISUAL.bankPanelUU)
    expect(Math.abs(layout.length / step - Math.round(layout.length / step))).toBeLessThan(1e-10)
    let previous = -1
    for (const [i, s] of layout.ring.entries()) {
      const p = layout.project(...s.p)
      if (i > 0) expect(p.u).toBeGreaterThan(previous)
      previous = p.u
    }
  })
  it('normalizes bank UV from the floor apron to the common upper edge', () => {
    for (const [x, y, r] of [
      [4096, 0, 256],
      [-4096, 0, 256],
      [1800, 5120, 160],
      [-1800, -5120, 160],
    ]) {
      const { normal, apron } = layout.project(x!, y!)
      const sample = (inset: number, z: number) =>
        layout.uv(x! + normal[0] * inset, y! + normal[1] * inset, z)
      expect(sample(r! + apron, 0)[1]).toBeCloseTo(0, 7)
      const toe = sample(r!, 0),
        first = sample(r! - Math.sqrt(2 * r! * 1e-6 - 1e-12), 1e-6)
      expect(first[0]).toBeCloseTo(toe[0], 6)
      expect(Math.abs(first[1] - toe[1])).toBeLessThan(0.02)
      expect(sample(0, ARENA_VISUAL.bankTopUU)[1]).toBeCloseTo(ARENA_VISUAL.bankTopUU, 7)
    }
  })
  it('preserves the floor area, winding, goal triangles and original footprint', () => {
    const source = buildArenaVisualFloor(),
      floor = claddingFloor(source, layout)
    expect(
      Math.abs(area(floor.positions, floor.indices) - area(source.positions, source.indices)),
    ).toBeLessThan(1e-5)
    expect(floor.positions.slice(0, source.positions.length)).toEqual(source.positions)
    for (const i of [1, 2]) {
      const old = source.groups[i]!,
        now = floor.groups[i]!
      expect(floor.indices.slice(now.start, now.start + now.count)).toEqual(
        source.indices.slice(old.start, old.start + old.count),
      )
    }
    const apron = floor.groups[3]!
    expect(apron.count).toBeGreaterThan(0)
    for (let i = apron.start; i < apron.start + apron.count; i += 3) {
      const ids = floor.indices.slice(i, i + 3)
      const x = ids.reduce((sum, id) => sum + floor.positions[id * 3]!, 0) / 3
      const y = ids.reduce((sum, id) => sum + floor.positions[id * 3 + 1]!, 0) / 3
      expect(
        Math.abs(y) < a.halfLength - ARENA_VISUAL.bankFootprintUU ||
          Math.abs(x) >= a.goalHalfWidth - a.goalSideRadius - 1e-6,
      ).toBe(true)
    }
    const added = floor.positions.slice(source.positions.length)
    let regular = 0
    for (let i = 0; i < added.length; i += 3) {
      const p = layout.project(added[i]!, added[i + 1]!)
      expect(p.inset).toBeLessThan(ARENA_VISUAL.bankFootprintUU + 0.5)
      if (p.apron >= ARENA_VISUAL.bankFootprintUU - p.radius - 1e-5) {
        regular++
        expect(Math.abs(p.inset - ARENA_VISUAL.bankFootprintUU)).toBeLessThan(0.5)
      }
    }
    expect(regular).toBeGreaterThan(100)
  })
  it('creates a closed white perimeter ribbon with continuous corners and symmetric goal areas', () => {
    const m = arenaFieldMarkings(a, layout),
      n = layout.ring.length
    expect(m.indices.length).toBe((n + 6) * 6)
    expect(area(m.positions, m.indices)).toBeGreaterThan(0)
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      expect(m.positions.slice(i * 12 + 3, i * 12 + 6)).toEqual(
        m.positions.slice(j * 12, j * 12 + 3),
      )
      expect(m.positions.slice(i * 12 + 6, i * 12 + 9)).toEqual(
        m.positions.slice(j * 12 + 9, j * 12 + 12),
      )
    }
    for (let i = 0; i < n * 12; i += 3) {
      const p = layout.project(m.positions[i]!, m.positions[i + 1]!)
      expect(p.inset).toBeGreaterThan(ARENA_VISUAL.bankFootprintUU + 20)
    }
    const areas = m.positions.slice(n * 12)
    for (let i = 0; i < 36; i += 3) {
      expect(areas[i]).toBe(areas[i + 36])
      expect(areas[i + 1]).toBe(-areas[i + 37]!)
    }
  })
  it('duplicates only the UV wrap, without changing the triangle positions', () => {
    const mesh = splitArenaShellAtBank(buildArenaGeometry(), a),
      mapped = unwrapSurfaceUV(mesh, layout),
      n = mesh.positions.length / 3
    expect(mapped.indices.length).toBe(mesh.indices.length)
    expect(mapped.duplicates.length).toBeGreaterThan(0)
    expect(mapped.duplicates.length).toBeLessThan(n * 0.05)
    expect(mapped.uv.every(Number.isFinite)).toBe(true)
    for (let i = 0; i < mapped.indices.length; i++) {
      const id = mapped.indices[i]!
      expect(id < n ? id : mapped.duplicates[id - n]).toBe(mesh.indices[i])
    }
    // Only the bank and wall sample U. Ceiling/goal faces do not use it.
    for (const g of mesh.groups.slice(0, 2))
      for (let i = g.start; i < g.start + g.count; i += 3) {
        const u = mapped.indices.slice(i, i + 3).map((id) => mapped.uv[id * 2]!)
        expect(Math.max(...u) - Math.min(...u)).toBeLessThan(layout.length / 2 + 1e-6)
      }
  })
  it('uses the single mapped UV for the bank and wall, retaining cutaway and opaque metal', () => {
    const v = '#include <common>\n#include <begin_vertex>',
      f = '#include <common>\n#include <clipping_planes_fragment>\n#include <color_fragment>'
    for (const kind of ['bank', 'wall'] as const) {
      const shader = injectArenaPattern(v, f, kind),
        combined = injectArenaViewFade(shader.vertexShader, shader.fragmentShader)
      expect(combined.vertexShader.includes('attribute vec2 adSurfaceUV')).toBe(true)
      expect(
        combined.fragmentShader.includes(
          kind === 'bank' ? 'adPanelPattern(adSurface)' : 'adGrid(vec2(adSurface.x,adPattern.x))',
        ),
      ).toBe(true)
      expect(combined.fragmentShader.includes('airdojoViewMask')).toBe(true)
    }
    const floor = injectArenaPattern(v, f, 'field')
    expect(floor.fragmentShader.includes('float sideline=')).toBe(false)
    expect(floor.fragmentShader.includes('float endline=')).toBe(false)
  })
})
