import { describe, expect, it } from 'vitest'
import { ARENA } from '@/physics/arenaGeometry'
import { ARENA_VISUAL, OPEN_ROOF_VISUAL, stadiumBands, stadiumRingPoint, stadiumBandColor } from './arenaVisual'
import { ARENA_SKY_FRAGMENT, ARENA_SKY_VERTEX } from './arenaSkyShaders'

describe('open roof visual only',()=>{
  for(const rows of [5,ARENA_VISUAL.stadiumRows]) {
    it(`opens canopy without changing the stands (${rows} rows)`,()=>{
      const closed=stadiumBands(ARENA,rows,false), open=stadiumBands(ARENA,rows,true)
      expect(open.length).toBe(closed.length)
      expect(open.slice(0,-3)).toEqual(closed.slice(0,-3))
      const coping=open[open.length-2]!, legacy=closed[closed.length-2]!
      expect(coping.from.x-coping.to.x).toBe(OPEN_ROOF_VISUAL.ringWidthUU)
      expect(coping.from.z-coping.to.z).toBe(OPEN_ROOF_VISUAL.ringWidthUU)
      expect(coping.to.x).toBeGreaterThan(legacy.to.x)
      expect(coping.to.z).toBeGreaterThan(legacy.to.z)
      expect(coping.from.h).toBeLessThan(legacy.from.h)
      expect(coping.to.h).toBeGreaterThan(ARENA.height)
      const led=open[open.length-1]!
      expect(led.luminous).toBe(true)
      expect(stadiumBandColor(led,Math.PI/2)).toBe(led.blue)
      expect(stadiumBandColor(led,Math.PI*1.5)).toBe(led.orange)
      for(let i=0;i<256;i++) for(const ring of [coping.from,coping.to,led.to]) {
        const [x,h,z]=stadiumRingPoint(ring,i*Math.PI*2/256)
        expect(h>ARENA.height&&(Math.abs(x)>ARENA.halfWidth||Math.abs(z)>ARENA.halfLength+ARENA.goalDepth)).toBe(true)
      }
    })
  }
  it('uses camera rotation but not translation and keeps far depth',()=>{
    expect(ARENA_SKY_VERTEX.includes('mat3(viewMatrix) * position')).toBe(true)
    expect(ARENA_SKY_VERTEX.includes('gl_Position.z = gl_Position.w')).toBe(true)
    expect(ARENA_SKY_VERTEX.includes('modelViewMatrix')).toBe(false)
  })
  it('has static clouds, a lower-cost quality mode and linear-to-output conversion',()=>{
    expect(ARENA_SKY_FRAGMENT.includes('AD_SKY_CLOUDS')).toBe(true)
    expect(ARENA_SKY_FRAGMENT.includes('AD_SKY_MINIMAL')).toBe(true)
    expect(ARENA_SKY_FRAGMENT.includes('uniform float time')).toBe(false)
    expect(ARENA_SKY_FRAGMENT.includes('#include <colorspace_fragment>')).toBe(true)
    expect(OPEN_ROOF_VISUAL.cloudOpacity>0&&OPEN_ROOF_VISUAL.cloudOpacity<=1).toBe(true)
    expect(OPEN_ROOF_VISUAL.ceilingGuideAlpha>0&&OPEN_ROOF_VISUAL.ceilingGuideAlpha<0.23).toBe(true)
  })
})
