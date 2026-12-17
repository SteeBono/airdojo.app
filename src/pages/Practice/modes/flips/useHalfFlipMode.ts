import { useLazyRef } from '../../shared/useLazyRef'
import { useCallback, useState } from 'react'
import { getLocalAxes } from '@/engine/orientation'
import {
  HalfFlipTracker,
  type HalfFlipOutcome,
  type HalfFlipPhase,
} from '@/physics/halfFlipExercise'
import type { CarControlsInput, CarTelemetry } from '@/physics/engine'

export function useHalfFlipMode() {
  const trackerRef = useLazyRef(() => new HalfFlipTracker())
  const [phase, setPhase] = useState<HalfFlipPhase>('ready')
  const [outcome, setOutcome] = useState<HalfFlipOutcome | null>(null)
  const [resetKey, setResetKey] = useState(0)
  const [attempts, setAttempts] = useState(0)
  const [successes, setSuccesses] = useState(0)
  const handleReset = useCallback(() => {
    trackerRef.current = new HalfFlipTracker()
    setPhase('ready')
    setOutcome(null)
    setResetKey((v) => v + 1)
  }, [trackerRef])
  const handlePhysicsTick = useCallback(
    (t: CarTelemetry, c: CarControlsInput) => {
      const current = trackerRef.current
      if (current.outcome) return
      const previousPhase = current.phase
      const { forward, up } = getLocalAxes(t.orientation)
      const result = current.advance({
        forward: [forward.x, forward.y, forward.z],
        upY: up.y,
        grounded: t.isOnGround,
        wheels: t.wheelsWithContact.filter(Boolean).length,
        hasJumped: t.hasJumped,
        isFlipping: t.isFlipping,
        pitch: c.pitch,
        roll: c.roll,
      })
      if (current.phase !== previousPhase) setPhase(current.phase)
      if (result) {
        setOutcome(result)
        setAttempts((v) => v + 1)
        if (result.success) setSuccesses((v) => v + 1)
      }
    },
    [trackerRef],
  )
  return {
    phase,
    outcome,
    resetKey,
    attempts,
    successes,
    handleReset,
    handlePhysicsTick,
  }
}
export type HalfFlipModeState = ReturnType<typeof useHalfFlipMode>
