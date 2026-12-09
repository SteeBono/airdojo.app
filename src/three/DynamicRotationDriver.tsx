import { useLayoutEffect, useRef, type RefObject } from 'react'
import type { Group } from 'three'
import { useFrameSync } from './useFrameSync'
import {
  advanceAutoRoll,
  computeVariableRollRate,
  randomRollOrientation,
} from '@/engine/dynamicRotation'
import { computeRecommendedInput } from '@/engine/targeting'
import { computeAngularErrorDeg } from '@/engine/validation'
import { IDENTITY_ORIENTATION } from '@/engine/orientation'
import type { Bindings } from '@/input/bindings'
import type { Orientation, TargetDirection } from '@/engine/types'
import { MAX_DELTA_SEC } from '@/physics/fixedTimestep'

export interface DynamicFrameState {
  orientation: Orientation
  elapsedMs: number
  withinToleranceMs: number
}

export type RotationMode = 'continuous' | 'random-jumps' | 'step'

export type SpeedMode = 'constant' | 'variable'

interface DynamicRotationDriverProps {
  bindings: Bindings
  deadzone: number
  running: boolean
  rotationMode: RotationMode
  speedMode: SpeedMode
  rollRateDegPerSec: number

  rollDirection: 1 | -1
  /** Seconds between jumps when `rotationMode === 'random-jumps'`. */
  jumpIntervalSec: number
  /** Degrees applied per press when `rotationMode === 'step'`. */
  stepDegrees: number
  /** Incremented by the caller to request one manual step; watched for changes, not read as a count. */
  stepTrigger: number
  target: TargetDirection
  angularToleranceDeg: number
  onFrame: (state: DynamicFrameState) => void

  vehicleRef?: RefObject<Group | null>
}

function magnitude(input: { x: number; y: number }): number {
  return Math.hypot(input.x, input.y)
}

export function DynamicRotationDriver({
  bindings,
  deadzone,
  running,
  rotationMode,
  speedMode,
  rollRateDegPerSec,
  rollDirection,
  jumpIntervalSec,
  stepDegrees,
  stepTrigger,
  target,
  angularToleranceDeg,
  onFrame,
  vehicleRef,
}: DynamicRotationDriverProps) {
  const orientationRef = useRef<Orientation>(IDENTITY_ORIENTATION)
  const elapsedMsRef = useRef(0)
  const withinToleranceMsRef = useRef(0)
  const lastClockMsRef = useRef<number | null>(null)
  const nextJumpAtSecRef = useRef<number | null>(null)
  const lastStepTriggerRef = useRef(stepTrigger)
  const onFrameRef = useRef(onFrame)
  useLayoutEffect(() => {
    onFrameRef.current = onFrame
  }, [onFrame])

  useFrameSync(bindings, deadzone, (snapshot, clockElapsedMs) => {
    const lastMs = lastClockMsRef.current
    lastClockMsRef.current = clockElapsedMs

    const dtSec =
      lastMs == null ? 0 : Math.min(MAX_DELTA_SEC, Math.max(0, (clockElapsedMs - lastMs) / 1000))

    if (running) {
      elapsedMsRef.current += dtSec * 1000

      const elapsedSec = elapsedMsRef.current / 1000

      if (rotationMode === 'continuous' && dtSec > 0) {
        const rate =
          speedMode === 'variable'
            ? computeVariableRollRate(rollRateDegPerSec, elapsedSec)
            : rollRateDegPerSec

        orientationRef.current = advanceAutoRoll(
          orientationRef.current,
          rate * rollDirection,
          dtSec,
        )
      } else if (rotationMode === 'random-jumps') {
        if (nextJumpAtSecRef.current == null) {
          nextJumpAtSecRef.current = elapsedSec + jumpIntervalSec
        } else if (elapsedSec >= nextJumpAtSecRef.current) {
          orientationRef.current = randomRollOrientation(Math.random)
          nextJumpAtSecRef.current = elapsedSec + jumpIntervalSec
        }
      } else if (rotationMode === 'step') {
        if (stepTrigger !== lastStepTriggerRef.current) {
          lastStepTriggerRef.current = stepTrigger

          orientationRef.current = advanceAutoRoll(
            orientationRef.current,
            stepDegrees * rollDirection,
            1,
          )
        }
      }

      if (dtSec > 0) {
        const recommended = computeRecommendedInput(orientationRef.current, target)

        if (!recommended.degenerate && magnitude(snapshot.stick) >= deadzone) {
          const angularErrorDeg = computeAngularErrorDeg(snapshot.stick, recommended)

          if (angularErrorDeg <= angularToleranceDeg) {
            withinToleranceMsRef.current += dtSec * 1000
          }
        }
      }
    }

    if (vehicleRef?.current) {
      const [x, y, z, w] = orientationRef.current.quaternion
      vehicleRef.current.quaternion.set(x, y, z, w)
    }

    onFrameRef.current({
      orientation: orientationRef.current,
      elapsedMs: elapsedMsRef.current,
      withinToleranceMs: withinToleranceMsRef.current,
    })
  })

  return null
}
