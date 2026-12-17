import { ScenePreparation } from '@/three/ScenePreparation'
import type { RefObject } from 'react'
import type { Group } from 'three'
import { IDENTITY_ORIENTATION } from '@/engine/orientation'
import type { Bindings } from '@/input/bindings'
import type { PhysicsWorldBounds } from '@/physics/engine'
import type {
  CameraSettings,
  ControlSettings,
  PracticeSettings,
  VehicleModelId,
} from '@/state/settingsStore'
import { SpatialTargetMarker } from '@/three/SpatialTargetMarker'
import { usePhysicsWorld } from '@/vehicle/PhysicsWorld'
import { PhysicsWorldDriver } from '@/vehicle/PhysicsWorldDriver'
import { PlayerVehicle } from '@/vehicle/PlayerVehicle'
import { SPATIAL_DEFAULT_POSITION, type SpatialMovementModeState } from './useSpatialMovementMode'

interface SpatialMovementSceneProps {
  state: SpatialMovementModeState
  vehicleRef: RefObject<Group | null>
  bindings: Bindings
  deadzone: number
  controlSettings: ControlSettings
  practiceSettings: PracticeSettings
  cameraSettings: CameraSettings
  vehicleModel: VehicleModelId
  isPaused: boolean
  /** Global Graphics Settings toggle (`settingsStore.physicsInterpolation`), forwarded unchanged;
   *  see `PhysicsWorldDriver`'s own doc comment. Defaults to `false` (disabled) if omitted. */
  interpolate?: boolean
}

const SPATIAL_WORLD_BOUNDS: PhysicsWorldBounds = {
  useCustomBroadphase: false,
  min: [-30000, -30000, -2000],
  max: [30000, 30000, 8000],
  includeDefaultWalls: false,
  wallExtentX: 30000,
  wallHeight: 8000,
}

const SPATIAL_TICK_RATE = 120

export function SpatialMovementScene({
  state,
  vehicleRef,
  bindings,
  deadzone,
  controlSettings,
  practiceSettings,
  cameraSettings,
  vehicleModel,
  isPaused,
  interpolate,
}: SpatialMovementSceneProps) {
  const world = usePhysicsWorld({
    tickRate: SPATIAL_TICK_RATE,
    bounds: SPATIAL_WORLD_BOUNDS,
  })

  return (
    <>
      <PhysicsWorldDriver
        world={world}
        running={!isPaused}
        simulationSpeed={practiceSettings.simulationSpeed}
        infiniteBoost={practiceSettings.infiniteBoost}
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
        respawn={{
          position: SPATIAL_DEFAULT_POSITION,
          orientation: IDENTITY_ORIENTATION,
          boostAmount: 100,
        }}
        respawnRequest={state.resetKey}
        running={!isPaused}
        onPhysicsTick={state.handlePhysicsTick}
        onFrame={state.handleFrame}
        vehicleRef={vehicleRef}
        runtimeRef={state.runtimeRef}
        showBoostEffect
        showTrajectoryTrail={practiceSettings.showTrajectory}
      />
      <SpatialTargetMarker position={state.frame.target} />
      <ScenePreparation ready={world.isReady} />
    </>
  )
}
