// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { FixedTimestep } from '../physics/fixedTimestep'
import { FPS_LIMITS } from '../state/videoSettings'
import {
  beginPresentation,
  getPresentation,
  isPresentationScheduled,
  recordPresentation,
  RenderFramePacer,
} from './renderFramePacer'

function run(refresh: number, limit: number, seconds = 10) {
  const pacer = new RenderFramePacer()
  const timestep = new FixedTimestep()
  const ticks: number[] = []
  let draws = 0
  let count = 0
  timestep.advance(0, true, () => {})
  pacer.shouldRender(0, limit)
  for (let frame = 1; frame <= refresh * seconds; frame++) {
    const render = pacer.shouldRender(1 / refresh, limit)
    timestep.advance((frame * 1000) / refresh, true, () => ticks.push(++count))
    if (render) draws++
  }
  return { draws, ticks }
}

describe('render frame pacing', () => {
  it.each([60, 120, 144, 165, 240])(
    'caps average presentations on a %s Hz browser without changing ticks',
    (refresh) => {
      const baseline = run(refresh, 0)
      for (const limit of FPS_LIMITS) {
        const result = run(refresh, limit)
        expect(result.draws).toBe(Math.min(refresh, limit || refresh) * 10)
        expect(result.ticks).toEqual(baseline.ticks)
        expect(result.ticks).toHaveLength(1200)
      }
    },
  )

  it('does not burst after stalls and reinitializes when the cap changes', () => {
    const pacer = new RenderFramePacer()
    expect(pacer.shouldRender(0, 60)).toBe(true)
    expect(pacer.shouldRender(1 / 240, 60)).toBe(false)
    expect(pacer.shouldRender(2, 60)).toBe(true)
    expect(pacer.shouldRender(1 / 240, 60)).toBe(false)
    expect(pacer.shouldRender(0, 30)).toBe(true)
    expect(pacer.shouldRender(0.01, 30)).toBe(false)
    pacer.reset()
    expect(pacer.shouldRender(0, 30)).toBe(true)
  })

  it('records main draws, not skipped callbacks or draws from other renderers', () => {
    const renderer = {}
    const other = {}
    beginPresentation(renderer, true)
    expect(isPresentationScheduled(renderer)).toBe(true)
    recordPresentation(renderer, 100)
    beginPresentation(renderer, false)
    expect(isPresentationScheduled(renderer)).toBe(false)
    expect(getPresentation(renderer)).toMatchObject({ serial: 1, presentedAt: 100 })
    expect(getPresentation(other)).toBeUndefined()
    beginPresentation(renderer, true)
    recordPresentation(renderer, 133.333)
    expect(getPresentation(renderer)).toMatchObject({ serial: 2, presentedAt: 133.333 })
  })
})
