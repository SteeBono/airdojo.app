import { describe, expect, it } from 'vitest'
import {
  advanceFallRecovery,
  initialFallRecoveryState,
  isArenaFloorContact,
  resumeAfterFall,
  type FallRecoveryInput,
} from './fallRecovery'

const landing: FallRecoveryInput = {
  mode: 'ask',
  delaySec: 3,
  deltaSec: 1 / 120,
  floorContact: true,
  clearOfFloor: false,
  completed: false,
}

describe('Rings fall recovery', () => {
  it('distinguishes the arena floor from elevated platform contact, even upside down', () => {
    expect(isArenaFloorContact(17, true)).toBe(true)
    expect(isArenaFloorContact(40, false)).toBe(true)
    expect(isArenaFloorContact(100, false)).toBe(false)
    expect(isArenaFloorContact(137, true)).toBe(false)
    expect(isArenaFloorContact(717, true)).toBe(false)
  })

  it('waits the configured delay and then pauses for a choice, without repeated fall events', () => {
    let state = advanceFallRecovery(initialFallRecoveryState(), landing).state
    expect(state.phase).toBe('falling')
    expect(state.falls).toBe(1)
    expect(state.remainingSec).toBe(3)
    for (let tick = 0; tick < 359; tick++) {
      const result = advanceFallRecovery(state, landing)
      expect(result.shouldRetry).toBe(false)
      state = result.state
    }
    expect(state.phase).toBe('falling')
    const last = advanceFallRecovery(state, landing)
    expect(last.state.phase).toBe('awaiting-action')
    expect(last.state.falls).toBe(1)
    expect(last.shouldRetry).toBe(false)
    expect(advanceFallRecovery(last.state, landing).state).toBe(last.state)
  })

  it('automatically retries only after the delay (or immediately when set to zero)', () => {
    const auto = {
      ...landing,
      mode: 'automatic' as const,
      delaySec: 1,
      deltaSec: 0.5,
    }
    const first = advanceFallRecovery(initialFallRecoveryState(), auto)
    expect(first.shouldRetry).toBe(false)
    const half = advanceFallRecovery(first.state, auto)
    expect(half.shouldRetry).toBe(false)
    expect(advanceFallRecovery(half.state, auto).shouldRetry).toBe(true)
    expect(
      advanceFallRecovery(initialFallRecoveryState(), { ...auto, delaySec: 0 }).shouldRetry,
    ).toBe(true)
  })

  it('does not reopen the modal after Continue until the car gets airborne again', () => {
    const first = advanceFallRecovery(initialFallRecoveryState(), { ...landing, delaySec: 0 }).state
    let state = resumeAfterFall(first, 'continue')
    state = advanceFallRecovery(state, landing).state
    expect(state.phase).toBe('active')
    expect(state.falls).toBe(1)
    state = advanceFallRecovery(state, {
      ...landing,
      floorContact: false,
      clearOfFloor: true,
    }).state
    state = advanceFallRecovery(state, landing).state
    expect(state.phase).toBe('falling')
    expect(state.falls).toBe(2)
  })

  it('counts manual-mode falls once and does not interrupt a completed course', () => {
    const first = advanceFallRecovery(initialFallRecoveryState(), { ...landing, mode: 'manual' })
    expect(first.state.phase).toBe('active')
    expect(first.state.falls).toBe(1)
    expect(first.shouldRetry).toBe(false)
    expect(advanceFallRecovery(first.state, { ...landing, mode: 'manual' }).state.falls).toBe(1)
    expect(
      advanceFallRecovery(initialFallRecoveryState(), { ...landing, completed: true }).state.falls,
    ).toBe(0)
  })
})
