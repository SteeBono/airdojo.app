import { ScenePreparation } from '@/three/ScenePreparation'
import { useCallback, useLayoutEffect, useRef, useState, type RefObject } from 'react'
import type { Group } from 'three'
import type { Bindings } from '@/input/bindings'
import type { CameraSettings, ControlSettings, VehicleModelId } from '@/state/settingsStore'
import { OCTANE_REST_HEIGHT_SCENE, UU_TO_SCENE } from '@/physics/coordinates'
import { ARENA_WORLD_BOUNDS, ensureStandardBoostPads, type CarTelemetry } from '@/physics/engine'
import { gameplayBlocked } from '@/input/gameplayInput'
import { getLocalAxes } from '@/engine/orientation'
import { buildFreePlayBallState, type FreePlayBallAction } from '@/physics/freePlayBall'
import { ArenaRenderer } from '@/three/ArenaRenderer'

import type { VehiclePredictionMode } from '@/physics/vehiclePrediction'
import { PredictionSchedule } from '@/three/arena/predictionSchedule'
import { VehicleTrajectoryPrediction } from '@/three/arena/VehicleTrajectoryPrediction'
import { InterceptionTrajectoryPrediction } from '@/three/arena/InterceptionTrajectoryPrediction'
import { BallTrajectoryPrediction } from '@/three/arena/BallTrajectoryPrediction'
import { ArenaCarSurfaceEffects } from '@/three/arena/ArenaCarSurfaceEffects'
import { BoostPadRenderer } from '@/three/BoostPadRenderer'
import { usePhysicsWorld } from '@/vehicle/PhysicsWorld'
import { PhysicsWorldDriver } from '@/vehicle/PhysicsWorldDriver'
import { PlayerVehicle } from '@/vehicle/PlayerVehicle'
import { createBallRuntime } from '@/vehicle/ballRuntime'
import { PhysicsBall } from '@/vehicle/PhysicsBall'
import type { PhysicsVehicleController, RespawnSpec } from '@/vehicle/PhysicsVehicleController'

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
  showBallTrajectory: boolean
  onPredictionUnavailable: () => void
  vehicleTrajectoryMode: VehiclePredictionMode
  onVehiclePredictionUnavailable: () => void
  onVehiclePredictionFidelity: (fullState: boolean) => void
  showInterception: boolean
  showShot: boolean
  onShotStatus: (status: string) => void
  onInterceptionUnavailable: () => void
  onInterceptionStatus: (status: string) => void
  onInterceptionFidelity: (accurate: boolean) => void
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
  showBallTrajectory,
  onPredictionUnavailable,
  vehicleTrajectoryMode,
  onVehiclePredictionUnavailable,
  onVehiclePredictionFidelity,
  showInterception,
  showShot,
  onShotStatus,
  onInterceptionUnavailable,
  onInterceptionStatus,
  onInterceptionFidelity,
}: ArenaSceneProps) {
  const [predictionSchedule] = useState(() => new PredictionSchedule())
  const ballRef = useRef<Group | null>(null)
  const playerControllerRef = useRef<PhysicsVehicleController | null>(null)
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
        controllerRef={playerControllerRef}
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
      {ready && showBallTrajectory && (
        <BallTrajectoryPrediction
          schedule={predictionSchedule}
          key={world.generation}
          world={world}
          runtimeRef={ballRuntimeRef}
          running={running}
          onUnavailable={onPredictionUnavailable}
        />
      )}
      {ready && vehicleTrajectoryMode !== 'off' && (
        <VehicleTrajectoryPrediction
          schedule={predictionSchedule}
          key={`${world.generation}:${vehicleTrajectoryMode}`}
          world={world}
          controllerRef={playerControllerRef}
          mode={vehicleTrajectoryMode}
          running={running}
          infiniteBoost={infiniteBoost}
          dodgeDeadzone={controlSettings.dodgeDeadzone}
          onUnavailable={onVehiclePredictionUnavailable}
          onFidelityChange={onVehiclePredictionFidelity}
        />
      )}
      {ready && (showInterception || showShot) && (
        <InterceptionTrajectoryPrediction
          schedule={predictionSchedule}
          key={`interception:${world.generation}`}
          world={world}
          controllerRef={playerControllerRef}
          ballRuntimeRef={ballRuntimeRef}
          running={running}
          infiniteBoost={infiniteBoost}
          dodgeDeadzone={controlSettings.dodgeDeadzone}
          showInterception={showInterception}
          showShot={showShot}
          onShotStatus={onShotStatus}
          onUnavailable={onInterceptionUnavailable}
          onStatus={onInterceptionStatus}
          onFidelityChange={onInterceptionFidelity}
        />
      )}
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
