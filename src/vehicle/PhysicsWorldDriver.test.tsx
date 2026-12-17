// @vitest-environment jsdom
import { render } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { PhysicsWorldDriver } from './PhysicsWorldDriver'
import type { PhysicsWorldHandle } from './PhysicsWorld'

const { useFrame } = vi.hoisted(() => ({ useFrame: vi.fn() }))
vi.mock('@react-three/fiber', () => ({ useFrame }))

function mountDriver() {
  const world = { resetClock: vi.fn(), tickFrame: vi.fn(() => 2) }
  const onTick = vi.fn()
  const component = (running: boolean) => (
    <PhysicsWorldDriver
      world={world as unknown as PhysicsWorldHandle}
      running={running}
      simulationSpeed={1}
      infiniteBoost
      interpolate
      onTick={onTick}
    />
  )
  const view = render(component(true))
  const frame = (seconds: number, lost = false) => {
    const callback = useFrame.mock.calls.at(-1)![0] as (state: {
      clock: { elapsedTime: number }
      gl: { getContext: () => { isContextLost: () => boolean } }
    }) => void
    callback({
      clock: { elapsedTime: seconds },
      gl: { getContext: () => ({ isContextLost: () => lost }) },
    })
  }
  return { world, onTick, frame, view, component }
}

describe('PhysicsWorldDriver context loss', () => {
  beforeEach(() => {
    useFrame.mockClear()
  })

  afterEach(() => {
    delete window.__AIRDOJO_BENCHMARK__
  })

  it('publishes physics ticks with profiling off and only times CPU when enabled', () => {
    const { frame, view } = mountDriver()
    const sample = vi.fn()
    // Install after mounting: the driver must look up the live probe every frame.
    window.__AIRDOJO_BENCHMARK__ = { onPhysics: sample }
    frame(1)
    expect(sample).toHaveBeenLastCalledWith({
      timestamp: expect.any(Number),
      ticks: 2,
      cpuMs: null,
    })
    window.__AIRDOJO_BENCHMARK__.profilePhysicsCpu = true
    frame(2)
    expect(sample).toHaveBeenLastCalledWith({
      timestamp: expect.any(Number),
      ticks: 2,
      cpuMs: expect.any(Number),
    })
    delete window.__AIRDOJO_BENCHMARK__.onPhysics
    frame(3)
    expect(sample).toHaveBeenCalledTimes(2)
    view.unmount()
  })

  it('does not advance ticks while WebGL is lost and resets the clock on recovery', () => {
    const { world, onTick, frame, view } = mountDriver()
    frame(1)
    expect(world.tickFrame).toHaveBeenCalledWith(1000, true, 1, true, true)
    frame(2, true)
    frame(10, true)
    expect(world.tickFrame).toHaveBeenCalledTimes(1)
    expect(world.resetClock.mock.calls).toEqual([[2000], [10000]])
    expect(onTick.mock.calls).toEqual([[2], [0], [0]])
    frame(11)
    expect(world.resetClock).toHaveBeenLastCalledWith(11000)
    expect(world.tickFrame).toHaveBeenLastCalledWith(11000, true, 1, true, true)
    expect(world.resetClock.mock.invocationCallOrder.at(-1)!).toBeLessThan(
      world.tickFrame.mock.invocationCallOrder.at(-1)!,
    )
    frame(12)
    expect(world.resetClock).toHaveBeenCalledTimes(3)
    view.unmount()
  })

  it('continues to honor the session pause state after recovery', () => {
    const { world, frame, view, component } = mountDriver()
    frame(1, true)
    view.rerender(component(false))
    frame(2)
    expect(world.tickFrame).toHaveBeenCalledWith(2000, false, 1, true, true)
    view.unmount()
  })
})
