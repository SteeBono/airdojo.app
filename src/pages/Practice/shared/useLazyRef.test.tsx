import { cleanup, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { useLazyRef } from './useLazyRef'

afterEach(cleanup)

describe('useLazyRef', () => {
  it('creates a runtime once per mount and preserves it across renders', () => {
    const create = vi.fn(() => ({ ticks: 0 }))
    const { result, rerender, unmount } = renderHook(() => useLazyRef(create))
    const ref = result.current
    ref.current.ticks = 10
    rerender()
    expect(result.current).toBe(ref)
    expect(result.current.current.ticks).toBe(10)
    expect(create).toHaveBeenCalledTimes(1)
    unmount()
    const next = renderHook(() => useLazyRef(create))
    expect(next.result.current.current.ticks).toBe(0)
    expect(create).toHaveBeenCalledTimes(2)
  })
})
