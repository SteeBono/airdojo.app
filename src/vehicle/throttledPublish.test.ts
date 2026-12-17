// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { createThrottledPublisher } from './throttledPublish'

describe('HUD clock reset', () => {
  it('publishes immediately when the renderer clock restarts', () => {
    const publisher = createThrottledPublisher()
    expect(publisher.shouldPublish(25_000, 120, false)).toBe(true)
    expect(publisher.shouldPublish(0, 120, false)).toBe(true)
    expect(publisher.shouldPublish(100, 120, false)).toBe(false)
    expect(publisher.shouldPublish(120, 120, false)).toBe(true)
  })
})
