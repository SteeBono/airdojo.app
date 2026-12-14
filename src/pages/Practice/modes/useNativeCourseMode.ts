import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type RefObject,
} from 'react'
import type { Orientation, Vector3Tuple } from '@/engine/types'
import { spawnPointToThree } from '@/maps/componentTransform'
import { CURATED_COURSES } from '@/maps/courses/registry'
import {
  DEFAULT_PROCEDURAL_PARAMS,
  ENABLED_BANK_CHANCE,
  generateProceduralCourse,
} from '@/maps/proceduralGeneration'
import type { NativeMapDefinitionV1, PlatformComponent } from '@/maps/types'
import {
  advanceFallRecovery,
  initialFallRecoveryState,
  isArenaFloorContact,
  resumeAfterFall,
  type FallRecoveryState,
} from '@/physics/fallRecovery'
import {
  createNativeMapRuntime,
  type NativeMapRuntime,
  type NativeMapRuntimeEvent,
  type NativeMapRuntimeStatus,
} from '@/physics/nativeMapRuntime'
import { UU_TO_SCENE } from '@/physics/coordinates'
import type { CarControlsInput, CarTelemetry } from '@/physics/engine'
import { useSettingsStore } from '@/state/settingsStore'
import { createVehicleRuntime, type VehicleRuntime } from '@/vehicle/vehicleRuntime'
import type { RespawnSpec } from '@/vehicle/PhysicsVehicleController'
import type { RecoveryChoice } from '../FallRecoveryModal'

/** How long the "wrong orientation" hint stays on screen after an `orientation-rejected` event. */
const ORIENTATION_HINT_DURATION_MS = 2500

export type NativeCoursePhase =
  'loading' | 'ready' | 'playing' | 'falling' | 'awaiting-action' | 'completed'

export interface NativeCourseFrameState {
  /** Null until the WASM engine finishes its async load and the car is spawned. */
  telemetry: CarTelemetry | null
  status: NativeMapRuntimeStatus
  /** Every runtime event fired across every physics tick simulated *this rendered frame* (usually 0-1,
   * occasionally more under a multi-tick catch-up), a UI consumer reacting to, say,
   * `orientation-rejected` should treat this as "happened sometime this frame," not literally "last
   * tick only." Reset fresh every publish, never accumulated across publishes. */
  events: NativeMapRuntimeEvent[]
  /** Visual boost state derived from the applied controls and available boost. */
  isBoosting: boolean
  steering: number
  /** Incremented on spawn and respawn to reset world-space visual effects. */
  respawnId: number
  phase: NativeCoursePhase
  fallCount: number
  recoveryRemainingSec: number
}

const NATIVE_COURSE_TICK_RATE = 120
const NATIVE_COURSE_TICK_TIME_SEC = 1 / NATIVE_COURSE_TICK_RATE

const NATIVE_COURSE_MAP = CURATED_COURSES[0]!.map

function buildInitialNativeCourseFrame(map: NativeMapDefinitionV1): NativeCourseFrameState {
  return {
    telemetry: null,
    status: {
      checkpointsPassed: 0,
      safeCheckpointOrder: 0,
      started: !map.settings.respawn.platformRecovery,
      totalCheckpoints: map.checkpoints.length,
      elapsedSec: 0,
      completed: false,
      withinTime: null,
    },
    events: [],
    isBoosting: false,
    steering: 0,
    respawnId: 0,
    phase: 'loading',
    fallCount: 0,
    recoveryRemainingSec: 0,
  }
}

function computeDisplayPhase(
  status: { started: boolean; completed: boolean },
  recovery: FallRecoveryState,
): NativeCoursePhase {
  if (status.completed) return 'completed'
  if (recovery.phase !== 'active') return recovery.phase
  return status.started ? 'playing' : 'ready'
}

function toRespawnSpec(target: { position: Vector3Tuple; orientation: Orientation }): RespawnSpec {
  return {
    position: target.position,
    orientation: target.orientation,
    boostAmount: 100,
  }
}

export interface NativeCourseModeState {
  map: NativeMapDefinitionV1
  frame: NativeCourseFrameState
  setFrame: (frame: NativeCourseFrameState) => void
  /** Real-time telemetry (velocity/steering/ground/boosting), written imperatively every tick by
   * `PlayerVehicle`/`PhysicsVehicle`, read imperatively by Vehicle/ChaseCamera/BoostEffect. Position/
   * orientation live on the vehicle's own Group ref instead of being duplicated here, same shape
   * Spatial Movement/Dodge Direction already share (src/three/spatialVehicleRuntime.ts). */
  runtimeRef: RefObject<VehicleRuntime>
  spawnPosition: Vector3Tuple
  /** Applied declaratively via `PhysicsVehicle`'s `spawnPose` prop (see its own doc comment);
   * without this, a map-switch's async arena/geometry reload would leave the vehicle Group's transform
   * stale at whatever the *previous* course's last pose was, until the new arena's first real telemetry
   * tick arrives. */
  spawnOrientation: Orientation
  platforms: readonly PlatformComponent[]
  orientationHint: string | null
  courseSource: 'curated' | 'procedural'
  setCourseSource: (source: 'curated' | 'procedural') => void
  proceduralSeed: number
  setProceduralSeed: (seed: number) => void
  proceduralError: string | null
  requireOrientation: boolean
  setRequireOrientation: (value: boolean) => void
  proceduralRingCount: number
  setProceduralRingCount: (count: number) => void
  proceduralDifficulty: number
  setProceduralDifficulty: (difficulty: number) => void
  isProceduralCourse: boolean

  respawn: RespawnSpec
  respawnRequest: number
  handleEnter: () => void
  handleReset: () => void
  handleRecoveryChoice: (choice: RecoveryChoice) => void
  /** Manual mid-run respawn (keeps progress/timer), wired externally via `useGameplayReset(..., 'respawn')`
   *  in `PracticePage.tsx`, gated on native-course being the active, non-paused, non-recovering mode
   *  (this hook is called unconditionally regardless of the active mode, so it cannot safely read a raw
   *  gamepad/keyboard button itself; see this function's own doc comment). */
  handleManualRespawn: () => void

  handlePhysicsTick: (telemetry: CarTelemetry, controls: CarControlsInput) => RespawnSpec | void
  /** Throttled HUD publish (~8Hz, via `PhysicsVehicle`'s own `onFrame`): ordinary status/boost/steering
   *  updates only; checkpoint/fall/recovery/completion transitions publish immediately and directly from
   *  `handlePhysicsTick`, never through this. */
  handleFrame: (runtime: VehicleRuntime, telemetry: CarTelemetry | null) => void
  switchNativeCourse: (map: NativeMapDefinitionV1) => void
  handleGenerateProceduralCourse: () => void
  handleUseHandAuthoredCourse: () => void
}

export function useNativeCourseMode(): NativeCourseModeState {
  const [map, setMap] = useState<NativeMapDefinitionV1>(NATIVE_COURSE_MAP)

  const mapRef = useRef(map)
  useLayoutEffect(() => {
    mapRef.current = map
  }, [map])

  const [frame, setFrame] = useState<NativeCourseFrameState>(() =>
    buildInitialNativeCourseFrame(NATIVE_COURSE_MAP),
  )
  const runtimeRef = useRef<VehicleRuntime>(createVehicleRuntime())

  const practiceSettings = useSettingsStore((s) => s.practiceSettings)
  const practiceSettingsRef = useRef(practiceSettings)

  useLayoutEffect(() => {
    practiceSettingsRef.current = practiceSettings
  }, [practiceSettings])

  const spawn = useMemo(() => spawnPointToThree(map.spawnPoints[0]!), [map])
  const platforms = useMemo(() => {
    const movingIds = new Set(map.movingObjects.map((mover) => mover.componentId))
    return map.components.filter(
      (component): component is PlatformComponent =>
        component.type === 'platform' && !movingIds.has(component.id),
    )
  }, [map])

  const [respawn, setRespawn] = useState<RespawnSpec>(() => toRespawnSpec(spawn))
  const [respawnRequest, setRespawnRequest] = useState(0)

  // Course-progress runtime and fall-recovery state machine: a fresh instance on every map load,
  // mirroring the old driver's own `runtimeRef.current = createNativeMapRuntime(map)` on every mount.
  const courseRuntimeRef = useRef<NativeMapRuntime>(createNativeMapRuntime(NATIVE_COURSE_MAP))
  const recoveryRef = useRef<FallRecoveryState>(initialFallRecoveryState())
  const lastPublishedPhaseRef = useRef<NativeCoursePhase | null>(null)
  /** Purely informational (no current consumer reads `frame.respawnId`); kept only so
   *  `NativeCourseFrameState`'s shape stays fully populated. */
  const respawnIdCounterRef = useRef(0)

  useEffect(() => {
    courseRuntimeRef.current = createNativeMapRuntime(map)
    recoveryRef.current = initialFallRecoveryState()
    lastPublishedPhaseRef.current = null
  }, [map])

  const [orientationHint, setOrientationHint] = useState<string | null>(null)
  const orientationHintTimeoutRef = useRef<number | null>(null)
  const clearOrientationHint = useCallback(() => {
    setOrientationHint(null)
    if (orientationHintTimeoutRef.current !== null) {
      window.clearTimeout(orientationHintTimeoutRef.current)
      orientationHintTimeoutRef.current = null
    }
  }, [])

  useEffect(
    () => () => {
      if (orientationHintTimeoutRef.current !== null)
        window.clearTimeout(orientationHintTimeoutRef.current)
    },
    [],
  )

  /** Shared immediate-publish path: used by `handlePhysicsTick` (events/phase transitions) and by the
   *  UI-driven recovery handlers (`handleReset`/`handleRecoveryChoice`/`handleManualRespawn`), which
   *  must update `frame.phase` synchronously (not wait for the next throttled `handleFrame`) so the
   *  `running` prop derived from it (and therefore `FallRecoveryModal`'s own visibility) reacts
   *  immediately rather than up to ~125ms later. */
  const publishImmediate = useCallback(
    (fields: Partial<NativeCourseFrameState> & Pick<NativeCourseFrameState, 'phase'>) => {
      lastPublishedPhaseRef.current = fields.phase
      setFrame((prev) => ({ ...prev, ...fields }))

      const rejected = fields.events?.find((e) => e.kind === 'orientation-rejected')
      if (rejected && rejected.kind === 'orientation-rejected') {
        setOrientationHint(
          `Wrong orientation · ${Math.round(rejected.errorDeg)}° / ${rejected.toleranceDeg}°`,
        )
        if (orientationHintTimeoutRef.current !== null) {
          window.clearTimeout(orientationHintTimeoutRef.current)
        }
        orientationHintTimeoutRef.current = window.setTimeout(() => {
          setOrientationHint(null)
          orientationHintTimeoutRef.current = null
        }, ORIENTATION_HINT_DURATION_MS)
      }
    },
    [],
  )

  const handleEnter = useCallback(() => {
    courseRuntimeRef.current = createNativeMapRuntime(mapRef.current)
    recoveryRef.current = initialFallRecoveryState()
    lastPublishedPhaseRef.current = null
    respawnIdCounterRef.current = 0
    runtimeRef.current = createVehicleRuntime()
    // Re-entering native-course remounts the Scene (fresh `PhysicsWorldController`/
    // `PhysicsVehicleController`), whose registration effect spawns the car at whatever `respawn`
    // currently holds; without resetting it here, re-entry would spawn at the LAST checkpoint reached
    // before the player switched away, instead of the map's actual spawn point (the old driver always
    // reset via a fresh `createNativeMapRuntime(map)` + `restart()` on every mount).
    setRespawn(toRespawnSpec(spawn))
    setFrame(buildInitialNativeCourseFrame(mapRef.current))
    clearOrientationHint()
  }, [spawn, clearOrientationHint])

  const performFullRestart = useCallback(() => {
    courseRuntimeRef.current = createNativeMapRuntime(mapRef.current)
    recoveryRef.current = initialFallRecoveryState()
    respawnIdCounterRef.current += 1
    setRespawn(toRespawnSpec(spawn))
    setRespawnRequest((r) => r + 1)
    clearOrientationHint()
    const initial = buildInitialNativeCourseFrame(mapRef.current)
    publishImmediate({
      ...initial,
      telemetry: frame.telemetry,
      respawnId: respawnIdCounterRef.current,
      phase: computeDisplayPhase(initial.status, recoveryRef.current),
    })
  }, [spawn, clearOrientationHint, publishImmediate, frame.telemetry])

  const handleReset = performFullRestart

  const handleRecoveryChoice = useCallback(
    (choice: RecoveryChoice) => {
      if (choice === 'restart') {
        performFullRestart()
        return
      }
      clearOrientationHint()
      if (choice === 'retry') {
        const target = courseRuntimeRef.current.requestRespawn()
        recoveryRef.current = resumeAfterFall(recoveryRef.current, 'retry')
        respawnIdCounterRef.current += 1
        setRespawn(toRespawnSpec(target))
        setRespawnRequest((r) => r + 1)
      } else {
        recoveryRef.current = resumeAfterFall(recoveryRef.current, 'continue')
      }
      const status = courseRuntimeRef.current.getStatus()
      publishImmediate({
        status,
        events: [],
        respawnId: respawnIdCounterRef.current,
        phase: computeDisplayPhase(status, recoveryRef.current),
        fallCount: recoveryRef.current.falls,
        recoveryRemainingSec: recoveryRef.current.remainingSec,
      })
    },
    [performFullRestart, clearOrientationHint, publishImmediate],
  )

  /** See `NativeCourseModeState.handleManualRespawn`'s own doc comment for why the raw button read
   *  lives in `PracticePage.tsx` instead of here. */
  const handleManualRespawn = useCallback(() => {
    if (recoveryRef.current.phase !== 'active') return
    const target = courseRuntimeRef.current.requestRespawn()
    recoveryRef.current = resumeAfterFall(recoveryRef.current, 'retry')
    respawnIdCounterRef.current += 1
    setRespawn(toRespawnSpec(target))
    setRespawnRequest((r) => r + 1)
  }, [])

  const handlePhysicsTick = useCallback(
    (telemetry: CarTelemetry, controls: CarControlsInput): RespawnSpec | void => {
      const settings = practiceSettingsRef.current
      const map = mapRef.current
      const usesPlatforms = map.settings.respawn.platformRecovery === true
      const runtime = courseRuntimeRef.current

      const result = runtime.tick(
        telemetry.position,
        telemetry.orientation,
        NATIVE_COURSE_TICK_TIME_SEC,
        !usesPlatforms && settings.autoRespawnOnFall,
      )

      let respawnDirective: RespawnSpec | undefined
      if (result.respawnTo) {
        respawnDirective = toRespawnSpec(result.respawnTo)
      } else if (usesPlatforms) {
        const heightUU = telemetry.position[1] / UU_TO_SCENE
        const previousFalls = recoveryRef.current.falls
        const { state, shouldRetry } = advanceFallRecovery(recoveryRef.current, {
          mode: settings.fallRecoveryMode,
          delaySec: settings.fallRecoveryDelaySec,
          deltaSec: NATIVE_COURSE_TICK_TIME_SEC / Math.max(0.01, settings.simulationSpeed),
          floorContact: isArenaFloorContact(heightUU, telemetry.isOnGround),
          clearOfFloor: heightUU > 150,
          completed: runtime.getStatus().completed,
        })
        recoveryRef.current = state
        if (state.falls > previousFalls) result.events.push({ kind: 'fell' })
        if (shouldRetry) {
          const target = runtime.requestRespawn()
          respawnDirective = toRespawnSpec(target)
          result.events.push({ kind: 'respawned' })
        }
      }

      if (respawnDirective) respawnIdCounterRef.current += 1

      const status = runtime.getStatus()
      const phase = computeDisplayPhase(status, recoveryRef.current)
      const immediate = result.events.length > 0 || phase !== lastPublishedPhaseRef.current

      if (immediate) {
        publishImmediate({
          telemetry,
          status,
          events: result.events,
          isBoosting: Boolean(controls.boost) && telemetry.boost > 0 && !respawnDirective,
          steering: controls.steer,
          respawnId: respawnIdCounterRef.current,
          phase,
          fallCount: recoveryRef.current.falls,
          recoveryRemainingSec: recoveryRef.current.remainingSec,
        })
      }

      return respawnDirective
    },
    [publishImmediate],
  )

  const handleFrame = useCallback((runtime: VehicleRuntime, telemetry: CarTelemetry | null) => {
    if (!telemetry) {
      setFrame({
        telemetry: null,
        status: courseRuntimeRef.current.getStatus(),
        events: [],
        isBoosting: false,
        steering: 0,
        respawnId: respawnIdCounterRef.current,
        phase: 'loading',
        fallCount: recoveryRef.current.falls,
        recoveryRemainingSec: recoveryRef.current.remainingSec,
      })
      return
    }
    const status = courseRuntimeRef.current.getStatus()
    const phase = computeDisplayPhase(status, recoveryRef.current)
    lastPublishedPhaseRef.current = phase
    setFrame({
      telemetry,
      status,
      events: [],
      isBoosting: runtime.isBoosting,
      steering: runtime.steering,
      respawnId: respawnIdCounterRef.current,
      phase,
      fallCount: recoveryRef.current.falls,
      recoveryRemainingSec: recoveryRef.current.remainingSec,
    })
  }, [])

  const [courseSource, setCourseSource] = useState<'curated' | 'procedural'>('curated')
  const [proceduralSeed, setProceduralSeed] = useState(0)
  const [proceduralError, setProceduralError] = useState<string | null>(null)
  // Off by default; see DEFAULT_PROCEDURAL_PARAMS's own doc comment (2026-11-30 playtest finding).
  const [requireOrientation, setRequireOrientation] = useState(false)
  const [proceduralRingCount, setProceduralRingCount] = useState(
    DEFAULT_PROCEDURAL_PARAMS.ringCount,
  )
  const [proceduralDifficulty, setProceduralDifficulty] = useState(
    DEFAULT_PROCEDURAL_PARAMS.difficulty,
  )
  const isProceduralCourse = map.generation !== undefined

  const switchNativeCourse = useCallback(
    (next: NativeMapDefinitionV1) => {
      const nextSpawn = spawnPointToThree(next.spawnPoints[0]!)
      setMap(next)
      setRespawn(toRespawnSpec(nextSpawn))
      setFrame(buildInitialNativeCourseFrame(next))
      clearOrientationHint()
    },
    [clearOrientationHint],
  )

  const handleGenerateProceduralCourse = useCallback(() => {
    try {
      const { map: generated } = generateProceduralCourse(proceduralSeed, {
        ...DEFAULT_PROCEDURAL_PARAMS,
        ringCount: proceduralRingCount,
        difficulty: proceduralDifficulty,
        bankChance: requireOrientation ? ENABLED_BANK_CHANCE : 0,
      })
      setProceduralError(null)
      switchNativeCourse(generated)
    } catch (error: unknown) {
      // generateProceduralCourse throws (never silently returns an infeasible course) if no
      // feasible candidate is found within its own retry budget; surface that to the player
      // rather than swallowing it, per this codebase's "no silent fallback" convention.
      setProceduralError(error instanceof Error ? error.message : String(error))
    }
  }, [
    proceduralSeed,
    proceduralRingCount,
    proceduralDifficulty,
    requireOrientation,
    switchNativeCourse,
  ])

  const handleUseHandAuthoredCourse = useCallback(() => {
    setProceduralError(null)
    setCourseSource('curated')
    switchNativeCourse(NATIVE_COURSE_MAP)
  }, [switchNativeCourse])

  return {
    map,
    frame,
    setFrame,
    runtimeRef,
    spawnPosition: spawn.position,
    spawnOrientation: spawn.orientation,
    platforms,
    orientationHint,
    courseSource,
    setCourseSource,
    proceduralSeed,
    setProceduralSeed,
    proceduralError,
    requireOrientation,
    setRequireOrientation,
    proceduralRingCount,
    setProceduralRingCount,
    proceduralDifficulty,
    setProceduralDifficulty,
    isProceduralCourse,
    respawn,
    respawnRequest,
    handleEnter,
    handleReset,
    handleRecoveryChoice,
    handleManualRespawn,
    handlePhysicsTick,
    handleFrame,
    switchNativeCourse,
    handleGenerateProceduralCourse,
    handleUseHandAuthoredCourse,
  }
}
