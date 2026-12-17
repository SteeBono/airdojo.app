import { describe, expect, it } from 'vitest'
import {
  createRendererWithFallback,
  GraphicsInitializationError,
  isGraphicsInitializationError,
} from './graphicsRecovery'

describe('graphics recovery', () => {
  it('uses the requested antialiasing without probing twice', () => {
    const attempts: boolean[] = []
    const result = createRendererWithFallback(
      (antialias) => {
        attempts.push(antialias)
        return 'renderer'
      },
      true,
      () => '',
    )
    expect(result).toBe('renderer')
    expect(attempts).toEqual([true])
  })

  it('retries without antialiasing when context creation fails', () => {
    const attempts: boolean[] = []
    const result = createRendererWithFallback(
      (antialias) => {
        attempts.push(antialias)
        if (antialias) throw new Error('Error creating WebGL context')
        return 'renderer'
      },
      true,
      () => '',
    )
    expect(result).toBe('renderer')
    expect(attempts).toEqual([true, false])
  })

  it('exposes browser diagnostics when both attempts fail', () => {
    const attempts: boolean[] = []
    try {
      createRendererWithFallback(
        (antialias) => {
          attempts.push(antialias)
          throw new Error('Error creating WebGL context')
        },
        true,
        () => 'GL_RENDERER = Disabled',
      )
      throw new Error('Expected renderer initialization to fail')
    } catch (error) {
      expect(error).toBeInstanceOf(GraphicsInitializationError)
      expect((error as GraphicsInitializationError).diagnostics).toBe('GL_RENDERER = Disabled')
    }
    expect(attempts).toEqual([true, false])
  })

  it('does not retry when antialiasing was already disabled', () => {
    const attempts: boolean[] = []
    expect(() =>
      createRendererWithFallback(
        (antialias) => {
          attempts.push(antialias)
          throw new Error('Error creating WebGL context')
        },
        false,
        () => '',
      ),
    ).toThrow(GraphicsInitializationError)
    expect(attempts).toEqual([false])
  })

  it('does not hide unrelated errors', () => {
    const failure = new Error('Vehicle model not found')
    expect(() =>
      createRendererWithFallback(
        () => {
          throw failure
        },
        true,
        () => '',
      ),
    ).toThrow(failure)
    expect(isGraphicsInitializationError(failure)).toBe(false)
  })
})
