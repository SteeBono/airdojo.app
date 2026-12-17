import { Vector3, type Group } from 'three'
import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { FRAME_PRIORITIES } from './framePriorities'
import { useVehicleAudio } from '@/audio/useVehicleAudio'
import { whenVehicleAudioAvailable } from '@/audio/AudioActivation'
import { sedanProfile } from '@/audio/EngineAudioProfiles'
import { UU_TO_SCENE } from '@/physics/coordinates'
import type { VehicleRuntime } from '../vehicle/vehicleRuntime'

interface VehicleAudioDriverProps {
  runtimeRef: RefObject<VehicleRuntime>
  vehicleRef: RefObject<Group | null>
  focused?: boolean
  volume?: number
  paused?: boolean
  /** Silences this vehicle's entire audio output (engine + boost + wind + movement) without affecting
   *  any other vehicle, pausing, or resetting RPM/gear state — see `EngineAudioManager.setMuted()`. */
  muted?: boolean
}

export function VehicleAudioDriver({
  runtimeRef,
  vehicleRef,
  focused = true,
  volume = 0.65,
  paused = false,
  muted = false,
}: VehicleAudioDriverProps) {
  const { start, update, reset, updateSpatialPosition, invalidateSpatialPosition } =
    useVehicleAudio(sedanProfile, volume, paused, muted, true, focused)
  const positionRef = useRef(new Vector3())

  const lastRespawnIdRef = useRef<number | null>(null)
  const wasReadyRef = useRef(false)
  const startRef = useRef(start)
  useLayoutEffect(() => {
    startRef.current = start
  }, [start])

  useEffect(() => {
    return whenVehicleAudioAvailable(() => {
      void startRef.current().catch((error) => console.error('[VehicleAudio]', error))
    })
  }, [])

  useFrame((_, delta) => {
    const runtime = runtimeRef.current

    if (!runtime.physicsReady) {
      invalidateSpatialPosition()
      if (wasReadyRef.current) reset()
      wasReadyRef.current = false
      return
    }
    wasReadyRef.current = true

    const respawned = runtime.respawnId !== lastRespawnIdRef.current
    if (respawned) {
      lastRespawnIdRef.current = runtime.respawnId
      reset()
    }

    const vehicle = vehicleRef.current
    if (vehicle) {
      vehicle.getWorldPosition(positionRef.current)
      updateSpatialPosition(positionRef.current, respawned)
    } else {
      invalidateSpatialPosition()
    }

    if (paused) return

    const speedKmh = (runtime.velocity.length() / UU_TO_SCENE) * 0.036

    update(
      {
        speedKmh,
        throttle: runtime.throttle,
        acceleratePressed: runtime.acceleratePressed,
        reversePressed: runtime.reversePressed,
        isOnGround: runtime.isOnGround,
        isBoosting: runtime.isBoosting,
        isFlipping: runtime.isFlipping,
        hasJumped: runtime.hasJumped,
        hasDoubleJumped: runtime.hasDoubleJumped,
        hasFlipped: runtime.hasFlipped,
      },
      delta,
    )
  }, FRAME_PRIORITIES.EFFECTS)

  return null
}
