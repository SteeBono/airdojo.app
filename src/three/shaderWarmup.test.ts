import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { scheduleShaderWarmup } from './shaderWarmup'

describe('shader warmup scheduling', () => {
  beforeEach(() => {
    vi.useFakeTimers()
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) =>
      window.setTimeout(() => callback(0), 16),
    )
    vi.stubGlobal('cancelAnimationFrame', (id: number) => window.clearTimeout(id))
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.useRealTimers()
  })
  it('waits for compilation after two frames before releasing the scene', async () => {
    let resolve!: () => void
    const compile = vi.fn(
      () =>
        new Promise<void>((done) => {
          resolve = done
        }),
    )
    const finish = vi.fn()
    scheduleShaderWarmup(compile, finish)
    await vi.advanceTimersByTimeAsync(32)
    expect(compile).toHaveBeenCalledTimes(1)
    expect(finish).not.toHaveBeenCalled()
    resolve()
    await Promise.resolve()
    expect(finish).toHaveBeenCalledTimes(1)
    expect(finish).toHaveBeenCalledWith(undefined)
  })
  it('ignores an obsolete completion after changing mode', async () => {
    let resolve!: () => void
    const finish = vi.fn()
    const cancel = scheduleShaderWarmup(
      () =>
        new Promise<void>((done) => {
          resolve = done
        }),
      finish,
    )
    await vi.advanceTimersByTimeAsync(32)
    cancel()
    resolve()
    await Promise.resolve()
    expect(finish).not.toHaveBeenCalled()
  })
  it('releases the scene with a recoverable timeout only once', async () => {
    let resolve!: () => void
    const finish = vi.fn()
    scheduleShaderWarmup(
      () =>
        new Promise<void>((done) => {
          resolve = done
        }),
      finish,
      100,
    )
    await vi.advanceTimersByTimeAsync(100)
    expect(finish).toHaveBeenCalledWith(expect.any(Error))
    resolve()
    await Promise.resolve()
    expect(finish).toHaveBeenCalledTimes(1)
  })
  it('reports compiler failure without locking the user out', async () => {
    const error = new Error('GPU unavailable')
    const finish = vi.fn()
    scheduleShaderWarmup(async () => {
      throw error
    }, finish)
    await vi.advanceTimersByTimeAsync(32)
    expect(finish).toHaveBeenCalledWith(error)
  })
})
