import { DrillAttempt, type DrillResult } from '@/physics/drillAttempt'
import { arenaSetup } from '@/physics/arenaSetup'
import type { ArenaSetup } from '@/physics/arenaDrills'
import { usePlayerCameraRecording } from '@/three/arena/replayCamera'
import { GoalExplosion } from '@/three/arena/GoalExplosion'
import { goalBlast } from '@/physics/goalBlast'
import { GoalHistory, REPLAY_HZ, type GoalClip } from '@/physics/goalReplay'
import type { BallTelemetry } from '@/physics/engine'
import { GoalReplayPlayer } from '@/three/arena/GoalReplayPlayer'
import { ScenePreparation } from '@/three/ScenePreparation'
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react'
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
  defence: boolean
  timeLimit: number
  onResult: (result: DrillResult) => void
  onTime: (seconds: number) => void
  setup?: ArenaSetup
  waiting: boolean
  onStart: () => void
  celebration: GoalClip | null
  onCelebration: (goal: GoalClip) => void
  replay: GoalClip | null
  replaySeconds: number
  replayDelay: number
  onReplayProgress: (progress: number) => void
  onGoal: (clip: GoalClip) => void
  onReplayEnd: () => void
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
  defence,
  timeLimit,
  onResult,
  onTime,
  setup,
  waiting,
  onStart,
  celebration,
  onCelebration,
  replay,
  replaySeconds,
  replayDelay,
  onReplayProgress,
  onGoal,
  onReplayEnd,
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
  const attempt = useMemo(() => setup && arenaSetup(setup), [setup])
  const [history] = useState(() => new GoalHistory())
  const drillAttempt = useRef<DrillAttempt | null>(null)
  const onContact = useCallback(() => drillAttempt.current?.contact(), [])
  const tickBall = useRef<BallTelemetry | null>(null)
  const ballSerial = useRef(-1)
  const captureBall = useCallback((ball: BallTelemetry, serial: number) => {
    tickBall.current = ball
    ballSerial.current = serial
  }, [])
  const [predictionSchedule] = useState(() => new PredictionSchedule())
  const ballRef = useRef<Group | null>(null)
  const playerControllerRef = useRef<PhysicsVehicleController | null>(null)
  const ballRuntimeRef = useRef(createBallRuntime())
  const world = usePhysicsWorld({
    tickRate: REPLAY_HZ,
    bounds: ARENA_WORLD_BOUNDS,
    arenaGeometry: true,
    ballEnabled: true,
  })
  const ready = world.isReady && world.isBallEnabled
  const radius = ready ? world.getBallRadius() : 0
  const pads = ready ? world.getEngine()?.boostPads : undefined
  useLayoutEffect(() => {
    if (!ready) return
    if (pads) {
      ensureStandardBoostPads(pads)
      pads.reset()
    }
    history.clear()
    tickBall.current = null
    world.resetBall()
    drillAttempt.current = attempt
      ? new DrillAttempt(defence, attempt.feed.position, REPLAY_HZ)
      : null
    if (attempt) world.setBallState(attempt.feed)
  }, [world, ready, pads, world.generation, resetKey, history, attempt, defence])
  useLayoutEffect(() => {
    if (replaySeconds !== 0) return
    if (celebration || replay) onReplayEnd()
    else history.clear()
  }, [history, replaySeconds, replay, celebration, onReplayEnd])
  const onFrame = useCallback(
    (_runtime: unknown, telemetry: CarTelemetry | null) => {
      if (telemetry) onBoost(Math.round(telemetry.boost))
    },
    [onBoost],
  )
  const onTick = useCallback(
    (car: CarTelemetry) => {
      const ball = tickBall.current
      // While suspended, keep the last ball pose as the replay camera's goal target.
      if (replay) return
      const round = drillAttempt.current
      if (round && ball) {
        if (round.result && !history.celebration) return
        if (!round.result) {
          const before = round.remaining(timeLimit)
          const result = round.tick(ball, radius, timeLimit)
          if (result) onResult(result)
          else if (before !== round.remaining(timeLimit)) onTime(round.remaining(timeLimit))
        }
      }
      if (ball && replaySeconds > 0) {
        const alreadyScored = history.celebration
        const clip = history.record(
          car,
          ball,
          playerControllerRef.current?.respawnId ?? -1,
          ballSerial.current,
          radius,
          replaySeconds,
          replayDelay,
        )
        const goal = history.celebration
        if (goal) {
          ballActionRef.current = null
          if (!alreadyScored) {
            const id = playerControllerRef.current?.getCarId()
            world.suspendBallUntilReset()
            if (id != null) world.getEngine()?.setCarState(id, goalBlast(car, goal), car.boost)
            if (ballRef.current) ballRef.current.visible = false
            onCelebration(goal)
          }
          return
        }
        if (clip) {
          ballActionRef.current = null
          onGoal(clip)
          return
        }
      }
      if (celebration || round) return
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
    [
      world,
      ballActionRef,
      isPaused,
      onBallActionResult,
      history,
      onGoal,
      onCelebration,
      celebration,
      replaySeconds,
      replayDelay,
      replay,
      radius,
      timeLimit,
      onResult,
      onTime,
    ],
  )
  const running = ready && !isPaused && !replay
  // The driver still prepares respawns and presents the ball while its clock is stopped.
  // Read the mapped controls after preparation, so a held reset cannot start the new feed.
  const checkStart = () => {
    const input = playerControllerRef.current?.getPredictionControls()
    if (input && (Math.abs(input.throttle) > 0.1 || input.boost) && !gameplayBlocked()) onStart()
  }
  const livePlay = running && !celebration
  usePlayerCameraRecording(history, vehicleRef, running && replaySeconds > 0)
  return (
    <>
      <ArenaRenderer ballRef={ballRef} ballRuntimeRef={ballRuntimeRef} ballRadius={radius} />
      <PhysicsWorldDriver
        world={world}
        running={running && !waiting}
        onTick={running && waiting ? checkStart : undefined}
        simulationSpeed={simulationSpeed}
        infiniteBoost={infiniteBoost}
        interpolate={interpolate}
      />
      <PlayerVehicle
        showCamera={!replay}
        muted={!!replay}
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
        respawn={attempt?.spawn ?? SPAWN}
        respawnRequest={resetKey}
        running={running}
        onFrame={onFrame}
        onPhysicsTick={onTick}
        ballCamera={ballCamera && !celebration}
        ballRef={ballRef}
      />
      <PhysicsBall
        onCarContact={setup ? onContact : undefined}
        onTick={setup || replaySeconds > 0 ? captureBall : undefined}
        world={world}
        ballRef={ballRef}
        runtimeRef={ballRuntimeRef}
        arenaVisualEffects
        running={livePlay}
      />
      {celebration && !replay && <GoalExplosion clip={celebration} ballRef={ballRef} />}
      {replay && (
        <GoalReplayPlayer
          clip={replay}
          vehicleRef={vehicleRef}
          ballRef={ballRef}
          paused={isPaused || !ready}
          onProgress={onReplayProgress}
          onFinish={onReplayEnd}
        />
      )}
      {ready && showBallTrajectory && (
        <BallTrajectoryPrediction
          schedule={predictionSchedule}
          key={world.generation}
          world={world}
          runtimeRef={ballRuntimeRef}
          running={livePlay}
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
          running={livePlay}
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
          running={livePlay}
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
