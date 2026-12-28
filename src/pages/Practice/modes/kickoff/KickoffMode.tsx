import { ScenePreparation } from '@/three/ScenePreparation'
import { useCallback, useLayoutEffect, useMemo, useRef, type RefObject } from 'react'
import type { Group } from 'three'
import type { Bindings } from '@/input/bindings'
import type { CameraSettings, ControlSettings, VehicleModelId } from '@/state/settingsStore'
import { OCTANE_REST_HEIGHT_SCENE, UU_TO_SCENE } from '@/physics/coordinates'
import { ArenaRenderer } from '@/three/ArenaRenderer'
import { ArenaCarSurfaceEffects } from '@/three/arena/ArenaCarSurfaceEffects'
import { createBallRuntime } from '@/vehicle/ballRuntime'
import {
  ARENA_WORLD_BOUNDS,
  ensureStandardBoostPads,
  type CarControlsInput,
  type CarTelemetry,
} from '@/physics/engine'
import { BoostPadRenderer } from '@/three/BoostPadRenderer'
import { KICKOFF_START_BOOST, KICKOFF_TICK_RATE } from '@/physics/kickoffExercise'
import { getKickoffSpawn } from '@/physics/kickoffSpawns'
import { usePhysicsWorld } from '@/vehicle/PhysicsWorld'
import { PhysicsWorldDriver } from '@/vehicle/PhysicsWorldDriver'
import { PlayerVehicle } from '@/vehicle/PlayerVehicle'
import { PhysicsBall } from '@/vehicle/PhysicsBall'
import type { RespawnSpec } from '@/vehicle/PhysicsVehicleController'
import type { KickoffModeState } from './useKickoffMode'

interface KickoffSceneProps {
  state: KickoffModeState
  vehicleRef: RefObject<Group | null>
  bindings: Bindings
  deadzone: number
  controlSettings: ControlSettings
  cameraSettings: CameraSettings
  vehicleModel: VehicleModelId
  isPaused: boolean
  simulationSpeed: number
  interpolate?: boolean
  ballCamera?: boolean
}
export function KickoffScene({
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
  ballCamera,
}: KickoffSceneProps) {
  const ballRef = useRef<Group | null>(null)
  const ballRuntimeRef = useRef(createBallRuntime())
  const world = usePhysicsWorld({
    bounds: ARENA_WORLD_BOUNDS,
    arenaGeometry: true,
    tickRate: KICKOFF_TICK_RATE,
    ballEnabled: true,
  })
  const ready = world.isReady && world.isBallEnabled
  const pads = ready ? world.getEngine()?.boostPads : undefined
  const generation = world.generation
  const { handlePhysicsTick, resetKey, spawnId, setBoostPadStatus } = state
  const spawn = useMemo<RespawnSpec>(() => {
    const { x, y, yaw } = getKickoffSpawn(spawnId)
    const sceneYaw = yaw - Math.PI / 2
    return {
      position: [x * UU_TO_SCENE, OCTANE_REST_HEIGHT_SCENE, -y * UU_TO_SCENE],
      orientation: { quaternion: [0, Math.sin(sceneYaw / 2), 0, Math.cos(sceneYaw / 2)] },
      boostAmount: KICKOFF_START_BOOST,
    }
  }, [spawnId])
  // World-owned reset also clears the ball's interpolation history; car resets in-place independently.
  useLayoutEffect(() => {
    if (!ready) {
      setBoostPadStatus('loading')
      return
    }
    if (!pads) {
      setBoostPadStatus('unsupported')
      return
    }
    ensureStandardBoostPads(pads)
    pads.reset()
    world.resetBall()
    setBoostPadStatus('ready')
  }, [world, ready, pads, generation, resetKey, setBoostPadStatus])
  const onTick = useCallback(
    (car: CarTelemetry, controls: CarControlsInput) => {
      const engine = world.getEngine()
      if (engine && world.isBallEnabled)
        handlePhysicsTick(car, controls, engine.getBallTelemetry(), world.getBallRadius())
    },
    [world, handlePhysicsTick],
  )
  const running = ready && !!pads && !isPaused && !state.outcome
  return (
    <>
      <ArenaRenderer
        ballRef={ballRef}
        ballRuntimeRef={ballRuntimeRef}
        ballRadius={ready ? world.getBallRadius() : 0}
      />
      <PhysicsWorldDriver
        world={world}
        running={running}
        simulationSpeed={simulationSpeed}
        infiniteBoost={false}
        interpolate={interpolate}
      />
      <PlayerVehicle
        arenaVehicleEffects
        world={world}
        vehicleId="player"
        bindings={bindings}
        deadzone={deadzone}
        controlSettings={controlSettings}
        cameraSettings={cameraSettings}
        ballCamera={ballCamera}
        ballRef={ballRef}
        vehicleModel={vehicleModel}
        settleTicks={60}
        respawn={spawn}
        respawnRequest={resetKey}
        running={running}
        onPhysicsTick={onTick}
        vehicleRef={vehicleRef}
      />
      <PhysicsBall
        world={world}
        ballRef={ballRef}
        runtimeRef={ballRuntimeRef}
        arenaVisualEffects
        running={running}
      />
      <ArenaCarSurfaceEffects key={generation + ':' + resetKey} world={world} running={running} />
      {pads && <BoostPadRenderer world={world} />}
      <ScenePreparation ready={ready} />
    </>
  )
}
