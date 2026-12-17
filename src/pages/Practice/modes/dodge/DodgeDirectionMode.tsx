import { ScenePreparation } from '@/three/ScenePreparation'
import type { RefObject } from 'react'
import type { Group } from 'three'
import { IDENTITY_ORIENTATION } from '@/engine/orientation'
import type { Bindings } from '@/input/bindings'
import type { CameraSettings, ControlSettings, VehicleModelId } from '@/state/settingsStore'
import { DodgeTargetArrow } from '@/three/DodgeTargetArrow'
import { usePhysicsWorld } from '@/vehicle/PhysicsWorld'
import { PhysicsWorldDriver } from '@/vehicle/PhysicsWorldDriver'
import { PlayerVehicle } from '@/vehicle/PlayerVehicle'
import {
  DODGE_DEFAULT_POSITION,
  DODGE_SETTLE_TICKS,
  type DodgeDirectionModeState,
} from './useDodgeDirectionMode'

interface DodgeDirectionSceneProps {
  state: DodgeDirectionModeState
  vehicleRef: RefObject<Group | null>
  bindings: Bindings
  deadzone: number
  controlSettings: ControlSettings
  cameraSettings: CameraSettings
  vehicleModel: VehicleModelId
  isPaused: boolean
  simulationSpeed: number
  /** Global Graphics Settings toggle (`settingsStore.physicsInterpolation`), forwarded unchanged;
   *  see `PhysicsWorldDriver`'s own doc comment. Defaults to `false` (disabled) if omitted. */
  interpolate?: boolean
}

const DODGE_TICK_RATE = 120
/** Full tank on spawn/respawn: matches the original driver's hardcoded `100`. */
const DODGE_SPAWN_BOOST = 100

export function DodgeDirectionScene({
  state,
  vehicleRef,
  bindings,
  deadzone,
  controlSettings,
  cameraSettings,
  vehicleModel,
  isPaused,
  simulationSpeed,
  interpolate,
}: DodgeDirectionSceneProps) {
  // Dodge freezes (stops simulating) once an outcome is resolved, until "Next" is pressed, same
  // condition the original driver's Scene used to compute its own `running` prop.
  const running = !isPaused && !state.outcome

  const world = usePhysicsWorld({
    tickRate: DODGE_TICK_RATE,
  })

  return (
    <>
      <PhysicsWorldDriver
        world={world}
        running={running}
        simulationSpeed={simulationSpeed}
        infiniteBoost={false}
        interpolate={interpolate}
      />
      <PlayerVehicle
        world={world}
        vehicleId="player"
        bindings={bindings}
        deadzone={deadzone}
        controlSettings={controlSettings}
        cameraSettings={cameraSettings}
        cameraOverride={{ distance: 6, height: 2.5 }}
        vehicleModel={vehicleModel}
        settleTicks={DODGE_SETTLE_TICKS}
        respawn={{
          position: DODGE_DEFAULT_POSITION,
          orientation: IDENTITY_ORIENTATION,
          boostAmount: DODGE_SPAWN_BOOST,
        }}
        respawnRequest={state.resetKey}
        running={running}
        onPhysicsTick={state.handlePhysicsTick}
        onFrame={state.handleFrame}
        vehicleRef={vehicleRef}
        runtimeRef={state.runtimeRef}
      />
      <DodgeTargetArrow
        vehicleRef={vehicleRef}
        height={2.8}
        direction={state.exercise.target.vector}
      />
      <ScenePreparation ready={world.isReady} />
    </>
  )
}
