import { Fragment, useMemo, useRef, useState, type RefObject } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { Vector3, type Group, type Quaternion } from 'three'
import { IDENTITY_ORIENTATION } from '@/engine/orientation'
import type { Vector3Tuple } from '@/engine/types'
import { usePauseMenu } from '@/input/usePauseMenu'
import {
  ZERO_CAR_CONTROLS,
  type CarControlsInput,
  type CarTelemetry,
  type PhysicsWorldBounds,
} from '@/physics/engine'
import { UU_TO_SCENE } from '@/physics/coordinates'
import { useSettingsStore, type VehicleModelId } from '@/state/settingsStore'
import { Scene } from '@/three/Scene'
import { FRAME_PRIORITIES } from '@/three/framePriorities'
import { ChaseCamera, SHAKE_MAX_AMPLITUDE_SCENE } from '@/three/ChaseCamera'
import { usePhysicsWorld, type PhysicsWorldHandle } from '@/vehicle/PhysicsWorld'
import { PhysicsWorldDriver } from '@/vehicle/PhysicsWorldDriver'
import { PhysicsBall } from '@/vehicle/PhysicsBall'
import { PhysicsVehicle } from '@/vehicle/PhysicsVehicle'
import { PlayerVehicle } from '@/vehicle/PlayerVehicle'
import { PhysicsVehicleController, type RespawnSpec } from '@/vehicle/PhysicsVehicleController'
import type { BallRuntime } from '@/vehicle/ballRuntime'
import { createVehicleRuntime, type VehicleRuntime } from '@/vehicle/vehicleRuntime'
import { PerformanceHUD } from '@/components/PerformanceHUD'
import { PerformanceMonitor, type PerformanceStats } from '@/three/PerformanceMonitor'

const TICK_RATE = 120

const WORLD_BOUNDS: PhysicsWorldBounds = {
  useCustomBroadphase: false,
  min: [-2000, -2000, -500],
  max: [2000, 2000, 2000],
  includeDefaultWalls: false,
  wallExtentX: 2000,
  wallHeight: 2000,
}

/** Same values as `PracticePage.tsx`'s own `BOOST_NOZZLE_OFFSETS` (not exported there, so duplicated
 *  here rather than widening that page's exports for one dev-only caller). */
const BOOST_NOZZLE_OFFSETS: Record<VehicleModelId, Vector3Tuple> = {
  brixen: [0, 0, 1.35],
  ryvex: [0, 0, 1.35],
  procedural: [0, 0, 1.35],
}

const BALL_DEFINED_POSITION: Vector3Tuple = [0, 50, 0]
const BALL_MIDAIR_POSITION: Vector3Tuple = [0, 300, 0]
const BALL_LINEAR_VELOCITY: Vector3Tuple = [20, 0, 0]
/** Spin around the scene-up axis, directly visible via `BallModel`'s asymmetric marker patches. */
const BALL_ANGULAR_VELOCITY: Vector3Tuple = [0, 10, 0]

type VehicleKind = 'player' | 'scripted' | 'idle'

interface PlaygroundVehicleSeed {
  id: string
  kind: VehicleKind
  spawn: RespawnSpec
}

interface PlaygroundVehicle extends PlaygroundVehicleSeed {
  controlsRef: RefObject<CarControlsInput>
  runtimeRef: RefObject<VehicleRuntime>
  vehicleGroupRef: RefObject<Group | null>
  controllerRef: RefObject<PhysicsVehicleController | null>
  muted: boolean
  respawnRequest: number
}

function createPlaygroundVehicle(seed: PlaygroundVehicleSeed): PlaygroundVehicle {
  return {
    ...seed,
    // Plain `{ current }` objects, not `useRef()`; these are created dynamically (Add Vehicle can
    // fire at any time), and `RefObject<T>` only requires a `.current` property; React's `ref` prop
    // accepts any such object, not only ones produced by the `useRef` hook.
    controlsRef: { current: ZERO_CAR_CONTROLS },
    runtimeRef: { current: createVehicleRuntime() },
    vehicleGroupRef: { current: null },
    controllerRef: { current: null },
    muted: false,
    respawnRequest: 0,
  }
}

interface VehicleHudState {
  carId: number | null
  speed: number
  boost: number
  isOnGround: boolean
  respawnId: number
}

const IDLE_VEHICLE_HUD: VehicleHudState = {
  carId: null,
  speed: 0,
  boost: 0,
  isOnGround: false,
  respawnId: 0,
}

interface BallHudState {
  enabled: boolean
  position: Vector3Tuple
  linearVelocity: Vector3Tuple
  speed: number
  angularVelocity: Vector3Tuple
  radius: number
}

const IDLE_BALL_HUD: BallHudState = {
  enabled: false,
  position: [0, 0, 0],
  linearVelocity: [0, 0, 0],
  speed: 0,
  angularVelocity: [0, 0, 0],
  radius: 0,
}

interface WorldHudState {
  generation: number
  isReady: boolean
  registeredCount: number

  nativeCarCount: number
  /** Native ground truth, live count: `engine.getActiveCarCount()`. Cross-checked against
   *  `nativeCarCount` above; the two should always agree for every production call site. `-1` means
   *  the loaded WASM binary predates this diagnostic (see `engine.ts`), never a genuinely empty arena. */
  nativeActiveCarCount: number
  /** Native ground truth, historical: every car slot ever allocated this generation, including
   *  removed (tombstoned) ones. Only ever grows. `-1` means unsupported (see above). */
  nativeCarSlotCount: number
  orphanedVehicleCount: number
  ticksSimulated: number
}

/** Vehicle B's own input source: a simple, deterministic, predictable scripted sequence (accelerate,
 *  steer in a slow sine sweep, pulse a brief jump every 3s). Runs at the same `FRAME_PRIORITIES.INPUT`
 *  tier `PlayerVehicle`'s own input acquisition uses, strictly before `PhysicsVehicle`'s `PHYSICS` tier,
 *  so this frame's controls are guaranteed fresh before the world orchestrates this frame's tick(s). */
function ScriptedVehicleInput({ controlsRef }: { controlsRef: RefObject<CarControlsInput> }) {
  useFrame((state) => {
    const t = state.clock.elapsedTime

    const cycle = Math.floor(t / 8)
    const phase = t % 8

    const shouldDodge = cycle % 2 === 1

    const firstJump = phase < 0.1
    const secondJump = shouldDodge && phase >= 0.25 && phase < 0.35

    const isDodging = shouldDodge && phase >= 0.25 && phase < 0.4

    controlsRef.current = {
      throttle: 1,
      steer: Math.sin(t * 0.5) * 0.4,
      pitch: isDodging ? -1 : 0,
      yaw: 0,
      roll: 0,
      jump: firstJump || secondJump,
      boost: t % 4 < 1,
      handbrake: false,
    }
  }, FRAME_PRIORITIES.INPUT)

  return null
}

interface DiagnosticSample {
  t: number
  frameDeltaMs: number
  ticksSimulated: number
  /** `accumulatorSeconds * tickRate`: 0..1, how far into the next tick the accumulator has banked. */
  accumulatorFraction: number
  /** Whether the "Render interpolation" toggle was on when this sample was captured, context for
   *  interpreting every column below (recorded per-sample so a capture spanning a mid-recording toggle
   *  flip stays self-documenting). */
  interpolationEnabled: boolean
  /** `FixedTimestep.getInterpolationAlpha()` read fresh every sample, regardless of whether
   *  interpolation is actually enabled, lets a capture show what alpha WOULD drive if it were on. */
  interpolationAlpha: number
  /** Raw `CarTelemetry.position`, read directly from the engine; never affected by the interpolation
   *  toggle, exactly what gameplay/runtime/HUD consumers see. */
  authoritativePos: Vector3Tuple
  authoritativePosDelta: Vector3Tuple
  /** Whatever actually ended up on the vehicle's rendered `Group`: raw authoritative telemetry when
   *  interpolation is off/unavailable, the LERP/SLERP blend when it's on. */
  presentationPos: Vector3Tuple
  presentationPosDelta: Vector3Tuple
  presentationAngleDeltaDeg: number
  /** `presentationPos - authoritativePos`: the live interpolation lag/offset, component-wise. Should
   *  stay small and bounded (≈1 tick's worth of motion) when interpolation is on; should be exactly
   *  [0,0,0] when it's off. */
  presentationVsAuthoritativeOffset: Vector3Tuple
  cameraPos: Vector3Tuple
  cameraPosDelta: Vector3Tuple
  cameraAngleDeltaDeg: number
  speed: number
  /** Theoretical shake amplitude envelope from `ChaseCamera`'s own formula (current speed + its
   *  exported constants); NOT the live oscillating phase, which isn't exposed. "if practical" per the
   *  investigation request: this is the practical half (magnitude), not the full per-frame vector. */
  shakeAmplitudeEnvelope: number
}

const MAX_DIAGNOSTIC_SAMPLES = 600

function quaternionAngleDeltaDeg(a: Quaternion, b: Quaternion): number {
  const dot = Math.min(1, Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w))
  return (2 * Math.acos(dot) * 180) / Math.PI
}

function serializeDiagnosticSamples(samples: readonly DiagnosticSample[]): string {
  const header = [
    't',
    'frameDeltaMs',
    'ticksSimulated',
    'accumulatorFraction',
    'interpolationEnabled',
    'interpolationAlpha',
    'ax',
    'ay',
    'az',
    'aDx',
    'aDy',
    'aDz',
    'px',
    'py',
    'pz',
    'pDx',
    'pDy',
    'pDz',
    'pAngleDeltaDeg',
    'offX',
    'offY',
    'offZ',
    'cx',
    'cy',
    'cz',
    'cDx',
    'cDy',
    'cDz',
    'cAngleDeltaDeg',
    'speed',
    'shakeAmplitudeEnvelope',
  ].join(',')
  const rows = samples.map((s) =>
    [
      s.t.toFixed(4),
      s.frameDeltaMs.toFixed(2),
      s.ticksSimulated,
      s.accumulatorFraction.toFixed(3),
      s.interpolationEnabled ? 1 : 0,
      s.interpolationAlpha.toFixed(3),
      ...s.authoritativePos.map((v) => v.toFixed(3)),
      ...s.authoritativePosDelta.map((v) => v.toFixed(4)),
      ...s.presentationPos.map((v) => v.toFixed(3)),
      ...s.presentationPosDelta.map((v) => v.toFixed(4)),
      s.presentationAngleDeltaDeg.toFixed(3),
      ...s.presentationVsAuthoritativeOffset.map((v) => v.toFixed(4)),
      ...s.cameraPos.map((v) => v.toFixed(3)),
      ...s.cameraPosDelta.map((v) => v.toFixed(4)),
      s.cameraAngleDeltaDeg.toFixed(3),
      s.speed.toFixed(2),
      s.shakeAmplitudeEnvelope.toFixed(4),
    ].join(','),
  )
  return [header, ...rows].join('\n')
}

function DiagnosticsRecorder({
  vehicleGroupRef,
  controllerRef,
  runtimeRef,
  world,
  ticksSimulatedRef,
  tickRate,
  cameraShakeEnabled,
  interpolationEnabled,
  bufferRef,
}: {
  vehicleGroupRef: RefObject<Group | null>
  controllerRef: RefObject<PhysicsVehicleController | null>
  runtimeRef: RefObject<VehicleRuntime>
  world: PhysicsWorldHandle
  ticksSimulatedRef: RefObject<number>
  tickRate: number
  cameraShakeEnabled: boolean
  interpolationEnabled: boolean
  bufferRef: RefObject<DiagnosticSample[]>
}) {
  const camera = useThree((state) => state.camera)
  const lastAuthoritativePos = useRef<Vector3 | null>(null)
  const lastPresentationPos = useRef<Vector3 | null>(null)
  const lastPresentationQuat = useRef<Quaternion | null>(null)
  const lastCameraPos = useRef<Vector3 | null>(null)
  const lastCameraQuat = useRef<Quaternion | null>(null)

  // EFFECTS (0) is the lowest tier, strictly after CAMERA (-5), every consumer that could still move
  // the camera this frame has already run, so the captured camera pose is final. Every `FRAME_PRIORITIES`
  // value must stay <= 0 (see that file's own safety invariant), so this never adds a tier above EFFECTS.
  useFrame((state, delta) => {
    const vehicle = vehicleGroupRef.current
    const carId = controllerRef.current?.getCarId()
    const engine = world.getEngine()
    if (!vehicle || carId == null || !engine) return

    // Authoritative: raw physics telemetry, read directly from the engine: exactly what gameplay
    // logic/runtime/HUD see, completely independent of the interpolation toggle.
    const authoritative = engine.getCarTelemetry(carId)
    const authoritativePos = new Vector3(...authoritative.position)
    // Presentation: whatever actually ended up on the rendered Group this frame (raw or interpolated).
    const presentationPos = vehicle.position.clone()
    const presentationQuat = vehicle.quaternion.clone()
    const cameraPos = camera.position.clone()
    const cameraQuat = camera.quaternion.clone()

    const authoritativePosDelta: Vector3Tuple = lastAuthoritativePos.current
      ? [
          authoritativePos.x - lastAuthoritativePos.current.x,
          authoritativePos.y - lastAuthoritativePos.current.y,
          authoritativePos.z - lastAuthoritativePos.current.z,
        ]
      : [0, 0, 0]
    const presentationPosDelta: Vector3Tuple = lastPresentationPos.current
      ? [
          presentationPos.x - lastPresentationPos.current.x,
          presentationPos.y - lastPresentationPos.current.y,
          presentationPos.z - lastPresentationPos.current.z,
        ]
      : [0, 0, 0]
    const cameraPosDelta: Vector3Tuple = lastCameraPos.current
      ? [
          cameraPos.x - lastCameraPos.current.x,
          cameraPos.y - lastCameraPos.current.y,
          cameraPos.z - lastCameraPos.current.z,
        ]
      : [0, 0, 0]
    const presentationAngleDeltaDeg = lastPresentationQuat.current
      ? quaternionAngleDeltaDeg(presentationQuat, lastPresentationQuat.current)
      : 0
    const cameraAngleDeltaDeg = lastCameraQuat.current
      ? quaternionAngleDeltaDeg(cameraQuat, lastCameraQuat.current)
      : 0
    const presentationVsAuthoritativeOffset: Vector3Tuple = [
      presentationPos.x - authoritativePos.x,
      presentationPos.y - authoritativePos.y,
      presentationPos.z - authoritativePos.z,
    ]

    const speed = runtimeRef.current?.velocity.length() ?? 0
    const shakeAmplitudeEnvelope = cameraShakeEnabled
      ? Math.min(speed / (2200 * UU_TO_SCENE), 1) * SHAKE_MAX_AMPLITUDE_SCENE
      : 0

    const sample: DiagnosticSample = {
      t: state.clock.elapsedTime,
      frameDeltaMs: delta * 1000,
      ticksSimulated: ticksSimulatedRef.current ?? 0,
      accumulatorFraction: world.getAccumulatorSeconds() * tickRate,
      interpolationEnabled,
      interpolationAlpha: world.getInterpolationAlpha(),
      authoritativePos: [authoritativePos.x, authoritativePos.y, authoritativePos.z],
      authoritativePosDelta,
      presentationPos: [presentationPos.x, presentationPos.y, presentationPos.z],
      presentationPosDelta,
      presentationAngleDeltaDeg,
      presentationVsAuthoritativeOffset,
      cameraPos: [cameraPos.x, cameraPos.y, cameraPos.z],
      cameraPosDelta,
      cameraAngleDeltaDeg,
      speed,
      shakeAmplitudeEnvelope,
    }

    const buffer = bufferRef.current
    buffer.push(sample)
    if (buffer.length > MAX_DIAGNOSTIC_SAMPLES) buffer.shift()

    lastAuthoritativePos.current = authoritativePos
    lastPresentationPos.current = presentationPos
    lastPresentationQuat.current = presentationQuat
    lastCameraPos.current = cameraPos
    lastCameraQuat.current = cameraQuat
  }, FRAME_PRIORITIES.EFFECTS)

  return null
}

function VehicleHudPanel({ label, hud }: { label: string; hud: VehicleHudState }) {
  return (
    <div className="flex flex-col gap-0.5 rounded-lg bg-black/40 p-2 text-xs text-white">
      <span className="font-semibold">{label}</span>
      <span>Car id: {hud.carId ?? 'n/a'}</span>
      <span>Speed: {hud.speed.toFixed(1)}</span>
      <span>Boost: {hud.boost.toFixed(0)}</span>
      <span>Grounded: {hud.isOnGround ? 'yes' : 'no'}</span>
      <span>Respawn id: {hud.respawnId}</span>
    </div>
  )
}

export function MultiVehiclePlaygroundPage() {
  const bindings = useSettingsStore((s) => s.bindings)
  const deadzone = useSettingsStore((s) => s.deadzone)
  const vehicleModel = useSettingsStore((s) => s.vehicleModel)
  const controlSettings = useSettingsStore((s) => s.controlSettings)
  const cameraSettings = useSettingsStore((s) => s.cameraSettings)

  const [performanceStats, setPerformanceStats] = useState<PerformanceStats | null>(null)

  // Pause state deliberately reuses the SAME `usePauseMenu()`/`useUIStore` mechanism every Practice
  // mode uses: NOT a local, independent boolean. A local flag would desync from the shared
  // `gameplayInputGate` singleton: losing browser focus triggers `Layout.tsx`'s `initAutoPause()`
  // (`openPauseMenu()`), which latches player input closed app-wide until something calls
  // `closePauseMenu()`. Only `usePauseMenu().close()`/`toggle()` do that (via `requestGameplayRelease()`
  // + the store action); a page that never touches the store can never release that latch again.
  const pauseMenu = usePauseMenu()
  const running = !pauseMenu.isOpen
  const [simulationSpeed, setSimulationSpeed] = useState(1)
  const [infiniteBoost, setInfiniteBoost] = useState(false)
  const [restartKey, setRestartKey] = useState(0)
  // A fresh object reference on every restart is what makes `usePhysicsWorld`'s recreation effect fire:
  // an explicit, deliberate world recreation, never automatic.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- restartKey intentionally forces a new reference, unused in the body
  const bounds = useMemo(() => ({ ...WORLD_BOUNDS }), [restartKey])

  const [ballEnabled, setBallEnabled] = useState(false)

  const [diagnosticsEnabled, setDiagnosticsEnabled] = useState(false)
  const [cameraFreezeEnabled, setCameraFreezeEnabled] = useState(false)
  const [cameraShakeDisabled, setCameraShakeDisabled] = useState(false)
  const [cameraDisableSpeedDistanceEnabled, setCameraDisableSpeedDistanceEnabled] = useState(false)

  const interpolationEnabled = useSettingsStore((s) => s.physicsInterpolation)
  const setInterpolationEnabled = useSettingsStore((s) => s.setPhysicsInterpolation)
  const [capturedText, setCapturedText] = useState('')
  const diagnosticsBufferRef = useRef<DiagnosticSample[]>([])
  const effectiveCameraSettings = useMemo(
    () => (cameraShakeDisabled ? { ...cameraSettings, cameraShake: false } : cameraSettings),
    [cameraSettings, cameraShakeDisabled],
  )

  const world = usePhysicsWorld({ tickRate: TICK_RATE, bounds, ballEnabled })

  const nextVehicleIndexRef = useRef(0)
  const [vehicles, setVehicles] = useState<PlaygroundVehicle[]>(() => [
    createPlaygroundVehicle({
      id: 'player',
      kind: 'player',
      spawn: { position: [0, 50, 0], orientation: IDENTITY_ORIENTATION, boostAmount: 100 },
    }),
    createPlaygroundVehicle({
      id: 'scripted',
      kind: 'scripted',
      spawn: { position: [12, 50, 0], orientation: IDENTITY_ORIENTATION, boostAmount: 100 },
    }),
    createPlaygroundVehicle({
      id: 'idle',
      kind: 'idle',
      spawn: { position: [-12, 50, 0], orientation: IDENTITY_ORIENTATION, boostAmount: 100 },
    }),
  ])
  const [recentlyRemoved, setRecentlyRemoved] = useState<PlaygroundVehicleSeed[]>([])
  const [followedId, setFollowedId] = useState<string | null>('player')
  // Derived at render time instead of re-synced via effect: falls back to the first vehicle
  // whenever the explicitly followed one is gone (e.g. removed), without a cascading setState.
  const effectiveFollowedId =
    followedId && vehicles.some((v) => v.id === followedId) ? followedId : (vehicles[0]?.id ?? null)

  const playerVehicle = vehicles.find((v) => v.kind === 'player')
  const followedVehicle = vehicles.find((v) => v.id === effectiveFollowedId)

  const [vehicleHuds, setVehicleHuds] = useState<Record<string, VehicleHudState>>({})
  // Cheap, per-frame: no React state update. Read only when a throttled HUD publish (below) fires.
  const ticksSimulatedRef = useRef(0)
  const [worldHud, setWorldHud] = useState<WorldHudState>({
    generation: 0,
    isReady: false,
    registeredCount: 0,
    nativeCarCount: 0,
    nativeActiveCarCount: 0,
    nativeCarSlotCount: 0,
    orphanedVehicleCount: 0,
    ticksSimulated: 0,
  })
  const [ballHud, setBallHud] = useState<BallHudState>(IDLE_BALL_HUD)

  function handleBallFrame(runtime: BallRuntime) {
    setBallHud({
      enabled: runtime.enabled,
      position: [runtime.position.x, runtime.position.y, runtime.position.z],
      linearVelocity: [runtime.velocity.x, runtime.velocity.y, runtime.velocity.z],
      speed: runtime.velocity.length(),
      angularVelocity: [
        runtime.angularVelocity.x,
        runtime.angularVelocity.y,
        runtime.angularVelocity.z,
      ],
      radius: world.getBallRadius(),
    })
  }

  function handleVehicleFrame(id: string, runtime: VehicleRuntime, telemetry: CarTelemetry | null) {
    const vehicle = vehicles.find((v) => v.id === id)
    setVehicleHuds((prev) => ({
      ...prev,
      [id]: {
        carId: vehicle?.controllerRef.current?.getCarId() ?? null,
        speed: runtime.velocity.length(),
        boost: telemetry?.boost ?? 0,
        isOnGround: runtime.isOnGround,
        respawnId: runtime.respawnId,
      },
    }))
    const engine = world.getEngine()
    setWorldHud({
      generation: world.generation,
      isReady: world.isReady,
      registeredCount: world.getRegisteredVehicles().length,
      nativeCarCount: world.nativeCarCount,
      nativeActiveCarCount: engine?.getActiveCarCount() ?? -1,
      nativeCarSlotCount: engine?.getCarSlotCount() ?? -1,
      orphanedVehicleCount: world.getOrphanedVehicles().length,
      ticksSimulated: ticksSimulatedRef.current,
    })
  }

  function handleAddVehicle() {
    const index = nextVehicleIndexRef.current++
    const id = `scripted-${index}`
    const offsetX = 12 + vehicles.length * 24
    setVehicles((vs) => [
      ...vs,
      createPlaygroundVehicle({
        id,
        kind: 'scripted',
        spawn: { position: [offsetX, 50, 0], orientation: IDENTITY_ORIENTATION, boostAmount: 100 },
      }),
    ])
  }

  function handleRemoveVehicle(id: string) {
    world.removeVehicle(id)
    if (world.hasNativeCarForVehicleId(id)) {
      console.error(
        `MultiVehiclePlaygroundPage: failed to remove vehicle "${id}": native removal did not ` +
          'succeed (see the preceding console error from PhysicsWorldController). Keeping it visible ' +
          'and tracked rather than silently desyncing the UI from the arena.',
      )
      return
    }

    const removedSeed = vehicles.find((v) => v.id === id)
    setVehicles((vs) => vs.filter((v) => v.id !== id))
    setVehicleHuds((prev) => {
      const next = { ...prev }
      delete next[id]
      return next
    })
    if (removedSeed) {
      setRecentlyRemoved((prev) =>
        [{ id: removedSeed.id, kind: removedSeed.kind, spawn: removedSeed.spawn }, ...prev].slice(
          0,
          5,
        ),
      )
    }
  }

  function handleReAddVehicle(seed: PlaygroundVehicleSeed) {
    setVehicles((vs) => [...vs, createPlaygroundVehicle(seed)])
    setRecentlyRemoved((prev) => prev.filter((s) => s.id !== seed.id))
  }

  /** Per-vehicle audio mute: purely a `PhysicsVehicle`/`PlayerVehicle` prop flip (see
   *  `EngineAudioManager`'s shared-output-gain mute), unrelated to native lifecycle. */
  function handleToggleMute(id: string) {
    setVehicles((vs) => vs.map((v) => (v.id === id ? { ...v, muted: !v.muted } : v)))
  }

  function handleResetBall() {
    world.resetBall()
  }

  function handleSpawnBallAtPosition() {
    world.setBallState({
      position: BALL_DEFINED_POSITION,
      orientation: IDENTITY_ORIENTATION,
      linearVelocity: [0, 0, 0],
      angularVelocity: [0, 0, 0],
    })
  }

  function handleSpawnBallStationaryMidAir() {
    world.setBallState({
      position: BALL_MIDAIR_POSITION,
      orientation: IDENTITY_ORIENTATION,
      linearVelocity: [0, 0, 0],
      angularVelocity: [0, 0, 0],
    })
  }

  function handleSpawnBallWithLinearVelocity() {
    world.setBallState({
      position: BALL_MIDAIR_POSITION,
      orientation: IDENTITY_ORIENTATION,
      linearVelocity: BALL_LINEAR_VELOCITY,
      angularVelocity: [0, 0, 0],
    })
  }

  function handleSpawnBallWithAngularVelocity() {
    world.setBallState({
      position: BALL_MIDAIR_POSITION,
      orientation: IDENTITY_ORIENTATION,
      linearVelocity: [0, 0, 0],
      angularVelocity: BALL_ANGULAR_VELOCITY,
    })
  }

  return (
    <div className="absolute inset-0">
      <div className="absolute inset-0">
        <Scene cameraPreset="rear">
          <PerformanceMonitor
            onUpdate={setPerformanceStats}
            paused={!running}
            resetKey={`${vehicleHuds[playerVehicle?.id ?? '']?.carId ?? 'none'}:${vehicleModel}`}
          />
          <PhysicsWorldDriver
            world={world}
            running={running}
            simulationSpeed={simulationSpeed}
            infiniteBoost={infiniteBoost}
            interpolate={interpolationEnabled}
            onTick={(ticks) => {
              ticksSimulatedRef.current = ticks
            }}
          />

          <PhysicsBall world={world} onFrame={handleBallFrame} />

          {followedVehicle && (
            <ChaseCamera
              vehicleRef={followedVehicle.vehicleGroupRef}
              telemetryRef={followedVehicle.runtimeRef}
              bindings={bindings}
              deadzone={deadzone}
              cameraSettings={effectiveCameraSettings}
              freeze={cameraFreezeEnabled}
              disableSpeedDistance={cameraDisableSpeedDistanceEnabled}
            />
          )}

          {vehicles.map((vehicle) =>
            vehicle.kind === 'player' ? (
              <PlayerVehicle
                key={vehicle.id}
                world={world}
                vehicleId={vehicle.id}
                bindings={bindings}
                deadzone={deadzone}
                controlSettings={controlSettings}
                cameraSettings={effectiveCameraSettings}
                vehicleModel={vehicleModel}
                volume={0.65}
                muted={vehicle.muted}
                audioFocused={vehicle.id === effectiveFollowedId}
                respawn={vehicle.spawn}
                respawnRequest={vehicle.respawnRequest}
                running={running}
                onFrame={(runtime, telemetry) => handleVehicleFrame(vehicle.id, runtime, telemetry)}
                vehicleRef={vehicle.vehicleGroupRef}
                runtimeRef={vehicle.runtimeRef}
                controllerRef={vehicle.controllerRef}
                showBoostEffect
                boostNozzleOffset={BOOST_NOZZLE_OFFSETS[vehicleModel]}
                showCamera={false} // the one shared, follow-any-vehicle <ChaseCamera> above owns this
              />
            ) : (
              <Fragment key={vehicle.id}>
                {vehicle.kind === 'scripted' && (
                  <ScriptedVehicleInput controlsRef={vehicle.controlsRef} />
                )}
                <PhysicsVehicle
                  world={world}
                  vehicleId={vehicle.id}
                  controlsRef={vehicle.controlsRef}
                  dodgeDeadzone={controlSettings.dodgeDeadzone}
                  vehicleModel={vehicleModel}
                  volume={0.65}
                  muted={vehicle.muted}
                  audioFocused={vehicle.id === effectiveFollowedId}
                  respawn={vehicle.spawn}
                  respawnRequest={vehicle.respawnRequest}
                  running={running}
                  runtimeRef={vehicle.runtimeRef}
                  vehicleRef={vehicle.vehicleGroupRef}
                  controllerRef={vehicle.controllerRef}
                  showBoostEffect
                  boostNozzleOffset={BOOST_NOZZLE_OFFSETS[vehicleModel]}
                  onFrame={(runtime, telemetry) =>
                    handleVehicleFrame(vehicle.id, runtime, telemetry)
                  }
                />
              </Fragment>
            ),
          )}

          {diagnosticsEnabled && playerVehicle && (
            <DiagnosticsRecorder
              vehicleGroupRef={playerVehicle.vehicleGroupRef}
              controllerRef={playerVehicle.controllerRef}
              runtimeRef={playerVehicle.runtimeRef}
              world={world}
              ticksSimulatedRef={ticksSimulatedRef}
              tickRate={TICK_RATE}
              cameraShakeEnabled={effectiveCameraSettings.cameraShake}
              interpolationEnabled={interpolationEnabled}
              bufferRef={diagnosticsBufferRef}
            />
          )}
        </Scene>
      </div>

      <div className="pointer-events-none absolute bottom-3 left-3 top-16 flex flex-col gap-2">
        <div className="shrink-0">
          <PerformanceHUD stats={performanceStats} className="static" />
        </div>

        <div className="shrink-0 rounded-lg bg-black/40 p-2 text-xs text-white">
          <div className="font-semibold">World</div>
          <div>Generation: {worldHud.generation}</div>
          <div>Ready: {worldHud.isReady ? 'yes' : 'no'}</div>
          <div>Tick rate: {TICK_RATE}</div>
          <div>Ticks this frame: {worldHud.ticksSimulated}</div>
          <div>Registered vehicles: {worldHud.registeredCount}</div>
          <div>Native car allocations (registry, live): {worldHud.nativeCarCount}</div>
          <div>
            Native active / historical slots:{' '}
            {worldHud.nativeActiveCarCount === -1
              ? 'n/a (rebuild WASM)'
              : worldHud.nativeActiveCarCount}{' '}
            /{' '}
            {worldHud.nativeCarSlotCount === -1
              ? 'n/a (rebuild WASM)'
              : worldHud.nativeCarSlotCount}
          </div>
          {worldHud.orphanedVehicleCount > 0 && (
            <div className="font-semibold text-red-400">
              Orphaned native vehicles: {worldHud.orphanedVehicleCount}
            </div>
          )}
        </div>

        <div className="shrink-0 rounded-lg bg-black/40 p-2 text-xs text-white">
          <div className="font-semibold">Ball</div>
          <div>Enabled: {ballHud.enabled ? 'yes' : 'no'}</div>
          <div>Position: {ballHud.position.map((v) => v.toFixed(1)).join(', ')}</div>
          <div>Linear velocity: {ballHud.linearVelocity.map((v) => v.toFixed(1)).join(', ')}</div>
          <div>Speed: {ballHud.speed.toFixed(1)}</div>
          <div>Angular velocity: {ballHud.angularVelocity.map((v) => v.toFixed(2)).join(', ')}</div>
          <div>Radius: {ballHud.radius.toFixed(2)}</div>
        </div>

        <div className="pointer-events-auto min-h-0 overflow-y-auto overscroll-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          <div className="flex flex-col gap-2">
            {vehicles.map((vehicle) => (
              <div key={vehicle.id} className="flex flex-col gap-1">
                <VehicleHudPanel
                  label={`${vehicle.id} (${vehicle.kind}${vehicle.id === effectiveFollowedId ? ', followed' : ''})`}
                  hud={vehicleHuds[vehicle.id] ?? IDLE_VEHICLE_HUD}
                />
                <div className="flex gap-1">
                  <button
                    type="button"
                    className="flex-1 rounded bg-white/20 px-2 py-1 text-xs text-white hover:bg-white/30"
                    onClick={() => setFollowedId(vehicle.id)}
                    disabled={vehicle.id === effectiveFollowedId}
                  >
                    Follow
                  </button>
                  <label className="flex items-center gap-1 rounded bg-white/20 px-2 py-1 text-xs text-white">
                    <input
                      type="checkbox"
                      checked={vehicle.muted}
                      onChange={() => handleToggleMute(vehicle.id)}
                    />
                    Mute
                  </label>
                  <button
                    type="button"
                    className="flex-1 rounded bg-red-500/60 px-2 py-1 text-xs text-white hover:bg-red-500/80"
                    onClick={() => handleRemoveVehicle(vehicle.id)}
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="pointer-events-auto absolute right-3 top-16 flex w-56 flex-col gap-2 rounded-lg bg-black/40 p-3 text-xs text-white">
        <div className="font-semibold">Debug controls</div>
        <button
          type="button"
          className="rounded bg-white/20 px-2 py-1 hover:bg-white/30"
          onClick={() => pauseMenu.toggle()}
        >
          {running ? 'Pause' : 'Resume'}
        </button>
        <label className="flex items-center justify-between gap-2">
          Sim speed
          <input
            type="range"
            min={0.1}
            max={2}
            step={0.1}
            value={simulationSpeed}
            onChange={(e) => setSimulationSpeed(Number(e.target.value))}
          />
          <span>{simulationSpeed.toFixed(1)}x</span>
        </label>
        <label className="flex items-center justify-between gap-2">
          Infinite boost
          <input
            type="checkbox"
            checked={infiniteBoost}
            onChange={(e) => setInfiniteBoost(e.target.checked)}
          />
        </label>

        <div className="mt-1 border-t border-white/20 pt-2 font-semibold">
          Vehicle lifecycle
        </div>
        <button
          type="button"
          className="rounded bg-emerald-500/60 px-2 py-1 hover:bg-emerald-500/80"
          onClick={handleAddVehicle}
        >
          Add scripted vehicle
        </button>
        {recentlyRemoved.length > 0 && (
          <div className="flex flex-col gap-1">
            <span className="text-white/70">Recently removed:</span>
            {recentlyRemoved.map((seed) => (
              <button
                key={seed.id}
                type="button"
                className="rounded bg-white/20 px-2 py-1 text-left hover:bg-white/30"
                onClick={() => handleReAddVehicle(seed)}
              >
                Re-add "{seed.id}"
              </button>
            ))}
          </div>
        )}

        <button
          type="button"
          className="rounded bg-red-500/60 px-2 py-1 hover:bg-red-500/80"
          onClick={() => setRestartKey((n) => n + 1)}
        >
          Restart arena (recreate world)
        </button>

        <div className="mt-1 border-t border-white/20 pt-2 font-semibold">Ball</div>
        <label className="flex items-center justify-between gap-2">
          Ball enabled (recreates arena)
          <input
            type="checkbox"
            checked={ballEnabled}
            onChange={(e) => setBallEnabled(e.target.checked)}
          />
        </label>
        <button
          type="button"
          className="rounded bg-white/20 px-2 py-1 hover:bg-white/30 disabled:opacity-40"
          disabled={!ballEnabled}
          onClick={handleResetBall}
        >
          Reset ball
        </button>
        <button
          type="button"
          className="rounded bg-white/20 px-2 py-1 hover:bg-white/30 disabled:opacity-40"
          disabled={!ballEnabled}
          onClick={handleSpawnBallAtPosition}
        >
          Spawn at defined position
        </button>
        <button
          type="button"
          className="rounded bg-white/20 px-2 py-1 hover:bg-white/30 disabled:opacity-40"
          disabled={!ballEnabled}
          onClick={handleSpawnBallStationaryMidAir}
        >
          Spawn stationary mid-air
        </button>
        <button
          type="button"
          className="rounded bg-white/20 px-2 py-1 hover:bg-white/30 disabled:opacity-40"
          disabled={!ballEnabled}
          onClick={handleSpawnBallWithLinearVelocity}
        >
          Spawn with linear velocity
        </button>
        <button
          type="button"
          className="rounded bg-white/20 px-2 py-1 hover:bg-white/30 disabled:opacity-40"
          disabled={!ballEnabled}
          onClick={handleSpawnBallWithAngularVelocity}
        >
          Spawn with angular velocity
        </button>

        <div className="mt-1 border-t border-white/20 pt-2 font-semibold">
          Jitter diagnostics
        </div>
        <label className="flex items-center justify-between gap-2">
          Render interpolation (global setting)
          <input
            type="checkbox"
            checked={interpolationEnabled}
            onChange={(e) => setInterpolationEnabled(e.target.checked)}
          />
        </label>
        <label className="flex items-center justify-between gap-2">
          Recording enabled
          <input
            type="checkbox"
            checked={diagnosticsEnabled}
            onChange={(e) => setDiagnosticsEnabled(e.target.checked)}
          />
        </label>
        <label className="flex items-center justify-between gap-2">
          Freeze camera
          <input
            type="checkbox"
            checked={cameraFreezeEnabled}
            onChange={(e) => setCameraFreezeEnabled(e.target.checked)}
          />
        </label>
        <label className="flex items-center justify-between gap-2">
          Disable camera shake
          <input
            type="checkbox"
            checked={cameraShakeDisabled}
            onChange={(e) => setCameraShakeDisabled(e.target.checked)}
          />
        </label>
        <label className="flex items-center justify-between gap-2">
          Disable speed-distance
          <input
            type="checkbox"
            checked={cameraDisableSpeedDistanceEnabled}
            onChange={(e) => setCameraDisableSpeedDistanceEnabled(e.target.checked)}
          />
        </label>
        <button
          type="button"
          className="rounded bg-white/20 px-2 py-1 hover:bg-white/30"
          disabled={!diagnosticsEnabled}
          onClick={() => {
            const text = serializeDiagnosticSamples(diagnosticsBufferRef.current)
            setCapturedText(text)
            void navigator.clipboard?.writeText(text).catch(() => {
              // Clipboard access can fail (permissions/non-secure context); the textarea below is
              // the guaranteed fallback for manual select-all/copy.
            })
          }}
        >
          Capture last {MAX_DIAGNOSTIC_SAMPLES} samples (CSV)
        </button>
        {capturedText && (
          <textarea
            readOnly
            value={capturedText}
            className="h-32 w-full resize-none rounded bg-black/60 p-1 font-mono text-[9px] text-white"
            onFocus={(e) => e.currentTarget.select()}
          />
        )}
      </div>
    </div>
  )
}
