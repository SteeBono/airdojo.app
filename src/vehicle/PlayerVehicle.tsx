import { useRef, type RefObject } from 'react'
import type { Group } from 'three'
import type { Orientation, Vector3Tuple } from '@/engine/types'
import type { Bindings } from '@/input/bindings'
import type { PlatformComponent } from '@/maps/types'
import { ZERO_CAR_CONTROLS, type CarControlsInput, type CarTelemetry } from '@/physics/engine'
import { snapshotToCarControls } from '@/three/carControls'
import { useFrameSync } from '@/three/useFrameSync'
import { ChaseCamera } from '@/three/ChaseCamera'
import { FRAME_PRIORITIES } from '@/three/framePriorities'
import { createVehicleRuntime, type VehicleRuntime } from '@/vehicle/vehicleRuntime'
import type { CameraSettings, ControlSettings, VehicleModelId } from '@/state/settingsStore'
import type { PhysicsWorldHandle } from './PhysicsWorld'
import { PhysicsVehicle } from './PhysicsVehicle'
import type { PhysicsVehicleController, RespawnSpec } from './PhysicsVehicleController'

export interface PlayerVehicleProps {
  world: PhysicsWorldHandle

  vehicleId: string
  bindings: Bindings

  deadzone: number
  controlSettings: ControlSettings
  cameraSettings: CameraSettings

  cameraOverride?: { distance?: number; height?: number }
  vehicleModel: VehicleModelId
  /** Scene-level constant — see `PhysicsVehicleProps.volume`'s own doc comment. */
  volume?: number
  /** Forwarded unchanged to `PhysicsVehicle` — see its own prop doc comment. */
  muted?: boolean
  /** Override when a shared external camera follows another vehicle. */
  audioFocused?: boolean
  settleTicks?: number
  respawn: RespawnSpec
  respawnRequest: number
  running: boolean
  onPhysicsTick?: (telemetry: CarTelemetry, controls: CarControlsInput) => RespawnSpec | void
  onFrame?: (runtime: VehicleRuntime, telemetry: CarTelemetry | null) => void
  showBoostEffect?: boolean
  /** Forwarded unchanged to `PhysicsVehicle` — see its own prop doc comment for the default applied
   *  when omitted. */
  boostNozzleOffset?: Vector3Tuple
  showTrajectoryTrail?: boolean
  /** Optional override, e.g. a caller (like `PracticePage.tsx`) that holds one shared ref across
   *  multiple mode scenes — defaults to an internally-owned ref when omitted. */
  vehicleRef?: RefObject<Group | null>
  runtimeRef?: RefObject<VehicleRuntime>
  /** Native Course only — see `PhysicsVehicleProps.shadowPlatforms`'s own doc comment. */
  shadowPlatforms?: readonly PlatformComponent[]
  /** Native Course only — see `PhysicsVehicleProps.spawnPose`'s own doc comment. */
  spawnPose?: { position: Vector3Tuple; orientation: Orientation }
  /** Forwarded unchanged to `PhysicsVehicle` — see its own prop doc comment (dev/diagnostic use only). */
  controllerRef?: RefObject<PhysicsVehicleController | null>

  cameraFreeze?: boolean
  /** Forwarded unchanged to `ChaseCamera` — see its own prop doc comment (dev-only diagnostic control).
   *  Default `false` — zero behavior change for every existing caller. */
  cameraDisableSpeedDistance?: boolean

  showCamera?: boolean
  ballCamera?: boolean
  ballRef?: RefObject<Group | null>
}

export function PlayerVehicle({
  world,
  vehicleId,
  bindings,
  deadzone,
  controlSettings,
  cameraSettings,
  cameraOverride,
  vehicleModel,
  volume,
  muted,
  settleTicks,
  respawn,
  respawnRequest,
  running,
  onPhysicsTick,
  onFrame,
  showBoostEffect = true,
  boostNozzleOffset,
  showTrajectoryTrail,
  vehicleRef: externalVehicleRef,
  runtimeRef: externalRuntimeRef,
  shadowPlatforms,
  spawnPose,
  controllerRef,
  cameraFreeze,
  cameraDisableSpeedDistance,
  showCamera = true,
  ballCamera,
  ballRef,
  audioFocused = showCamera,
}: PlayerVehicleProps) {
  const ownVehicleRef = useRef<Group | null>(null)
  const vehicleRef = externalVehicleRef ?? ownVehicleRef
  const ownRuntimeRef = useRef<VehicleRuntime>(createVehicleRuntime())
  const runtimeRef = externalRuntimeRef ?? ownRuntimeRef
  const controlsRef = useRef<CarControlsInput>(ZERO_CAR_CONTROLS)

  // Player input acquisition only — writes into controlsRef, applies nothing itself.
  // gameplayInputGate's pause/dialog suppression is already built into useFrameSync (filterGameplayInput).
  useFrameSync(
    bindings,
    deadzone,
    (snapshot) => {
      controlsRef.current = snapshotToCarControls(snapshot, controlSettings)
    },
    FRAME_PRIORITIES.INPUT,
  )

  return (
    <>
      <PhysicsVehicle
        world={world}
        vehicleId={vehicleId}
        controlsRef={controlsRef as RefObject<CarControlsInput>}
        dodgeDeadzone={controlSettings.dodgeDeadzone}
        vehicleModel={vehicleModel}
        volume={volume}
        muted={muted}
        audioFocused={audioFocused}
        settleTicks={settleTicks}
        respawn={respawn}
        respawnRequest={respawnRequest}
        running={running}
        onPhysicsTick={onPhysicsTick}
        onFrame={onFrame}
        vehicleRef={vehicleRef}
        runtimeRef={runtimeRef}
        showBoostEffect={showBoostEffect}
        boostNozzleOffset={boostNozzleOffset}
        showTrajectoryTrail={showTrajectoryTrail}
        shadowPlatforms={shadowPlatforms}
        spawnPose={spawnPose}
        controllerRef={controllerRef}
      />
      {showCamera && (
        <ChaseCamera
          vehicleRef={vehicleRef}
          ballCamera={ballCamera}
          ballRef={ballRef}
          telemetryRef={runtimeRef}
          bindings={bindings}
          deadzone={deadzone}
          cameraSettings={cameraSettings}
          distance={cameraOverride?.distance}
          height={cameraOverride?.height}
          freeze={cameraFreeze}
          disableSpeedDistance={cameraDisableSpeedDistance}
        />
      )}
    </>
  )
}
