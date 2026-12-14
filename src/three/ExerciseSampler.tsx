import { useLayoutEffect, useRef } from 'react'
import { useFrameSync } from './useFrameSync'
import type { Bindings } from '@/input/bindings'
import type { TimedInput } from '@/engine/types'

interface ExerciseSamplerProps {
  running?: boolean
  bindings: Bindings
  deadzone: number
  timeLimitMs?: number
  onResolved: (samples: TimedInput[]) => void
}

function magnitude(input: { x: number; y: number }): number {
  return Math.hypot(input.x, input.y)
}

export function ExerciseSampler({
  running = true,
  bindings,
  deadzone,
  timeLimitMs,
  onResolved,
}: ExerciseSamplerProps) {
  const samplesRef = useRef<TimedInput[]>([])
  const lastClockRef = useRef<number | null>(null)
  const elapsedRef = useRef(0)
  const resolvedRef = useRef(false)
  const onResolvedRef = useRef(onResolved)
  useLayoutEffect(() => {
    onResolvedRef.current = onResolved
  }, [onResolved])

  useFrameSync(bindings, deadzone, (snapshot, elapsedMs, inputReady) => {
    const previousClock = lastClockRef.current
    lastClockRef.current = elapsedMs
    if (resolvedRef.current) return
    if (!running || !inputReady) {
      // Do not mistake a suppressed menu input for an intentional stick release.
      if (
        samplesRef.current.length &&
        magnitude(samplesRef.current[samplesRef.current.length - 1]!) > 0
      )
        samplesRef.current = []
      return
    }
    elapsedRef.current += previousClock === null ? 0 : Math.max(0, elapsedMs - previousClock)
    const atMs = elapsedRef.current

    const previous = samplesRef.current[samplesRef.current.length - 1]
    const sample: TimedInput = {
      x: snapshot.stick.x,
      y: snapshot.stick.y,
      atMs,
    }
    samplesRef.current.push(sample)

    const wasIntentional =
      previous != null && magnitude(previous) > 0 && magnitude(previous) >= deadzone
    const isIntentional = magnitude(sample) > 0 && magnitude(sample) >= deadzone
    const releasedAfterInput = wasIntentional && !isIntentional
    const timedOut = timeLimitMs != null && atMs >= timeLimitMs

    if (releasedAfterInput || timedOut) {
      resolvedRef.current = true
      onResolvedRef.current(samplesRef.current.slice())
    }
  })

  return null
}
