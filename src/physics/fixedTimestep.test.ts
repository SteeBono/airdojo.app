import { describe, expect, it, vi } from 'vitest'
import { FixedTimestep } from './fixedTimestep'

describe('FixedTimestep', () => {
  it('does not advance on the first frame', () => {
    const timestep = new FixedTimestep()
    const step = vi.fn()

    timestep.advance(0, true, step)

    expect(step).not.toHaveBeenCalled()
  })

  it.each([30, 60, 120, 144, 240])('executes 120 physics ticks per second at %s FPS', (fps) => {
    const timestep = new FixedTimestep({
      tickRate: 120,
    })

    const step = vi.fn()

    timestep.advance(0, true, step)

    for (let frame = 1; frame <= fps; frame++) {
      timestep.advance((frame * 1000) / fps, true, step)
    }

    expect(step).toHaveBeenCalledTimes(120)
  })

  it('limits catch-up ticks after a browser hitch', () => {
    const timestep = new FixedTimestep()
    const step = vi.fn()

    timestep.advance(0, true, step)
    timestep.advance(5000, true, step)

    expect(step).toHaveBeenCalledTimes(6)
  })

  it('returns to normal speed immediately after a hitch', () => {
    const timestep = new FixedTimestep()
    const step = vi.fn()

    timestep.advance(0, true, step)
    timestep.advance(5000, true, step)

    step.mockClear()

    timestep.advance(5000 + 1000 / 60, true, step)

    expect(step).toHaveBeenCalledTimes(2)
  })

  it('does not advance while paused', () => {
    const timestep = new FixedTimestep()
    const step = vi.fn()

    timestep.advance(0, false, step)
    timestep.advance(1000, false, step)

    expect(step).not.toHaveBeenCalled()
  })

  it('does not accumulate paused simulation time', () => {
    const timestep = new FixedTimestep()
    const step = vi.fn()

    timestep.advance(0, true, step)
    timestep.advance(10000, false, step)

    timestep.advance(10000 + 1000 / 60, true, step)

    expect(step).toHaveBeenCalledTimes(2)
  })

  it('supports advancing exactly one physics tick', () => {
    const timestep = new FixedTimestep()
    const step = vi.fn()

    timestep.singleStep(1000, step)

    expect(step).toHaveBeenCalledTimes(1)
  })

  it('clears accumulated time on reset', () => {
    const timestep = new FixedTimestep()
    const step = vi.fn()

    timestep.advance(0, true, step)
    timestep.advance(5, true, step)

    timestep.reset()

    timestep.advance(10000, true, step)

    expect(step).not.toHaveBeenCalled()
  })

  it('handles a clock moving backwards', () => {
    const timestep = new FixedTimestep()
    const step = vi.fn()

    timestep.advance(1000, true, step)
    timestep.advance(0, true, step)

    expect(step).not.toHaveBeenCalled()
  })

  it('reset(clockElapsedMs) re-syncs the clock so the same tick simulates zero ticks', () => {

    const timestep = new FixedTimestep()
    const step = vi.fn()

    timestep.advance(0, true, step)
    timestep.advance(90, true, step) // most of a 120Hz tick accumulated, not yet enough to step

    step.mockClear()
    timestep.reset(90)
    timestep.advance(90, true, step)

    expect(step).not.toHaveBeenCalled()
  })

  it('reset(clockElapsedMs) while paused does not leave stale accumulated time for when resumed', () => {
    const timestep = new FixedTimestep()
    const step = vi.fn()

    timestep.advance(0, true, step)
    timestep.advance(1000, false, step) // paused for a while

    // Reset Training pressed while still paused.
    timestep.reset(1000)

    // Resume training — the very next frame after resuming should simulate
    // only the time since the reset, not a multi-second backlog.
    step.mockClear()
    timestep.advance(1000 + 1000 / 60, true, step)

    expect(step).toHaveBeenCalledTimes(2)
  })

  it('supports repeated pause/reset/resume cycles without accumulating stale time', () => {
    const timestep = new FixedTimestep()
    const step = vi.fn()
    let clock = 0

    timestep.advance(clock, true, step) // first-ever call never steps

    for (let cycle = 0; cycle < 5; cycle++) {
      clock += 1000 / 60
      timestep.advance(clock, true, step) // play normally for a frame
      clock += 500
      timestep.advance(clock, false, step) // pause
      timestep.reset(clock) // Reset Training while paused
      clock += 1000 / 60

      step.mockClear()
      timestep.advance(clock, true, step) // resume

      expect(step).toHaveBeenCalledTimes(2)
    }
  })

  it('respects the maximum number of ticks per frame', () => {
    const timestep = new FixedTimestep({
      tickRate: 120,
      maxTicksPerFrame: 3,
      maxDeltaSec: 1,
    })

    const step = vi.fn()

    timestep.advance(0, true, step)
    timestep.advance(1000, true, step)

    expect(step).toHaveBeenCalledTimes(3)
  })
})
