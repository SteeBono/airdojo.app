import { useLazyRef } from '../../shared/useLazyRef'
import { useCallback, useState } from 'react'
import { getLocalAxes } from '@/engine/orientation'
import {
  ForwardFlipTracker,
  type ForwardFlipKind,
  type ForwardFlipOutcome,
  type ForwardFlipPhase,
} from '@/physics/forwardFlipExercise'
import type { CarControlsInput, CarTelemetry } from '@/physics/engine'

export function useForwardFlipMode(kind: ForwardFlipKind) {
  const trackerRef = useLazyRef(() => new ForwardFlipTracker(kind))
  const [phase, setPhase] = useState<ForwardFlipPhase>('ready')
  const [outcome, setOutcome] = useState<ForwardFlipOutcome | null>(null)
  const [resetKey, setResetKey] = useState(0)
  const [attempts, setAttempts] = useState(0)
  const [successes, setSuccesses] = useState(0)
  const handleReset = useCallback(() => {
    trackerRef.current = new ForwardFlipTracker(kind)
    setPhase('ready')
    setOutcome(null)
    setResetKey((v) => v + 1)
  }, [kind, trackerRef])
  const handlePhysicsTick = useCallback(
    (t: CarTelemetry, c: CarControlsInput) => {
      const current = trackerRef.current
      if (current.outcome) return
      const previousPhase = current.phase
      const { forward, up } = getLocalAxes(t.orientation)
      const result = current.advance({
        forward: [forward.x, forward.y, forward.z],
        velocity: t.linearVelocity,
        upY: up.y,
        grounded: t.isOnGround,
        wheels: t.wheelsWithContact.filter(Boolean).length,
        hasJumped: t.hasJumped,
        isFlipping: t.isFlipping,
        pitch: c.pitch,
        yaw: c.yaw,
        roll: c.roll,
        boost: c.boost,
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
export type ForwardFlipModeState = ReturnType<typeof useForwardFlipMode>
