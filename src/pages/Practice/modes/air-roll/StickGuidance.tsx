import { requestGameplayRelease } from '@/input/gameplayInput'
import { useUIStore } from '@/state/uiStore'
import { useEffect, useRef, useState } from 'react'
import { useInputSource } from '@/input/useInputSource'
import { StickVisualizer } from '@/svg/StickVisualizer'
import { computeAngularErrorDeg } from '@/engine/validation'
import type { AssistLevel, StickInput } from '@/engine/types'
import type { Bindings } from '@/input/bindings'

interface StickGuidanceProps {
  assistLevel: AssistLevel
  bindings: Bindings
  deadzone: number
  expected: StickInput
  resolved: boolean
  withinTolerance?: boolean
  /** Called once per Jump-button press, but only while `resolved` is true: lets players advance to the next exercise without touching the mouse. */
  onAdvance?: () => void
}

const DELAYED_GUIDANCE_MS = 1500

function magnitude(input: StickInput): number {
  return Math.hypot(input.x, input.y)
}

export function StickGuidance({
  assistLevel,
  bindings,
  deadzone,
  expected,
  resolved,
  withinTolerance,
  onAdvance,
}: StickGuidanceProps) {
  const snapshot = useInputSource(bindings, deadzone)
  const paused = useUIStore((s) => s.isPauseMenuOpen)
  const [delayElapsed, setDelayElapsed] = useState(false)
  const wasJumpPressedRef = useRef(false)
  const [previousGuidance, setPreviousGuidance] = useState({ assistLevel, expected })

  if (previousGuidance.assistLevel !== assistLevel || previousGuidance.expected !== expected) {
    setPreviousGuidance({ assistLevel, expected })
    setDelayElapsed(false)
  }

  useEffect(() => {
    if (assistLevel !== 'delayed') return
    const timer = setTimeout(() => setDelayElapsed(true), DELAYED_GUIDANCE_MS)
    return () => clearTimeout(timer)
  }, [assistLevel, expected])

  useEffect(() => {
    const jumpPressed = snapshot.buttons.jump
    if (
      snapshot.id === 'keyboard' &&
      !paused &&
      jumpPressed &&
      !wasJumpPressedRef.current &&
      resolved &&
      !document.activeElement?.matches('button, a, input, select, textarea, [data-pad-adjust]')
    ) {
      requestGameplayRelease()
      onAdvance?.()
    }
    wasJumpPressedRef.current = jumpPressed
  }, [snapshot.id, snapshot.buttons.jump, resolved, onAdvance, paused])

  const showGhost =
    assistLevel === 'full' ||
    assistLevel === 'direction-only' ||
    (assistLevel === 'on-error' && resolved && withinTolerance === false) ||
    (assistLevel === 'delayed' && delayElapsed)

  const expectedMagnitude = magnitude(expected) || 1
  const ghost = showGhost
    ? assistLevel === 'direction-only'
      ? { x: expected.x / expectedMagnitude, y: expected.y / expectedMagnitude }
      : expected
    : null

  const angularErrorDeg =
    magnitude(snapshot.stick) >= deadzone ? computeAngularErrorDeg(snapshot.stick, expected) : null

  return (
    <div className="flex flex-col items-center gap-3">
      <StickVisualizer
        x={snapshot.stick.x}
        y={snapshot.stick.y}
        ghost={ghost}
        deadzone={deadzone}
        label="Live stick input"
      />
      <p className="text-sm text-neutral-600">
        {angularErrorDeg == null
          ? 'Awaiting input…'
          : `Angular error: ${angularErrorDeg.toFixed(1)}°`}
      </p>
    </div>
  )
}
