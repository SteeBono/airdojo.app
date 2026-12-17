import { ScenePreparation } from '@/three/ScenePreparation'
import type { RefObject } from 'react'
import type { Group } from 'three'
import { IDENTITY_ORIENTATION } from '@/engine/orientation'
import type { Bindings } from '@/input/bindings'
import type { CameraSettings, ControlSettings, VehicleModelId } from '@/state/settingsStore'
import { OCTANE_REST_HEIGHT_SCENE } from '@/physics/coordinates'
import { HALF_FLIP_TICK_RATE } from '@/physics/halfFlipExercise'
import type { CarControlsInput, CarTelemetry } from '@/physics/engine'
import { usePhysicsWorld } from '@/vehicle/PhysicsWorld'
import { PhysicsWorldDriver } from '@/vehicle/PhysicsWorldDriver'
import { PlayerVehicle } from '@/vehicle/PlayerVehicle'

interface FlipSceneProps {
  state: {
    resetKey: number
    outcome: unknown
    handlePhysicsTick: (t: CarTelemetry, c: CarControlsInput) => void
  }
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

const FLIP_SPAWN = {
  position: [0, OCTANE_REST_HEIGHT_SCENE, 0] as [number, number, number],
  orientation: IDENTITY_ORIENTATION,
  boostAmount: 100,
}

export function FlipScene({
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
}: FlipSceneProps) {
  const running = !isPaused && !state.outcome
  const world = usePhysicsWorld({ tickRate: HALF_FLIP_TICK_RATE })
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
        vehicleModel={vehicleModel}
        settleTicks={60}
        respawn={FLIP_SPAWN}
        respawnRequest={state.resetKey}
        running={running}
        onPhysicsTick={state.handlePhysicsTick}
        vehicleRef={vehicleRef}
      />
      <ScenePreparation ready={world.isReady} />
    </>
  )
}
