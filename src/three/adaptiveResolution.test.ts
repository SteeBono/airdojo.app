// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { AdaptiveResolutionController } from './adaptiveResolutionController'
import { beginPresentation, isPresentationScheduled, RenderFramePacer } from './renderFramePacer'

function sample(controller: AdaptiveResolutionController, fps: number, seconds: number) {
  const changes: number[] = []
  for (let frame = 0; frame < fps * seconds; frame++) {
    const next = controller.sample(1 / fps)
    if (next !== undefined) changes.push(next)
  }
  return changes
}

describe('adaptive resolution', () => {
  it('requires sustained slow windows before reducing resolution', () => {
    const controller = new AdaptiveResolutionController(1, 60)
    expect(sample(controller, 40, 1)).toEqual([])
    expect(sample(controller, 40, 1)).toEqual([0.875])
    expect(controller.dpr).toBe(0.875)
  })
  it('restores resolution more slowly than it lowers it', () => {
    const controller = new AdaptiveResolutionController(1, 60)
    sample(controller, 40, 2)
    expect(sample(controller, 60, 5)).toEqual([])
    expect(sample(controller, 60, 1)).toEqual([1])
    expect(sample(controller, 120, 10)).toEqual([])
  })
  it('never exceeds its ceiling or goes below 50% CSS resolution', () => {
    const controller = new AdaptiveResolutionController(1.5, 60)
    sample(controller, 30, 30)
    expect(controller.dpr).toBe(0.5)
    sample(controller, 60, 60)
    expect(controller.dpr).toBe(1.5)
    const low = new AdaptiveResolutionController(0.5, 60)
    expect(sample(low, 20, 20)).toEqual([])
    expect(low.dpr).toBe(0.5)
  })
  it('does not reduce resolution at a stable configured 30 FPS cap', () => {
    const controller = new AdaptiveResolutionController(2, 30)
    expect(sample(controller, 30, 60)).toEqual([])
    expect(controller.dpr).toBe(2)
  })
  it('ignores a pause, visibility gap or invalid sample and preserves the current DPR', () => {
    const controller = new AdaptiveResolutionController(1, 60)
    sample(controller, 40, 1)
    controller.resetSamples()
    expect(sample(controller, 40, 1)).toEqual([])
    expect(controller.sample(3)).toBeUndefined()
    expect(controller.sample(NaN)).toBeUndefined()
    expect(sample(controller, 40, 1)).toEqual([])
    expect(sample(controller, 40, 1)).toEqual([0.875])
    controller.resetSamples()
    expect(controller.dpr).toBe(0.875)
  })
  it('does not react to isolated slow windows or small fluctuations around the target', () => {
    const controller = new AdaptiveResolutionController(1, 60)
    for (let i = 0; i < 10; i++) {
      sample(controller, 45, 1)
      sample(controller, 58, 1)
    }
    expect(controller.dpr).toBe(1)
  })
  it.each([60, 120, 144, 165, 240])(
    'does not chase refresh quantization on a %s Hz browser capped at 60',
    (refresh) => {
      const pacer = new RenderFramePacer()
      const controller = new AdaptiveResolutionController(1, 60)
      let lastPresentation = 0
      pacer.shouldRender(0, 60)
      for (let frame = 1; frame <= refresh * 30; frame++) {
        if (!pacer.shouldRender(1 / refresh, 60)) continue
        const time = frame / refresh
        expect(controller.sample(time - lastPresentation)).toBeUndefined()
        lastPresentation = time
      }
      expect(controller.dpr).toBe(1)
    },
  )
  it.each([30, 60, 120, 240])(
    'schedules optional captures only on the %s FPS presentation frames',
    (limit) => {
      const pacer = new RenderFramePacer()
      const renderer = {}
      const adaptive = new AdaptiveResolutionController(1, Math.min(60, limit))
      let captures = 0
      let time = 0
      let lastPresentation = 0
      pacer.shouldRender(0, limit)
      for (let frame = 1; frame <= 240 * 10; frame++) {
        time = frame / 240
        beginPresentation(renderer, pacer.shouldRender(1 / 240, limit))
        if (!isPresentationScheduled(renderer)) continue
        captures++
        adaptive.sample(time - lastPresentation)
        lastPresentation = time
      }
      expect(captures).toBe(limit * 10)
      expect(adaptive.dpr).toBe(1)
    },
  )
})
