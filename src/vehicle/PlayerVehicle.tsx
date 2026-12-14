import { useRef, type RefObject } from 'react'
import { PerspectiveCamera, type Group, type Object3D } from 'three'
import { useFrame } from '@react-three/fiber'
import { useSettingsStore } from '@/state/settingsStore'
import type { Orientation, Vector3Tuple } from '@/engine/types'
import type { Bindings } from '@/input/bindings'
import type { PlatformComponent } from '@/maps/types'
import { ZERO_CAR_CONTROLS, type CarControlsInput, type CarTelemetry } from '@/physics/engine'
import { snapshotToCarControls } from '@/three/carControls'
import { inputTelemetry } from '@/three/inputTelemetryRecorder'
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
  arenaVehicleEffects?: boolean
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
  spawnPose?: {
    position: Vector3Tuple
    orientation: Orientation
  }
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
  arenaVehicleEffects = false,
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
    (snapshot, _elapsedMs, ready) => {
      controlsRef.current = snapshotToCarControls(snapshot, controlSettings, deadzone)
      if (inputTelemetry.running)
        inputTelemetry.captureInput(
          controlsRef.current,
          snapshot,
          bindings,
          deadzone,
          controlSettings,
          ready,
        )
    },
    FRAME_PRIORITIES.INPUT,
  )

  // Run after vehicle transforms, wheel animation and chase camera. No scene traversal while idle.
  useFrame(({ camera, size }, delta) => {
    if (!inputTelemetry.running || !running || !runtimeRef.current.physicsReady) return
    const vehicle = vehicleRef.current
    if (!vehicle) return
    const matrixOf = (object: Object3D | null | undefined) => {
      if (!object) return null
      object.updateWorldMatrix(true, false)
      return object.matrixWorld.toArray()
    }
    camera.updateWorldMatrix(true, false)
    const visual = vehicle.getObjectByName('vehicle-visual')
    const settings = useSettingsStore.getState()
    const wheels = ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR'].map((name) => {
      const anchor = visual?.getObjectByName(name)
      const spin = visual?.getObjectByName(`${name}_Spin`)
      return anchor
        ? {
            name,
            matrixWorld: matrixOf(anchor),
            spin: spin?.rotation.z ?? null,
          }
        : null
    })
    inputTelemetry.captureFrame(controlsRef.current, {
      delta,
      vehicleId,
      generation: world.generation,
      respawnId: runtimeRef.current.respawnId,
      vehicleModel,
      ballCamera: !!ballCamera,
      showCamera,
      cameraSettings: { ...cameraSettings },
      cameraOverride: cameraOverride ? { ...cameraOverride } : null,
      physicsInterpolationSetting: settings.physicsInterpolation,
      accumulatorSeconds: world.getAccumulatorSeconds(),
      viewport: [size.width, size.height],
      position: vehicle.position.toArray(),
      quaternion: vehicle.quaternion.toArray(),
      vehicleMatrix: matrixOf(vehicle),
      visualMatrix: matrixOf(visual),
      alignedModelMatrix: matrixOf(visual?.getObjectByName('vehicle-model-aligned')),
      modelInstanceMatrix: matrixOf(visual?.getObjectByName('vehicle-model-instance')),
      wheels,
      cameraMatrix: camera.matrixWorld.toArray(),
      viewMatrix: camera.matrixWorldInverse.toArray(),
      projectionMatrix: camera.projectionMatrix.toArray(),
      verticalFov: camera instanceof PerspectiveCamera ? camera.fov : null,
      ballMatrix: matrixOf(ballRef?.current),
    })
  }, FRAME_PRIORITIES.EFFECTS)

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
        arenaVehicleEffects={arenaVehicleEffects}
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
