import { useLazyRef } from '../../shared/useLazyRef'
import { useCallback, useRef, useState, type RefObject } from 'react'
import { distanceTo, randomSpatialTarget } from '@/engine/vectorMath'
import type { Vector3Tuple } from '@/engine/types'
import type { CarTelemetry } from '@/physics/engine'
import { createVehicleRuntime, type VehicleRuntime } from '@/vehicle/vehicleRuntime'

export interface SpatialFrameState {
  /** Null until the WASM engine finishes its async load and the car is spawned. */
  telemetry: CarTelemetry | null
  target: Vector3Tuple
  steering: number
  reachedCount: number
  elapsedMs: number
  /** Visual boost state derived from the applied controls and available boost. */
  isBoosting: boolean
  /** Incremented on initial spawn and every respawn so visual effects can discard stale particles. */
  respawnId: number
}

const INITIAL_TARGET: Vector3Tuple = [0, 3, -14]
/** Scene-unit spawn/respawn position: passed as `PlayerVehicle`'s `respawn.position`; applied to the
 *  vehicle `Group` imperatively by `PhysicsVehicleController` once the WASM engine finishes loading. */
export const SPATIAL_DEFAULT_POSITION: Vector3Tuple = [0, 2, 0]
const SPATIAL_DEFAULT_VELOCITY: Vector3Tuple = [0, 0, 0]

export const SPATIAL_REACH_RADIUS = 1.4

const SPATIAL_TICK_RATE = 120

const INITIAL_FRAME: SpatialFrameState = {
  telemetry: null,
  target: INITIAL_TARGET,
  steering: 0,
  reachedCount: 0,
  elapsedMs: 0,
  isBoosting: false,
  respawnId: 0,
}

export interface SpatialMovementModeState {
  resetKey: number
  frame: SpatialFrameState
  setFrame: (frame: SpatialFrameState) => void
  runtimeRef: RefObject<VehicleRuntime>
  resetRequestedRef: RefObject<boolean>
  handleReset: () => void
  position: Vector3Tuple
  linearVelocity: Vector3Tuple

  handlePhysicsTick: (telemetry: CarTelemetry) => void
  /** Throttled HUD publish (~8Hz, via `PhysicsVehicle`'s own `onFrame`): builds the full
   *  `SpatialFrameState` from this tick's telemetry/runtime plus the target/reachedCount/elapsedMs
   *  refs `handlePhysicsTick` maintains. */
  handleFrame: (runtime: VehicleRuntime, telemetry: CarTelemetry | null) => void
}

export function useSpatialMovementMode(): SpatialMovementModeState {
  const [resetKey, setResetKey] = useState(0)
  const [frame, setFrame] = useState<SpatialFrameState>(INITIAL_FRAME)
  // Real-time telemetry (velocity/steering/ground/boost), written
  // imperatively every tick by PlayerVehicle/PhysicsVehicle, read imperatively by
  // Vehicle/ChaseCamera/BoostEffect. Position/orientation live on the
  // vehicle's own Group ref instead of being duplicated here.
  const runtimeRef = useLazyRef(createVehicleRuntime)

  const resetRequestedRef = useRef(false)

  const targetRef = useRef<Vector3Tuple>(INITIAL_TARGET)
  const reachedCountRef = useRef(0)
  const elapsedMsRef = useRef(0)

  const handleReset = useCallback(() => {
    targetRef.current = INITIAL_TARGET
    reachedCountRef.current = 0
    elapsedMsRef.current = 0
    setFrame(INITIAL_FRAME)
    setResetKey((k) => k + 1)
    resetRequestedRef.current = true
  }, [])

  const handlePhysicsTick = useCallback((telemetry: CarTelemetry) => {
    elapsedMsRef.current += 1000 / SPATIAL_TICK_RATE
    if (distanceTo(telemetry.position, targetRef.current) <= SPATIAL_REACH_RADIUS) {
      reachedCountRef.current += 1
      targetRef.current = randomSpatialTarget(telemetry.position, Math.random)
    }
  }, [])

  const handleFrame = useCallback((runtime: VehicleRuntime, telemetry: CarTelemetry | null) => {
    setFrame({
      telemetry,
      target: targetRef.current,
      steering: runtime.steering,
      reachedCount: reachedCountRef.current,
      elapsedMs: elapsedMsRef.current,
      isBoosting: runtime.isBoosting,
      respawnId: runtime.respawnId,
    })
  }, [])

  return {
    resetKey,
    frame,
    setFrame,
    runtimeRef,
    resetRequestedRef,
    handleReset,
    position: frame.telemetry?.position ?? SPATIAL_DEFAULT_POSITION,
    linearVelocity: frame.telemetry?.linearVelocity ?? SPATIAL_DEFAULT_VELOCITY,
    handlePhysicsTick,
    handleFrame,
  }
}
