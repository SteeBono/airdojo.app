import { describe, expect, it } from 'vitest'
import { ARENA } from '@/physics/arenaGeometry'
import {
  ARENA_VISUAL,
  OPEN_ROOF_VISUAL,
  stadiumBands,
  stadiumRingPoint,
  stadiumBandVertexColor,
} from './arenaVisual'
import { ARENA_SKY_FRAGMENT, ARENA_SKY_VERTEX } from './arenaSkyShaders'

describe('open roof visual only', () => {
  for (const rows of [5, ARENA_VISUAL.stadiumRows]) {
    it(`raises the circular canopy above the gameplay ceiling (${rows} rows)`, () => {
      const closed = stadiumBands(ARENA, rows)

      const support = closed[closed.length - 3]!,
        canopy = closed[closed.length - 2]!,
        led = closed[closed.length - 1]!
      expect(support.to).toEqual(canopy.from)
      expect(canopy.to).toEqual(led.from)
      expect(canopy.from.h - canopy.to.h).toBe(OPEN_ROOF_VISUAL.oculusDropUU)
      for (let i = 0; i < 256; i++) {
        const angle = (i * Math.PI * 2) / 256
        const [x, , z] = stadiumRingPoint(canopy.to, angle)
        expect(Math.hypot(x, z)).toBeCloseTo(OPEN_ROOF_VISUAL.oculusRadiusUU, 8)
        for (const band of [canopy, led])
          for (const ring of [band.from, band.to]) {
            expect(
              stadiumRingPoint(ring, angle)[1] >=
                ARENA.height + OPEN_ROOF_VISUAL.semiClosedClearanceUU,
            ).toBe(true)
          }
      }
    })
  }
  it('lights the raised canopy toward the oculus without changing the LED colors', () => {
    const bands = stadiumBands(ARENA),
      canopy = bands[bands.length - 2]!,
      led = bands[bands.length - 1]!
    const luminance = (hex: string) => {
      const rgb = [1, 3, 5]
        .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
        .map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4))
      return 0.2126 * rgb[0]! + 0.7152 * rgb[1]! + 0.0722 * rgb[2]!
    }
    expect(canopy.unlit).toBe(true)
    expect(stadiumBandVertexColor(canopy, 0, false)).toBe(OPEN_ROOF_VISUAL.roofUndersideOuter)
    expect(stadiumBandVertexColor(canopy, 0, true)).toBe(OPEN_ROOF_VISUAL.roofUndersideInner)
    expect(luminance(canopy.color)).toBeGreaterThan(luminance('#334958'))
    expect(luminance(canopy.toColor!)).toBeGreaterThan(luminance(canopy.color))
    expect(stadiumBandVertexColor(led, Math.PI / 2, true)).toBe(led.blue)
    expect(stadiumBandVertexColor(led, Math.PI * 1.5, false)).toBe(led.orange)
  })
  it('keeps the ceiling transparent while making its grid stronger', () => {
    expect(OPEN_ROOF_VISUAL.ceilingGuideAlpha).toBeGreaterThan(0.18)
    expect(OPEN_ROOF_VISUAL.ceilingGuideLineUU).toBeGreaterThan(6)
    expect(OPEN_ROOF_VISUAL.ceilingGuideBaseAlpha).toBeLessThan(0.025)
    expect(OPEN_ROOF_VISUAL.ceilingGuideBaseAlpha).toBeGreaterThan(0)
  })
  it('uses camera rotation but not translation and keeps far depth', () => {
    expect(ARENA_SKY_VERTEX.includes('mat3(viewMatrix) * position')).toBe(true)
    expect(ARENA_SKY_VERTEX.includes('gl_Position.z = gl_Position.w')).toBe(true)
    expect(ARENA_SKY_VERTEX.includes('modelViewMatrix')).toBe(false)
  })
  it('has static clouds, a lower-cost quality mode and linear-to-output conversion', () => {
    expect(ARENA_SKY_FRAGMENT.includes('AD_SKY_CLOUDS')).toBe(true)
    expect(ARENA_SKY_FRAGMENT.includes('AD_SKY_MINIMAL')).toBe(true)
    expect(ARENA_SKY_FRAGMENT.includes('uniform float time')).toBe(false)
    expect(ARENA_SKY_FRAGMENT.includes('#include <colorspace_fragment>')).toBe(true)
    expect(OPEN_ROOF_VISUAL.cloudOpacity > 0 && OPEN_ROOF_VISUAL.cloudOpacity <= 1).toBe(true)
    expect(OPEN_ROOF_VISUAL.ceilingGuideAlpha > 0 && OPEN_ROOF_VISUAL.ceilingGuideAlpha < 1).toBe(
      true,
    )
  })
})
