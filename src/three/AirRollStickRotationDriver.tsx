import { useRef, type RefObject } from 'react'
import type { Group } from 'three'
import { useFrameSync } from './useFrameSync'
import { advanceByLocalAngularVelocityDegPerSec } from '@/engine/dynamicRotation'
import type { Bindings } from '@/input/bindings'
import type { Orientation } from '@/engine/types'
import { MAX_DELTA_SEC } from '@/physics/fixedTimestep'

const STICK_ROTATION_MAX_DEG_PER_SEC = 180

interface AirRollStickRotationDriverProps {
  bindings: Bindings
  deadzone: number
  aerialSensitivity: number
  running: boolean
  startOrientation: Orientation
  vehicleRef: RefObject<Group | null>
}

export function AirRollStickRotationDriver({
  bindings,
  deadzone,
  aerialSensitivity,
  running,
  startOrientation,
  vehicleRef,
}: AirRollStickRotationDriverProps) {
  const orientationRef = useRef<Orientation>(startOrientation)
  const lastClockMsRef = useRef<number | null>(null)

  useFrameSync(bindings, deadzone, (snapshot, elapsedMs, inputReady) => {
    const previousClock = lastClockMsRef.current
    lastClockMsRef.current = elapsedMs
    const dtSec =
      previousClock == null
        ? 0
        : Math.min(MAX_DELTA_SEC, Math.max(0, (elapsedMs - previousClock) / 1000))

    if (running && inputReady && dtSec > 0) {
      const pitchRate = -snapshot.stick.y * aerialSensitivity * STICK_ROTATION_MAX_DEG_PER_SEC
      const yawRate = -snapshot.stick.x * aerialSensitivity * STICK_ROTATION_MAX_DEG_PER_SEC
      orientationRef.current = advanceByLocalAngularVelocityDegPerSec(
        orientationRef.current,
        pitchRate,
        yawRate,
        0,
        dtSec,
      )
    }

    if (vehicleRef.current) {
      const [x, y, z, w] = orientationRef.current.quaternion
      vehicleRef.current.quaternion.set(x, y, z, w)
    }
  })

  return null
}
