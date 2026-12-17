import { useEffect, useMemo, useRef, type RefObject } from 'react'
import type { Group } from 'three'
import { getLocalAxes, IDENTITY_ORIENTATION } from '@/engine/orientation'
import type { Orientation, Vector3Tuple } from '@/engine/types'
import type { PlatformComponent } from '@/maps/types'
import type { CarControlsInput, CarTelemetry } from '@/physics/engine'
import { Vehicle } from '@/three/Vehicle'
import { VehicleAudioDriver } from '@/three/VehicleAudioDriver'
import { VehicleShadow } from '@/three/VehicleShadow'
import { BoostEffect, type BoostFrame } from '@/three/BoostEffect'
import { VehicleSpeedEffects } from '@/three/effects/VehicleSpeedEffects'
import { VehicleActionEffects } from '@/three/effects/VehicleActionEffects'
import { VehicleActionTracker } from '@/three/effects/vehicleActionFx'
import { VehicleLandingEffects } from '@/three/effects/VehicleLandingEffects'
import { BoostFlameEffect } from '@/three/effects/BoostFlameEffect'
import { BOOST_NOZZLES, nozzleOffsets } from '@/three/effects/boostFlameTrail'
import { VEHICLE_FX, WheelLandingTracker } from '@/three/effects/vehicleFxState'
import { TrajectoryTrail } from '@/three/TrajectoryTrail'
import { useSettingsStore, type VehicleModelId } from '@/state/settingsStore'
import { createVehicleRuntime, type VehicleRuntime } from '@/vehicle/vehicleRuntime'
import type { PhysicsWorldHandle } from './PhysicsWorld'
import { PhysicsVehicleController, type RespawnSpec } from './PhysicsVehicleController'

export interface PhysicsVehicleProps {
  world: PhysicsWorldHandle

  vehicleId: string
  /** Caller-supplied — PhysicsVehicle applies whatever it is given each tick; it never polls input
   *  itself (`PlayerVehicle` is the composition that owns player-input acquisition). */
  controlsRef: RefObject<CarControlsInput>

  dodgeDeadzone: number
  vehicleModel: VehicleModelId

  volume?: number
  /** Silences this vehicle's entire audio output without affecting any other vehicle, pausing, or
   *  resetting RPM/gear state — forwarded unchanged to `VehicleAudioDriver`/`EngineAudioManager`. */
  muted?: boolean
  /** True when this vehicle is the active camera target. */
  audioFocused?: boolean
  /** Dodge Direction's drop-and-settle behavior (`04` §1.4) — 0/undefined for every other mode. */
  settleTicks?: number
  respawn: RespawnSpec
  /** Bump to request an in-place respawn; unifies `resetRequestedRef`/`recoveryActionRef`. */
  respawnRequest: number
  /** True unless paused — freezes velocity/steering/throttle and pauses audio, matching every
   *  current driver's "frozen while paused" convention. */
  running: boolean
  onPhysicsTick?: (telemetry: CarTelemetry, controls: CarControlsInput) => RespawnSpec | void
  /** Throttled to `hudUpdateIntervalMs` (~8Hz default), matching every current driver's HUD-publish
   *  convention — NOT called every render frame. Force-published immediately on a respawnId change
   *  (generic, vehicle-level); a caller needing an additional mode-specific immediate-publish trigger
   *  (e.g. Spatial Movement's "target reached") should publish that discrete event itself from its own
   *  `onPhysicsTick` handler rather than relying on this callback's cadence for it. */
  onFrame?: (runtime: VehicleRuntime, telemetry: CarTelemetry | null) => void
  hudUpdateIntervalMs?: number
  vehicleRef?: RefObject<Group | null>
  runtimeRef?: RefObject<VehicleRuntime>
  showBoostEffect?: boolean
  arenaVehicleEffects?: boolean
  /** Optional legacy single-nozzle override; otherwise use the model profile. */
  boostNozzleOffset?: Vector3Tuple
  showTrajectoryTrail?: boolean
  /** Native Course only: static level platforms the vehicle's ground shadow can project onto (instead
   *  of just a flat ground plane) — see `VehicleShadow`'s own `platforms` prop. Undefined for every
   *  other mode, matching their current flat-ground-only shadow behavior. */
  shadowPlatforms?: readonly PlatformComponent[]
  /** Dev/diagnostic use only (e.g. a debug HUD reading `getCarId()`/`respawnId`) — if supplied, this
   *  ref's `.current` is set to the internally-owned controller instance every render. Not an override
   *  like `vehicleRef`/`runtimeRef`: there is no scenario where a caller supplies its own controller. */
  controllerRef?: RefObject<PhysicsVehicleController | null>
  /** Native Course only: declaratively (re-)poses the vehicle's own Group whenever this reference
   *  changes — e.g. on a map switch, where `world`'s async arena/geometry reload leaves this
   *  component's `PhysicsVehicleController` unregistered (and therefore not imperatively syncing the
   *  Group's transform via `syncVehicleTransform`) for a real, possibly multi-frame span. Without this,
   *  the Group would keep showing the PREVIOUS map's last pose until the new arena's first tick's real
   *  telemetry arrives. Undefined for every other mode (their world never recreates post-mount, so this
   *  gap never occurs) — mirrors the pre-migration `NativeCourseDriver`'s own declarative
   *  `<group position quaternion>` reset on its (never-remounted-by-key) vehicle Group. */
  spawnPose?: {
    position: Vector3Tuple
    orientation: Orientation
  }
}

const AUDIO_SCENE_VOLUME = 0.65

export function PhysicsVehicle({
  world,
  vehicleId,
  controlsRef,
  dodgeDeadzone,
  vehicleModel,
  volume = AUDIO_SCENE_VOLUME,
  muted = false,
  audioFocused = false,
  settleTicks,
  respawn,
  respawnRequest,
  running,
  onPhysicsTick,
  onFrame,
  hudUpdateIntervalMs,
  vehicleRef: externalVehicleRef,
  runtimeRef: externalRuntimeRef,
  showBoostEffect = false,
  arenaVehicleEffects = false,
  boostNozzleOffset,
  showTrajectoryTrail = false,
  shadowPlatforms,
  controllerRef: externalControllerRef,
  spawnPose,
}: PhysicsVehicleProps) {
  const ultraLight = useSettingsStore((s) => s.videoSettings.ultraLight)
  const ownVehicleRef = useRef<Group | null>(null)
  const vehicleRef = externalVehicleRef ?? ownVehicleRef
  const ownRuntimeRef = useRef<VehicleRuntime>(createVehicleRuntime())
  const runtimeRef = externalRuntimeRef ?? ownRuntimeRef

  const ownControllerRef = useRef<PhysicsVehicleController | null>(null)
  if (!ownControllerRef.current) ownControllerRef.current = new PhysicsVehicleController()
  const controller = ownControllerRef.current
  // Trackers must reset when the world generation or vehicle identity changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const landingTracker = useMemo(() => new WheelLandingTracker(), [world.generation, vehicleId])
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const actionTracker = useMemo(() => new VehicleActionTracker(), [world.generation, vehicleId])
  useEffect(() => {
    landingTracker.reset(runtimeRef.current.respawnId)
  }, [ultraLight, landingTracker, runtimeRef])
  if (externalControllerRef) externalControllerRef.current = controller

  useEffect(() => {
    if (!world.isReady) return
    controller.registerWithWorld(world, respawn, vehicleId, settleTicks)
    // `controller.dispose()` only logically unregisters from `world`'s registry — it deliberately does
    // NOT reset `carId`/generation bookkeeping, which is what keeps a React StrictMode mount -> cleanup
    // -> mount cycle from spawning a second physical car. See PhysicsVehicleController's doc comment.
    return () => controller.dispose()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [world, world.isReady, world.generation, vehicleId])

  // Refreshed every render (not every frame) — the single world-owned `PhysicsWorldDriver` is what
  // actually advances the simulation, calling this controller's `WorldVehicleParticipant` lifecycle
  // methods; this just keeps the options those methods read up to date with the latest props, the same
  // "always read the latest" pattern `controlsRef` itself already relies on.
  controller.setFrameOptions({
    controls: controlsRef,
    runtime: runtimeRef.current,
    vehicleRef,
    running,
    dodgeDeadzone,
    respawnRequest,
    respawnSpec: respawn,
    settleTicks,
    onPhysicsTick: (telemetry, controls) => {
      if (!ultraLight && arenaVehicleEffects && VEHICLE_FX.landing)
        landingTracker.sample(telemetry, controller.respawnId)
      actionTracker.sample(telemetry, controller.respawnId)
      return onPhysicsTick?.(telemetry, controls)
    },
    onFrame,
    hudUpdateIntervalMs,
  })

  const offsets = nozzleOffsets(BOOST_NOZZLES[vehicleModel], boostNozzleOffset)
  const readBoostFrame = (out: BoostFrame, offset: Vector3Tuple): boolean => {
    const vehicle = vehicleRef.current
    if (!vehicle || !runtimeRef.current.physicsReady || !running) return false
    const runtime = runtimeRef.current
    const q = vehicle.quaternion
    const { forward, up, right } = getLocalAxes({ quaternion: [q.x, q.y, q.z, q.w] })
    const [x, y, z] = offset
    out.active = runtime.isBoosting
    out.direction.copy(forward).negate()
    out.position
      .copy(vehicle.position)
      .addScaledVector(right, x)
      .addScaledVector(up, y)
      .addScaledVector(out.direction, z)
    out.velocity?.copy(runtime.velocity)
    return true
  }

  return (
    <>
      <group
        ref={vehicleRef}
        {...(spawnPose
          ? { position: spawnPose.position, quaternion: spawnPose.orientation.quaternion }
          : {})}
      >
        <Vehicle
          modelId={vehicleModel}
          orientation={IDENTITY_ORIENTATION}
          vehicleRef={vehicleRef}
          telemetryRef={runtimeRef}
        />
      </group>
      <VehicleAudioDriver
        vehicleRef={vehicleRef}
        focused={audioFocused}
        runtimeRef={runtimeRef}
        volume={volume}
        paused={!running}
        muted={muted}
      />
      <VehicleShadow vehicleRef={vehicleRef} platforms={shadowPlatforms} />
      {showTrajectoryTrail && <TrajectoryTrail vehicleRef={vehicleRef} />}
      {!ultraLight && arenaVehicleEffects && (
        <VehicleSpeedEffects
          vehicleRef={vehicleRef}
          runtimeRef={runtimeRef}
          running={running}
          wind={audioFocused}
        />
      )}
      {!ultraLight && arenaVehicleEffects && VEHICLE_FX.landing && (
        <VehicleLandingEffects
          tracker={landingTracker}
          runtime={runtimeRef.current}
          running={running}
        />
      )}
      <VehicleActionEffects
        tracker={actionTracker}
        runtime={runtimeRef.current}
        running={running}
        arena={arenaVehicleEffects}
      />
      {showBoostEffect &&
        offsets.map((offset, index) => {
          const key = `${world.generation}:${vehicleId}:${vehicleModel}:${index}:${offset.join(':')}`
          const readFrame = (out: BoostFrame) => readBoostFrame(out, offset)
          return VEHICLE_FX.flame ? (
            <BoostFlameEffect
              key={key}
              readFrame={readFrame}
              readEpoch={() => runtimeRef.current.respawnId}
              running={running}
            />
          ) : (
            <BoostEffect
              key={key}
              readFrame={readFrame}
              resetKey={`${controller.respawnId}:${key}`}
            />
          )
        })}
    </>
  )
}
