import { ScenePreparation } from '@/three/ScenePreparation'
import { useCallback, useLayoutEffect, useRef, type RefObject } from 'react'
import type { Group } from 'three'
import type { Bindings } from '@/input/bindings'
import type { CameraSettings, ControlSettings, VehicleModelId } from '@/state/settingsStore'
import { OCTANE_REST_HEIGHT_SCENE, UU_TO_SCENE } from '@/physics/coordinates'
import { ARENA_WORLD_BOUNDS, ensureStandardBoostPads, type CarTelemetry } from '@/physics/engine'
import { gameplayBlocked } from '@/input/gameplayInput'
import { getLocalAxes } from '@/engine/orientation'
import { buildFreePlayBallState, type FreePlayBallAction } from '@/physics/freePlayBall'
import { ArenaRenderer } from '@/three/ArenaRenderer'

import { ArenaCarSurfaceEffects } from '@/three/arena/ArenaCarSurfaceEffects'
import { BoostPadRenderer } from '@/three/BoostPadRenderer'
import { usePhysicsWorld } from '@/vehicle/PhysicsWorld'
import { PhysicsWorldDriver } from '@/vehicle/PhysicsWorldDriver'
import { PlayerVehicle } from '@/vehicle/PlayerVehicle'
import { createBallRuntime } from '@/vehicle/ballRuntime'
import { PhysicsBall } from '@/vehicle/PhysicsBall'
import type { RespawnSpec } from '@/vehicle/PhysicsVehicleController'

const SPAWN: RespawnSpec = {
  position: [0, OCTANE_REST_HEIGHT_SCENE, 4608 * UU_TO_SCENE],
  orientation: { quaternion: [0, 0, 0, 1] },
  boostAmount: 100,
}

interface ArenaSceneProps {
  vehicleRef: RefObject<Group | null>
  bindings: Bindings
  deadzone: number
  controlSettings: ControlSettings
  cameraSettings: CameraSettings
  vehicleModel: VehicleModelId
  isPaused: boolean
  simulationSpeed: number
  infiniteBoost: boolean
  interpolate?: boolean
  resetKey: number
  onBoost: (boost: number) => void
  ballCamera: boolean
  ballActionRef: RefObject<FreePlayBallAction | null>
  onBallActionResult: (message: string) => void
}
export function ArenaScene({
  vehicleRef,
  bindings,
  deadzone,
  controlSettings,
  cameraSettings,
  vehicleModel,
  isPaused,
  simulationSpeed,
  infiniteBoost,
  interpolate,
  resetKey,
  onBoost,
  ballCamera,
  ballActionRef,
  onBallActionResult,
}: ArenaSceneProps) {
  const ballRef = useRef<Group | null>(null)
  const ballRuntimeRef = useRef(createBallRuntime())
  const world = usePhysicsWorld({
    tickRate: 120,
    bounds: ARENA_WORLD_BOUNDS,
    arenaGeometry: true,
    ballEnabled: true,
  })
  const ready = world.isReady && world.isBallEnabled
  const pads = ready ? world.getEngine()?.boostPads : undefined
  useLayoutEffect(() => {
    if (!ready) return
    if (pads) {
      ensureStandardBoostPads(pads)
      pads.reset()
    }
    world.resetBall()
  }, [world, ready, pads, world.generation, resetKey])
  const onFrame = useCallback(
    (_runtime: unknown, telemetry: CarTelemetry | null) => {
      if (telemetry) onBoost(Math.round(telemetry.boost))
    },
    [onBoost],
  )
  const onTick = useCallback(
    (car: CarTelemetry) => {
      const action = ballActionRef.current
      if (!action) return
      ballActionRef.current = null
      const engine = world.getEngine()
      if (!engine || !world.isBallEnabled || isPaused || gameplayBlocked()) return
      const { forward, up } = getLocalAxes(car.orientation)
      const next = buildFreePlayBallState(
        action,
        car,
        engine.getBallTelemetry(),
        world.getBallRadius(),
        [forward.x, forward.y, forward.z],
        [up.x, up.y, up.z],
      )
      if (next) {
        world.setBallState(next)
        onBallActionResult('')
      } else onBallActionResult('Not enough clearance. Move onto the central field and try again.')
    },
    [world, ballActionRef, isPaused, onBallActionResult],
  )
  const running = ready && !isPaused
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
        infiniteBoost={infiniteBoost}
        interpolate={interpolate}
      />
      <PlayerVehicle
        arenaVehicleEffects
        world={world}
        vehicleId="player"
        vehicleRef={vehicleRef}
        bindings={bindings}
        deadzone={deadzone}
        controlSettings={controlSettings}
        cameraSettings={cameraSettings}
        vehicleModel={vehicleModel}
        settleTicks={60}
        respawn={SPAWN}
        respawnRequest={resetKey}
        running={running}
        onFrame={onFrame}
        onPhysicsTick={onTick}
        ballCamera={ballCamera}
        ballRef={ballRef}
      />
      <PhysicsBall
        world={world}
        ballRef={ballRef}
        runtimeRef={ballRuntimeRef}
        arenaVisualEffects
        running={running}
      />
      {pads && <BoostPadRenderer world={world} />}
      <ArenaCarSurfaceEffects
        key={`${world.generation}:${resetKey}`}
        world={world}
        running={running}
      />
      <ScenePreparation ready={ready} />
    </>
  )
}
