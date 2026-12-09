import { useMemo, type RefObject } from 'react'
import type { Group } from 'three'
import type { Vector3Tuple } from '@/engine/types'
import type { Bindings } from '@/input/bindings'
import type { NativeMapDefinitionV1 } from '@/maps/types'
import type { PhysicsWorldBounds } from '@/physics/engine'
import type {
  CameraSettings,
  ControlSettings,
  PracticeSettings,
  VehicleModelId,
} from '@/state/settingsStore'
import { NativeMapRenderer } from '@/three/NativeMapRenderer'
import { usePhysicsWorld } from '@/vehicle/PhysicsWorld'
import { PhysicsWorldDriver } from '@/vehicle/PhysicsWorldDriver'
import { PlayerVehicle } from '@/vehicle/PlayerVehicle'
import type { NativeCourseModeState } from './useNativeCourseMode'

interface NativeCourseSceneProps {
  state: NativeCourseModeState
  vehicleRef: RefObject<Group | null>
  bindings: Bindings
  deadzone: number
  controlSettings: ControlSettings
  practiceSettings: PracticeSettings
  cameraSettings: CameraSettings
  vehicleModel: VehicleModelId
  isPaused: boolean
  nozzleOffset: Vector3Tuple
  /** Global Graphics Settings toggle (`settingsStore.physicsInterpolation`), forwarded unchanged;
   *  see `PhysicsWorldDriver`'s own doc comment. Defaults to `false` (disabled) if omitted. */
  interpolate?: boolean
}

const NATIVE_COURSE_TICK_RATE = 120

function toPhysicsWorldBounds(map: NativeMapDefinitionV1): PhysicsWorldBounds | undefined {
  const wb = map.settings.worldBounds
  if (!wb) return undefined
  return {
    useCustomBroadphase: wb.useCustomBroadphase,
    min: wb.min,
    max: wb.max,
    includeDefaultWalls: wb.includeDefaultWalls,
    wallExtentX: wb.wallExtentX,
    wallHeight: wb.wallHeight,
  }
}

export function NativeCourseScene({
  state,
  vehicleRef,
  bindings,
  deadzone,
  controlSettings,
  practiceSettings,
  cameraSettings,
  vehicleModel,
  isPaused,
  nozzleOffset,
  interpolate,
}: NativeCourseSceneProps) {

  const running =
    !isPaused && state.frame.phase !== 'awaiting-action' && !state.frame.status.completed

  // `usePhysicsWorld`'s recreation effect is keyed on `bounds` BY REFERENCE (same contract
  // `SpatialMovementMode.tsx`'s module-scope `SPATIAL_WORLD_BOUNDS` relies on); a fresh object every
  // render here would make the effect see "changed" every render, recreate the arena, trigger
  // `PhysicsWorldController`'s `onReadyChange` -> `forceRender()`, and loop forever ("Maximum update
  // depth exceeded"). Memoized on `state.map` so it's stable across renders and only changes on an
  // actual map switch.
  const bounds = useMemo(() => toPhysicsWorldBounds(state.map), [state.map])

  const world = usePhysicsWorld({
    tickRate: NATIVE_COURSE_TICK_RATE,
    bounds,
    nativeMap: state.map,
  })

  // Not required for correctness (unlike `bounds` above, nothing keys an effect off this by
  // reference), memoized anyway so `PhysicsVehicle`'s `<group>` doesn't get a new position/quaternion
  // object re-applied every render.
  const spawnPose = useMemo(
    () => ({ position: state.spawnPosition, orientation: state.spawnOrientation }),
    [state.spawnPosition, state.spawnOrientation],
  )

  return (
    <>
      <PhysicsWorldDriver
        world={world}
        running={running}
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
        respawn={state.respawn}
        respawnRequest={state.respawnRequest}
        running={running}
        onPhysicsTick={state.handlePhysicsTick}
        onFrame={state.handleFrame}
        vehicleRef={vehicleRef}
        runtimeRef={state.runtimeRef}
        showBoostEffect
        boostNozzleOffset={nozzleOffset}
        showTrajectoryTrail={practiceSettings.showTrajectory}
        shadowPlatforms={state.platforms}
        spawnPose={spawnPose}
      />

      <NativeMapRenderer map={state.map} checkpointsPassed={state.frame.status.checkpointsPassed} />
    </>
  )
}
