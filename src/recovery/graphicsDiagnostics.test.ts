// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { classifyRenderer, readGraphicsDiagnostics } from './graphicsDiagnostics'

describe('graphics diagnostics', () => {
  it.each([
    'ANGLE (Google, Vulkan 1.3.0 SwiftShader)',
    'llvmpipe',
    'Microsoft Basic Render Driver',
    'WARP',
  ])('detects software renderer %s', (renderer) => {
    expect(classifyRenderer(renderer)).toBe('software')
  })
  it('distinguishes known hardware names from masked or unidentifiable renderer strings', () => {
    expect(classifyRenderer('ANGLE (Intel, Intel Iris Xe Graphics)')).toBe('hardware-likely')
    expect(classifyRenderer('WebKit WebGL')).toBe('unknown')
    expect(classifyRenderer('')).toBe('unknown')
  })
  it('reads the actual context and tolerates missing or blocked debug information', () => {
    const context = {
      RENDERER: 7937,
      getExtension: () => null,
      getParameter: () => 'WebKit WebGL',
    } as unknown as WebGL2RenderingContext
    expect(readGraphicsDiagnostics(context)).toEqual({
      status: 'unknown',
      renderer: 'WebKit WebGL',
    })
    expect(
      readGraphicsDiagnostics({
        ...context,
        getExtension: () => {
          throw new Error('blocked')
        },
      } as WebGL2RenderingContext),
    ).toEqual({ status: 'unknown', renderer: '' })
  })
})
