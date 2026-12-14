import { describe, expect, it } from 'vitest'
import { ARENA, buildArenaGeometry } from '@/physics/arenaGeometry'
import {
  splitArenaShell,
  splitArenaShellAtBank,
  stadiumBands,
  stadiumRingPoint,
  stadiumBandColor,
} from './arenaVisual'
import { injectArenaPattern } from './arenaShaders'
import { injectArenaViewFade } from '../arenaViewFade'

const triangleKeys = (indices: number[]) =>
  Array.from({ length: indices.length / 3 }, (_, i) =>
    indices.slice(i * 3, i * 3 + 3).join(','),
  ).sort()
describe('visual arena', () => {
  for (const [a, build] of [[ARENA, buildArenaGeometry]] as const)
    it(`material groups preserve every face (height ${a.height})`, () => {
      const source = build(),
        split = splitArenaShell(source, a)
      expect(triangleKeys(split.indices)).toEqual(triangleKeys(source.indices))
      let offset = 0
      for (const range of split.groups) {
        expect(range.start).toBe(offset)
        expect(range.count % 3).toBe(0)
        offset += range.count
      }
      expect(offset).toBe(source.indices.length)
      expect(split.groups.every((g) => g.count > 0)).toBe(true)
    })
  it('stadium stays outside the playable envelope including goal depth', () => {
    for (const band of stadiumBands(ARENA))
      for (const ring of [band.from, band.to]) {
        for (let i = 0; i < 256; i++) {
          const [x, h, z] = stadiumRingPoint(ring, (i * Math.PI * 2) / 256)
          expect([x, h, z].every(Number.isFinite)).toBe(true)
          expect(
            h > ARENA.height ||
              Math.abs(x) > ARENA.halfWidth ||
              Math.abs(z) > ARENA.halfLength + ARENA.goalDepth,
          ).toBe(true)
        }
      }
  })
  it('minimal mode reduces the bowl bands', () => {
    expect(stadiumBands(ARENA, 5).length).toBeLessThan(stadiumBands(ARENA).length)
  })
  it('glass pattern composes with the camera cutaway without replacing either', () => {
    const pattern = injectArenaPattern(
      '#include <common>\n#include <begin_vertex>',
      '#include <common>\n#include <clipping_planes_fragment>\n#include <color_fragment>',
      'ceiling',
    )
    const combined = injectArenaViewFade(pattern.vertexShader, pattern.fragmentShader)
    expect(combined.vertexShader.includes('adArenaPoint=')).toBe(true)
    expect(combined.fragmentShader.includes('diffuseColor.a=mix')).toBe(true)
    expect(combined.fragmentShader.includes('airdojoViewMask')).toBe(true)
  })
  it('field shader draws midfield and center circle without transparency', () => {
    const shader = injectArenaPattern(
      '#include <common>\n#include <begin_vertex>',
      '#include <common>\n#include <color_fragment>',
      'field',
    )
    expect(shader.fragmentShader.includes('midfield')).toBe(true)
    expect(shader.fragmentShader.includes('circle')).toBe(true)
    expect(shader.fragmentShader.includes('diffuseColor.a=')).toBe(false)
  })
})

describe('uniform metallic bank and team stadium', () => {
  it('cuts the material boundary at 256 UU without deleting surface area', () => {
    const source = buildArenaGeometry(),
      split = splitArenaShellAtBank(source, ARENA)
    const area = (m: { positions: number[]; indices: number[] }) => {
      let sum = 0
      for (let i = 0; i < m.indices.length; i += 3) {
        const a = m.indices[i]! * 3,
          b = m.indices[i + 1]! * 3,
          c = m.indices[i + 2]! * 3,
          p = m.positions
        const ux = p[b]! - p[a]!,
          uy = p[b + 1]! - p[a + 1]!,
          uz = p[b + 2]! - p[a + 2]!
        const vx = p[c]! - p[a]!,
          vy = p[c + 1]! - p[a + 1]!,
          vz = p[c + 2]! - p[a + 2]!
        const tri = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)
        expect(tri).toBeGreaterThan(0)
        sum += tri / 2
      }
      return sum
    }
    expect(Math.abs(area(split) / area(source) - 1)).toBeLessThan(1e-9)
    for (const g of split.groups.slice(0, 2))
      for (let i = g.start; i < g.start + g.count; i++) {
        const z = split.positions[split.indices[i]! * 3 + 2]!
        expect(g.materialIndex === 0 ? z <= 256 : z >= 256).toBe(true)
      }
  })
  it('team colors match the goal coordinate convention and retain neutral structure', () => {
    const bands = stadiumBands(ARENA),
      team = bands.find((b) => b.blue && b.orange)!
    expect(stadiumBandColor(team, Math.PI / 2)).toBe(team.blue)
    expect(stadiumBandColor(team, Math.PI * 1.5)).toBe(team.orange)
    expect(team.blue === team.orange).toBe(false)
    expect(stadiumBandColor(bands[0]!, Math.PI / 2)).toBe(bands[0]!.color)
  })
  it('metal shader preserves opaque alpha and composes with the camera cutaway', () => {
    const pattern = injectArenaPattern(
      '#include <common>\n#include <begin_vertex>',
      '#include <common>\n#include <clipping_planes_fragment>\n#include <color_fragment>',
      'bank',
    )
    const combined = injectArenaViewFade(pattern.vertexShader, pattern.fragmentShader)
    expect(combined.fragmentShader.includes('adPanelPattern')).toBe(true)
    expect(combined.fragmentShader.includes('airdojoViewMask')).toBe(true)
    expect(combined.fragmentShader.includes('diffuseColor.a=')).toBe(false)
  })
})
