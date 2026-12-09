import type { RefObject } from 'react'
import type { Group } from 'three'
import { IDENTITY_ORIENTATION } from '@/engine/orientation'
import type { Bindings } from '@/input/bindings'
import type { CameraSettings, ControlSettings, VehicleModelId } from '@/state/settingsStore'
import { OCTANE_REST_HEIGHT_SCENE } from '@/physics/coordinates'
import { HALF_FLIP_TICK_RATE } from '@/physics/halfFlipExercise'
import { usePhysicsWorld } from '@/vehicle/PhysicsWorld'
import { PhysicsWorldDriver } from '@/vehicle/PhysicsWorldDriver'
import { PlayerVehicle } from '@/vehicle/PlayerVehicle'
import type { HalfFlipModeState } from './useHalfFlipMode'

interface HalfFlipSceneProps {
  state: HalfFlipModeState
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

const HALF_FLIP_SPAWN = {
  position: [0, OCTANE_REST_HEIGHT_SCENE, 0] as [number, number, number],
  orientation: IDENTITY_ORIENTATION,
  boostAmount: 100,
}

export function HalfFlipScene({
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
}: HalfFlipSceneProps) {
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
        respawn={HALF_FLIP_SPAWN}
        respawnRequest={state.resetKey}
        running={running}
        onPhysicsTick={state.handlePhysicsTick}
        vehicleRef={vehicleRef}
      />
    </>
  )
}
