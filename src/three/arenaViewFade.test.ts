import { describe, expect, it } from 'vitest'
import { injectArenaViewFade, viewFadeMask } from './arenaViewFade'

const eye = { x: 0, y: 0, z: 0 }
const target = { x: 0, y: 0, z: 10 }

describe('arena visual cutaway', () => {
  it('cuts the sightline and feathers its edge', () => {
    expect(viewFadeMask({ x: 0, y: 0, z: 5 }, eye, target, 2)).toBe(1)
    expect(viewFadeMask({ x: 1.5, y: 0, z: 5 }, eye, target, 2)).toBeGreaterThan(0)
    expect(viewFadeMask({ x: 1.5, y: 0, z: 5 }, eye, target, 2)).toBeLessThan(1)
    expect(viewFadeMask({ x: 2, y: 0, z: 5 }, eye, target, 2)).toBe(0)
  })
  it('never removes surfaces behind the camera or beyond the target', () => {
    for (const z of [-1, 0, 10, 11]) expect(viewFadeMask({ x: 0, y: 0, z }, eye, target, 2)).toBe(0)
  })
  it('handles disabled and degenerate sightlines', () => {
    expect(viewFadeMask({ x: 0, y: 0, z: 5 }, eye, target, 0)).toBe(0)
    expect(viewFadeMask(eye, eye, eye, 2)).toBe(0)
  })
  it('injects world-space position and fragment discard into the standard shader', () => {
    const shader = injectArenaViewFade(
      '#include <common>\n#include <begin_vertex>',
      '#include <common>\n#include <clipping_planes_fragment>',
    )
    expect(shader.vertexShader.includes('modelMatrix * vec4(transformed, 1.0)')).toBe(true)
    expect(shader.fragmentShader.includes('airdojoFadeBallRadius')).toBe(true)
    expect(shader.fragmentShader.includes('discard;')).toBe(true)
  })
})
