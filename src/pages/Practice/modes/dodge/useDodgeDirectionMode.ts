import { useLazyRef } from '../../shared/useLazyRef'
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
import type { DifficultyLevel, Vector3Tuple } from '@/engine/types'
import {
  advanceDodgeTracking,
  buildDodgeTimeoutOutcome,
  generateDodgeExercise,
  INITIAL_DODGE_TRACKING,
  type DodgeOutcome,
  type DodgeTrackingState,
} from '@/physics/dodgeExercise'
import { recordAttempt } from '@/analytics/recorder'
import type { CarControlsInput, CarTelemetry } from '@/physics/engine'
import { createVehicleRuntime, type VehicleRuntime } from '@/vehicle/vehicleRuntime'

export const DODGE_DEFAULT_POSITION: Vector3Tuple = [0, 0, 0]
/** Matches `DodgeExerciseDriver.tsx`'s own default tick rate. */
const DODGE_TICK_RATE = 120
/** Matches the original driver's `Math.ceil(tickRate * 0.5)` drop-and-settle duration exactly. */
export const DODGE_SETTLE_TICKS = Math.ceil(DODGE_TICK_RATE * 0.5)

export interface DodgeDirectionModeState {
  sessionId: string
  difficulty: DifficultyLevel
  exercise: ReturnType<typeof generateDodgeExercise>
  outcome: DodgeOutcome | null
  sessionOutcomes: DodgeOutcome[]
  boost: number
  runtimeRef: RefObject<VehicleRuntime>

  resetKey: number
  handleNext: () => void
  handleDifficultyChange: (next: DifficultyLevel) => void

  handlePhysicsTick: (telemetry: CarTelemetry, controls: CarControlsInput) => void
  /** Throttled HUD publish (~8Hz, via `PhysicsVehicle`'s own `onFrame`): the boost gauge only;
   *  exercise outcomes publish immediately and directly from `handlePhysicsTick`, never through this. */
  handleFrame: (runtime: VehicleRuntime, telemetry: CarTelemetry | null) => void
}

export function useDodgeDirectionMode(): DodgeDirectionModeState {
  const [sessionId] = useState(() => crypto.randomUUID())
  const [baseSeed] = useState(() => Math.floor(Date.now() % 2 ** 31))
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('cardinal')
  const [exerciseIndex, setExerciseIndex] = useState(0)
  const [resetKey, setResetKey] = useState(0)
  const [outcome, setOutcome] = useState<DodgeOutcome | null>(null)
  const [sessionOutcomes, setSessionOutcomes] = useState<DodgeOutcome[]>([])
  const [boost, setBoost] = useState(0)

  // Real-time telemetry (velocity/steering/ground/boost-active), written imperatively every tick by
  // PlayerVehicle/PhysicsVehicle, read imperatively by Vehicle/ChaseCamera. Shares the same shape
  // Spatial Movement's runtime uses rather than duplicating an identical interface for a second mode.
  const runtimeRef = useLazyRef(createVehicleRuntime)

  const exercise = useMemo(
    () =>
      generateDodgeExercise({
        seed: baseSeed + exerciseIndex,
        difficulty,
      }),
    [baseSeed, exerciseIndex, difficulty],
  )
  // Kept in sync every render (not via an effect) so `handlePhysicsTick`/`handleResolvedInternal` can
  // stay referentially stable (`useCallback` with no deps on `exercise`) while always reading the
  // latest exercise; mirrors the original driver's own `exerciseRef.current = exercise` pattern.
  const exerciseRef = useRef(exercise)

  useLayoutEffect(() => {
    exerciseRef.current = exercise
  }, [exercise])

  const trackingRef = useRef<DodgeTrackingState>(INITIAL_DODGE_TRACKING)
  const pendingOutcomeRef = useRef<DodgeOutcome | null>(null)
  const simulatedMsRef = useRef(0)

  const handleResolvedInternal = useCallback((nextOutcome: DodgeOutcome) => {
    setOutcome(nextOutcome)
    setSessionOutcomes((history) => [...history, nextOutcome])
    // Only genuine dodge attempts are recorded; a timeout/early-landing/plain-double-jump has no
    // real angle to grade, same convention `src/analytics/recorder.ts` already follows elsewhere.
    if (nextOutcome.detail === 'dodged') {
      void recordAttempt(exerciseRef.current, nextOutcome.result).catch((error: unknown) => {
        console.error('Failed to record dodge attempt', error)
      })
    }
  }, [])

  const resetTracking = useCallback(() => {
    trackingRef.current = { ...INITIAL_DODGE_TRACKING }
    pendingOutcomeRef.current = null
    simulatedMsRef.current = 0
  }, [])

  const handleNext = useCallback(() => {
    setOutcome(null)
    setExerciseIndex((i) => i + 1)
    resetTracking()
    setResetKey((k) => k + 1)
  }, [resetTracking])

  const handleDifficultyChange = useCallback(
    (next: DifficultyLevel) => {
      setDifficulty(next)
      handleNext()
    },
    [handleNext],
  )

  /**
   * Fires once per ACTUAL physics tick (`PhysicsVehicleController`'s `onPhysicsTick`): preserves the
   * original driver's exact per-tick evaluation granularity and the exact outcome-classification logic
   * (`advanceDodgeTracking`/`buildDodgeTimeoutOutcome`), verbatim, just relocated. Never fires during
   * settling (`stepImmediate` never invokes `onPhysicsTick`) and never fires while frozen (`running:
   * false` means `world.advance()` simulates zero ticks); both match the original driver's behavior
   * exactly, since its own `advanceDodgeTracking` call was likewise only ever reached from inside
   * `timestep.advance`'s per-tick callback.
   */
  const handlePhysicsTick = useCallback(
    (telemetry: CarTelemetry, controls: CarControlsInput) => {
      simulatedMsRef.current += 1000 / DODGE_TICK_RATE
      const nowMs = simulatedMsRef.current
      const exercise = exerciseRef.current

      const allWheelsOnGround = telemetry.wheelsWithContact.every(Boolean)
      const dodgeCompleted = !telemetry.isFlipping && allWheelsOnGround
      const isTimedOut = exercise.timeLimitMs != null && nowMs >= exercise.timeLimitMs

      if (pendingOutcomeRef.current) {
        if (dodgeCompleted || isTimedOut) {
          const resolvedOutcome = pendingOutcomeRef.current
          pendingOutcomeRef.current = null
          handleResolvedInternal(resolvedOutcome)
        }
        return
      }

      if (trackingRef.current.resolved) return

      const { state, outcome: trackingOutcome } = advanceDodgeTracking(
        trackingRef.current,
        exercise,
        telemetry,
        controls,
        nowMs,
        sessionId,
      )
      trackingRef.current = state

      if (trackingOutcome) {
        if (!dodgeCompleted && !isTimedOut) {
          pendingOutcomeRef.current = trackingOutcome
        } else {
          handleResolvedInternal(trackingOutcome)
        }
      } else if (isTimedOut) {
        trackingRef.current = { ...trackingRef.current, resolved: true }
        handleResolvedInternal(
          buildDodgeTimeoutOutcome(trackingRef.current, exercise, sessionId, nowMs),
        )
      }
    },
    [handleResolvedInternal, sessionId],
  )

  const handleFrame = useCallback((_runtime: VehicleRuntime, telemetry: CarTelemetry | null) => {
    setBoost(telemetry?.boost ?? 0)
  }, [])

  return {
    sessionId,
    difficulty,
    exercise,
    outcome,
    sessionOutcomes,
    boost,
    runtimeRef,
    resetKey,
    handleNext,
    handleDifficultyChange,
    handlePhysicsTick,
    handleFrame,
  }
}
