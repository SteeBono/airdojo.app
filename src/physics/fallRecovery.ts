/** Pure recovery state machine for the Rings driver. No React, WASM or browser dependencies. */
export type FallRecoveryMode = 'automatic' | 'ask' | 'manual'
export type FallRecoveryAction = 'retry' | 'continue' | 'restart'
export type FallRecoveryPhase = 'active' | 'falling' | 'awaiting-action'

export interface FallRecoveryState {
  phase: FallRecoveryPhase
  remainingSec: number
  falls: number
  /** Acknowledge this ground incident until the car gets clearly airborne again. */
  ignoreFloorUntilAirborne: boolean
}

export function initialFallRecoveryState(): FallRecoveryState {
  return {
    phase: 'active',
    remainingSec: 0,
    falls: 0,
    ignoreFloorUntilAirborne: false,
  }
}

export function resumeAfterFall(
  state: FallRecoveryState,
  action: FallRecoveryAction,
): FallRecoveryState {
  return {
    ...state,
    phase: 'active',
    remainingSec: 0,
    ignoreFloorUntilAirborne: action === 'continue',
  }
}

/** Floor contact uses a low world-height band in addition to the wheel-contact signal.
 * The lower threshold also catches cars landing on their roof/side, when isOnGround can be false.
 * Generated platforms always have a top at least 120uu above the arena floor. */
export function isArenaFloorContact(heightUU: number, isOnGround: boolean): boolean {
  return heightUU <= 45 || (isOnGround && heightUU <= 70)
}

export interface FallRecoveryInput {
  mode: FallRecoveryMode
  delaySec: number
  /** Active real-time equivalent of the simulated tick (not scaled gameplay time). */
  deltaSec: number
  floorContact: boolean
  clearOfFloor: boolean
  completed: boolean
}

export function advanceFallRecovery(
  state: FallRecoveryState,
  input: FallRecoveryInput,
): {
  state: FallRecoveryState
  shouldRetry: boolean
} {
  const result = (next: FallRecoveryState, shouldRetry = false) => ({ state: next, shouldRetry })
  if (input.completed) return result({ ...state, phase: 'active', remainingSec: 0 })
  if (state.phase === 'awaiting-action') return result(state)

  function finishDelay(next: FallRecoveryState) {
    return result(
      {
        ...next,
        phase: 'awaiting-action',
        remainingSec: 0,
      },
      input.mode === 'automatic',
    )
  }

  if (state.phase === 'falling') {
    if (input.mode === 'manual') return result(resumeAfterFall(state, 'continue'))
    const remainingSec = Math.max(0, state.remainingSec - Math.max(0, input.deltaSec))
    return remainingSec <= 1e-8 ? finishDelay(state) : result({ ...state, remainingSec })
  }

  if (state.ignoreFloorUntilAirborne) {
    return result(input.clearOfFloor ? { ...state, ignoreFloorUntilAirborne: false } : state)
  }
  if (!input.floorContact) return result(state)

  const next: FallRecoveryState = {
    ...state,
    falls: state.falls + 1,
    ignoreFloorUntilAirborne: true,
  }
  if (input.mode === 'manual') return result(next)
  const remainingSec = Number.isFinite(input.delaySec)
    ? Math.min(10, Math.max(0, input.delaySec))
    : 3
  return remainingSec === 0
    ? finishDelay(next)
    : result({ ...next, phase: 'falling', remainingSec })
}
