import { getBenchmarkProbe } from '@/diagnostics/benchmarkProbe'
import type { NativeCarSurfaceImpact } from '@/physics/carSurfaceImpactTelemetry'
import type { NativeBallImpact } from '@/physics/ballImpactTelemetry'
// The world owns the fixed timestep and coordinates registered participants. Vehicles must not step the arena independently.
import type { RefObject } from 'react'
import { Quaternion, Vector3, type Group } from 'three'
import type { Orientation, Vector3Tuple } from '@/engine/types'
import type { NativeMapDefinitionV1 } from '@/maps/types'
import type { AirDojoRigidBodyState } from '@/physics/coordinates'
import {
  createPhysicsEngine,
  type BallTelemetry,
  type PhysicsEngine,
  type PhysicsWorldBounds,
} from '@/physics/engine'
import { FixedTimestep } from '@/physics/fixedTimestep'
import { type BallRuntime } from './ballRuntime'
import { applyBallTelemetryToRuntime } from './ballRuntimeSync'
import { DEFAULT_HUD_UPDATE_INTERVAL_MS, type RespawnSpec } from './PhysicsVehicleController'
import { createThrottledPublisher, type ThrottledPublisher } from './throttledPublish'
import { syncVehicleTransform } from './transformSync'
import { VehicleRegistry } from './vehicleRegistry'

/** A pose snapshot kept purely for the ball's render interpolation — mirrors
 *  `PhysicsVehicleController`'s own private `PresentationPose` shape exactly (position + orientation
 *  only; never used for gameplay logic, which always reads fresh `BallTelemetry`). */
interface BallPresentationPose {
  position: Vector3Tuple
  orientation: Orientation
}

/** The optional ball is a world singleton, not a registered vehicle participant. */
export interface BallFrameOptions {
  onTick?: (ball: BallTelemetry, respawnId: number) => void
  groupRef: RefObject<Group | null> | undefined
  runtime: BallRuntime
  onFrame?: (runtime: BallRuntime, telemetry: BallTelemetry | null) => void
  hudUpdateIntervalMs?: number
  /** Optional presentation observer, once per fixed tick; no engine mutation. */
  onBallImpacts?: (impacts: NativeBallImpact[], respawnId: number) => void
}

/** The world captures all participants before callbacks or respawn directives can change state. */
export interface WorldVehicleParticipant {
  prepareFrame(frame: { boostJustEnabled: boolean; clockElapsedMs: number }): void
  beforePhysicsTick(): void
  captureTickTelemetry(): void
  runGameplayCallback(): RespawnSpec | void
  applyRespawnDirective(spec: RespawnSpec): void
  synchronizeFrame(clockElapsedMs: number, interpolationAlpha: number | null): void

  /** Called after native removal succeeds; clear the cached vehicle ID and runtime state. */
  notifyRemoved(): void
}

export interface WorldRecreateConfig {
  tickRate: number
  bounds?: PhysicsWorldBounds
  /** Registers this map's static/kinematic collision geometry once the new engine is ready. */
  nativeMap?: NativeMapDefinitionV1
  arenaGeometry?: boolean

  ballEnabled?: boolean
}

export type WorldReadyListener = (ready: boolean, generation: number) => void

interface PendingRemoval {
  readonly vehicleId: string
  readonly carId: number
  readonly participant: WorldVehicleParticipant
  readonly generation: number
}

export class PhysicsWorldController {
  private engine: PhysicsEngine | null = null
  private timestep: FixedTimestep | null = null
  private generationCounter = 0
  private disposed = false
  private failure: Error | null = null
  private appliedInfiniteBoost: boolean | null = null
  private readonly onReadyChange?: WorldReadyListener
  private readonly vehicles = new VehicleRegistry<WorldVehicleParticipant>()
  private pendingRemovals: PendingRemoval[] = []
  /** True for the duration of a `tickFrame()` call — lets `removeVehicle()` tell "called from inside a
   *  gameplay callback mid-tick" (defer, never splice the collection mid-iteration) apart from "called
   *  while idle" (paused, no driver mounted, or a direct UI/test call — process immediately). */
  private isTickingNow = false

  private carSurfaceImpactObserver: ((impacts: NativeCarSurfaceImpact[]) => void) | null = null
  private ballEnabledConfig = false
  private ballSuspended = false
  private ballFrameOptions: BallFrameOptions | null = null
  private previousBallPose: BallPresentationPose | null = null
  private currentBallPose: BallPresentationPose | null = null
  private ballRespawnIdCounter = 0
  private lastPublishedBallRespawnId = 0
  private readonly ballPublisher: ThrottledPublisher = createThrottledPublisher()
  /** Reused across frames to avoid allocating a `Vector3`/`Quaternion` on every interpolated ball
   *  frame — mirrors `PhysicsVehicleController`'s identical scratch-object rationale. */
  private readonly ballScratchPositionA = new Vector3()
  private readonly ballScratchPositionB = new Vector3()
  private readonly ballScratchQuatA = new Quaternion()
  private readonly ballScratchQuatB = new Quaternion()
  private readonly ballScratchQuatResult = new Quaternion()

  constructor(onReadyChange?: WorldReadyListener) {
    this.onReadyChange = onReadyChange
  }

  /** Monotonically increasing — bumped synchronously every time `recreate()` is called (not when the
   *  async engine creation resolves), so a consumer observing this value immediately knows any
   *  previous generation's engine/car references are no longer trustworthy. */
  get generation(): number {
    return this.generationCounter
  }

  /** True only once the current generation's engine has finished loading (and, if a native map was
   *  given, its geometry is registered). False immediately on `recreate()`/`dispose()`. */
  get isReady(): boolean {
    return this.engine != null && this.timestep != null
  }

  /** Only the active generation can report an initialization failure. */
  get initializationError(): Error | null {
    return this.failure
  }

  /** Null until `isReady`. Exposes the unchanged PhysicsEngine surface directly. */
  getEngine(): PhysicsEngine | null {
    return this.engine
  }

  /**
   * Tears down the current world (if any) and asynchronously creates a new one. Safe to call
   * multiple times in quick succession (React StrictMode's dev-only double-invoke, or a genuine rapid
   * config change) — only the generation active at the moment an async creation resolves is ever
   * applied; any earlier, now-superseded attempt silently disposes the engine it receives instead of
   * storing it. Invalidates readiness (`onReadyChange(false, ...)`) synchronously, before the old
   * arena is even disposed, so a consumer can never observe "disposed but still marked ready."
   */
  recreate(config: WorldRecreateConfig): void {
    this.disposed = false
    this.failure = null
    this.disposeCurrent()
    this.generationCounter += 1
    const myGeneration = this.generationCounter
    this.onReadyChange?.(false, myGeneration)
    void this.initialize(config, myGeneration)
  }

  private async initialize(config: WorldRecreateConfig, generation: number): Promise<void> {
    const isCurrent = () => !this.disposed && this.generationCounter === generation
    let pendingEngine: PhysicsEngine | null = null
    try {
      pendingEngine = await createPhysicsEngine(config.tickRate, config.bounds)
      if (!isCurrent()) {
        const obsolete = pendingEngine
        pendingEngine = null
        obsolete.dispose()
        return
      }

      const engine = pendingEngine
      if (config.ballEnabled) engine.setBallEnabled(true)
      this.ballEnabledConfig = engine.isBallEnabled()

      if (config.nativeMap) engine.loadNativeMapGeometry(config.nativeMap)
      if (config.arenaGeometry) {
        if (!engine.loadArenaGeometry) throw new Error('Arena geometry unavailable')
        engine.loadArenaGeometry()
      }

      this.engine = engine
      pendingEngine = null // ownership transferred to the controller
      engine.setBallImpactCapture?.(!!this.ballFrameOptions?.onBallImpacts)
      engine.setCarSurfaceImpactCapture?.(!!this.carSurfaceImpactObserver)
      this.timestep = new FixedTimestep({ tickRate: config.tickRate })
      this.appliedInfiniteBoost = null
      this.previousBallPose = null
      this.currentBallPose = null
      if (this.ballEnabledConfig) {
        const telemetry = engine.getBallTelemetry()
        this.resetBallPresentationPoses({
          position: telemetry.position,
          orientation: telemetry.orientation,
        })
      }
      this.onReadyChange?.(true, generation)
    } catch (error) {
      // A failure from an obsolete generation must never unlock or break the current session.
      try {
        pendingEngine?.dispose()
      } catch (cleanupError) {
        console.error('[RocketSim] Could not dispose uninitialized world', cleanupError)
      }
      if (!isCurrent()) return
      try {
        this.disposeCurrent()
      } catch (cleanupError) {
        console.error('[RocketSim] Could not dispose failed world', cleanupError)
      }
      const detail = error instanceof Error ? error.message : String(error)
      this.failure = new Error(`RocketSim world initialization failed: ${detail}`, { cause: error })
      this.onReadyChange?.(false, generation)
    }
  }

  /** Full, idempotent disposal — call on unmount. Any in-flight `recreate()` completion is discarded
   *  rather than adopted (see `recreate()`'s stale-completion guard). */
  dispose(): void {
    this.disposed = true
    this.failure = null
    this.disposeCurrent()
  }

  private disposeCurrent(): void {
    const engine = this.engine
    this.engine = null
    this.timestep = null
    // A new generation (recreate()) and a full disposal both mean the arena's native car allocations
    // just reset to zero — this is the one spot both paths already share, so it's where every
    // previously registered vehicle (and the native-car-allocation count) must be invalidated too.
    this.vehicles.clear()

    this.pendingRemovals = []

    this.ballEnabledConfig = false
    this.ballSuspended = false
    this.previousBallPose = null
    this.currentBallPose = null
    engine?.dispose()
  }

  registerVehicle(participant: WorldVehicleParticipant): boolean {
    return this.vehicles.register(participant)
  }

  unregisterVehicle(participant: WorldVehicleParticipant): void {
    this.vehicles.unregister(participant)
  }

  /** Registration-order enumeration of every currently registered vehicle. */
  getRegisteredVehicles(): readonly WorldVehicleParticipant[] {
    return this.vehicles.values()
  }

  /** True if `vehicleId` already has a native car allocated in this generation — see
   *  `VehicleRegistry.hasNativeCarForVehicleId()`'s own doc comment for why this exists (rejecting an
   *  unsupported dynamic remount before it silently spawns an orphaned second car). */
  hasNativeCarForVehicleId(vehicleId: string): boolean {
    return this.vehicles.hasNativeCarForVehicleId(vehicleId)
  }

  /** Call exactly once whenever a vehicle successfully spawns a new native car for the current
   *  generation — never implied by `registerVehicle()` itself (see `VehicleRegistry`). `vehicleId` must
   *  be the same stable identifier a caller will later check via `hasNativeCarForVehicleId()`. */
  recordNativeCarAllocation(
    vehicleId: string,
    carId: number,
    participant: WorldVehicleParticipant,
  ): void {
    this.vehicles.recordNativeCarAllocation(vehicleId, carId, participant)
  }

  get nativeCarCount(): number {
    return this.vehicles.nativeCarCount
  }

  removeVehicle(vehicleId: string): boolean {
    const entry = this.vehicles.getNativeCarAllocation(vehicleId)
    if (!entry) return false
    if (!this.pendingRemovals.some((r) => r.vehicleId === vehicleId)) {
      this.pendingRemovals.push({
        vehicleId,
        carId: entry.carId,
        participant: entry.participant,
        generation: this.generationCounter,
      })
    }
    if (!this.isTickingNow) this.processPendingRemovals()
    return true
  }

  /** Dev diagnostic — see `VehicleRegistry.getOrphanedAllocations()`'s own doc comment. Always expected
   *  to be empty for every production call site; not used by any production logic path. */
  getOrphanedVehicles(): readonly { vehicleId: string; carId: number }[] {
    return this.vehicles.getOrphanedAllocations()
  }

  /**
   * Resolves every queued removal request against the registry's CURRENT state — never assumes a
   * request queued earlier is still valid. A request is discarded harmlessly (not an error) if the
   * world has since moved to a new generation, or if `vehicleId`'s current allocation no longer matches
   * the EXACT `carId`/`participant` captured when the request was made (it was already removed, or the
   * id was released and reused by a newer, unrelated registration in the meantime) — this is what makes
   * a stale removal request structurally unable to remove a replacement vehicle.
   *
   * Native removal is attempted BEFORE any registry/participant mutation. Only a confirmed `true` from
   * `engine.removeCar()` releases the allocation, unregisters the participant, and calls
   * `notifyRemoved()`. A `false` result (an already-gone native id through some other path, or a stale
   * WASM binary missing `removeCar` entirely — see `engine.ts`'s feature-detection) leaves the registry
   * allocation fully intact and logs loudly: this vehicle could not be removed, but it is never left as
   * an UNTRACKED native vehicle — the registry still correctly reports it as allocated, and a caller
   * can retry `removeVehicle()` again later.
   */
  private processPendingRemovals(): void {
    if (this.pendingRemovals.length === 0) return
    const requests = this.pendingRemovals
    this.pendingRemovals = []
    for (const request of requests) {
      if (request.generation !== this.generationCounter) continue
      const current = this.vehicles.getNativeCarAllocation(request.vehicleId)
      if (
        !current ||
        current.carId !== request.carId ||
        current.participant !== request.participant
      ) {
        continue
      }
      const removed = this.engine?.removeCar(current.carId) ?? false
      if (!removed) {
        console.error(
          `PhysicsWorldController: native removeCar(${current.carId}) failed for vehicleId ` +
            `"${request.vehicleId}" — the registry allocation is left intact (no untracked native ` +
            'vehicle is left behind), but this vehicle could not actually be removed. Likely causes: a ' +
            'WASM binary built before vehicle removal support (rebuild via ' +
            'scripts/physics/build-wasm.sh), or the native car was already gone through some other path.',
        )
        continue
      }
      this.vehicles.releaseNativeCarAllocation(request.vehicleId)
      this.vehicles.unregister(current.participant)
      current.participant.notifyRemoved()
    }
  }

  /**
   * Arena-wide infinite-boost mutator (`engine.setInfiniteBoost` has no `carId` — it is genuinely
   * global, not per-vehicle), applied only on change. Live configuration — never triggers `recreate()`.
   * Returns `true` only on the transition into enabled (false/unset -> true), so a vehicle-level
   * consumer knows exactly when to perform its own one-time boost-tank refill (a car-specific action
   * this world-level class has no telemetry/carId to perform itself).
   */
  setInfiniteBoost(enabled: boolean): boolean {
    if (!this.engine || this.appliedInfiniteBoost === enabled) return false
    const justEnabled = enabled && this.appliedInfiniteBoost !== true
    this.engine.setInfiniteBoost(enabled)
    this.appliedInfiniteBoost = enabled
    return justEnabled
  }

  /** Whether the ball is enabled for the CURRENT world generation — set once at `recreate()` time
   *  (`WorldRecreateConfig.ballEnabled`), never toggled live. */
  get isBallEnabled(): boolean {
    return this.ballEnabledConfig
  }

  // Leave the arena and the presentation group alive, but remove the body entirely.
  // isBallEnabled still describes the generation, so the car can continue stepping.
  suspendBallUntilReset(): void {
    if (!this.engine || !this.ballEnabledConfig || this.ballSuspended) return
    this.engine.setBallEnabled(false)
    this.ballSuspended = true
  }

  /** Native physical radius, in scene units — 0 before the world is ready or if the loaded WASM
   *  binary predates ball support (see `engine.ts`'s `getBallRadius()` feature-detection). Valid
   *  regardless of whether the ball is currently enabled (a configured constant, not live state). */
  getBallRadius(): number {
    return this.engine?.getBallRadius() ?? 0
  }

  /** Registers (or clears, with `null`) the `Group` ref + `BallRuntime` a caller wants this
   *  controller to write into every frame — mirrors `VehicleFrameOptions`'s "always read the
   *  latest, refreshed every render" pattern (`PhysicsVehicle`'s own `setFrameOptions` call). There
   *  is at most one of these per world, matching the ball's singleton cardinality. */
  setCarSurfaceImpactObserver(
    observer: ((impacts: NativeCarSurfaceImpact[]) => void) | null,
  ): void {
    const wasEnabled = !!this.carSurfaceImpactObserver
    this.carSurfaceImpactObserver = observer
    if (wasEnabled !== !!observer) this.engine?.setCarSurfaceImpactCapture?.(!!observer)
  }

  setBallFrameOptions(options: BallFrameOptions | null): void {
    const previous = !!this.ballFrameOptions?.onBallImpacts
    this.ballFrameOptions = options
    const next = !!options?.onBallImpacts
    if (previous !== next) this.engine?.setBallImpactCapture?.(next)
  }

  /** Collapses the ball's interpolation history to a single repeated pose — called at every
   *  discontinuity (world creation, reset, teleport, post-settle restore) so `synchronizeBallFrame()`
   *  can never blend across a teleport, mirroring `PhysicsVehicleController.resetPresentationPoses()`. */
  private resetBallPresentationPoses(pose: BallPresentationPose): void {
    this.previousBallPose = pose
    this.currentBallPose = pose
    this.ballRespawnIdCounter += 1
  }

  /**
   * Resets the ball to its native default rest state. Explicit no-op (matches `engine.ts`'s own
   * documented contract) if the ball isn't enabled for this world. Always goes through this method
   * (never `engine.resetBall()` directly) so the interpolation pose history is reset atomically
   * with the native state change — a caller that bypassed this and called the engine directly would
   * see the ball briefly interpolate FROM its pre-reset position, a visible glitch.
   */
  resetBall(): void {
    if (!this.engine || !this.ballEnabledConfig) return
    if (this.ballSuspended) {
      this.engine.setBallEnabled(true)
      this.ballSuspended = false
    }
    this.engine.resetBall()
    const telemetry = this.engine.getBallTelemetry()
    this.resetBallPresentationPoses({
      position: telemetry.position,
      orientation: telemetry.orientation,
    })
  }

  /** Overwrites the ball's position/orientation/velocity/angular-velocity directly. Same
   *  no-op-while-disabled and atomic-pose-reset contract as `resetBall()` — see its own doc comment. */
  setBallState(state: AirDojoRigidBodyState): void {
    if (!this.engine || !this.ballEnabledConfig) return
    if (this.ballSuspended) return
    this.engine.setBallState(state)
    this.resetBallPresentationPoses({ position: state.position, orientation: state.orientation })
  }

  /** Once per ACTUAL physics tick, immediately after `engine.step()` — mirrors
   *  `PhysicsVehicleController.captureTickTelemetry()`'s identical two-pose history advance, just
   *  without a per-participant loop (there is exactly one ball). Called from inside `tickFrame()`'s
   *  per-tick closure, never from a separate stepping path. */
  private captureBallTick(engine: PhysicsEngine): void {
    const telemetry = engine.getBallTelemetry()
    this.previousBallPose = this.currentBallPose
    this.currentBallPose = { position: telemetry.position, orientation: telemetry.orientation }
    this.ballFrameOptions?.onTick?.(telemetry, this.ballRespawnIdCounter)
    const sample = getBenchmarkProbe()?.onBallTick
    if (this.ballFrameOptions?.onBallImpacts || sample) {
      const impacts = engine.getBallImpacts?.() ?? []
      this.ballFrameOptions?.onBallImpacts?.(impacts, this.ballRespawnIdCounter)
      sample?.({
        position: telemetry.position,
        velocity: telemetry.linearVelocity,
        impacts: impacts.length,
        carImpacts: impacts.filter((impact) => impact.nativeCarId !== undefined).length,
      })
    }
  }

  /** Once per render frame, after all of this frame's physics ticks (even zero) — mirrors
   *  `PhysicsVehicleController.synchronizeFrame()`'s transform/runtime-sync/throttled-publish
   *  structure exactly, minus controls/respawn/gameplay-callback concerns the ball has none of. */
  private synchronizeBallFrame(clockElapsedMs: number, interpolationAlpha: number | null): void {
    if (!this.ballFrameOptions || !this.engine) return
    const { groupRef, runtime, onFrame, hudUpdateIntervalMs } = this.ballFrameOptions
    const telemetry = this.engine.getBallTelemetry()

    if (
      interpolationAlpha != null &&
      this.previousBallPose &&
      this.currentBallPose &&
      groupRef?.current
    ) {
      const group = groupRef.current
      const previous = this.previousBallPose
      const current = this.currentBallPose
      this.ballScratchPositionA.set(
        previous.position[0],
        previous.position[1],
        previous.position[2],
      )
      this.ballScratchPositionB.set(current.position[0], current.position[1], current.position[2])
      this.ballScratchPositionA.lerp(this.ballScratchPositionB, interpolationAlpha)
      this.ballScratchQuatA.set(
        previous.orientation.quaternion[0],
        previous.orientation.quaternion[1],
        previous.orientation.quaternion[2],
        previous.orientation.quaternion[3],
      )
      this.ballScratchQuatB.set(
        current.orientation.quaternion[0],
        current.orientation.quaternion[1],
        current.orientation.quaternion[2],
        current.orientation.quaternion[3],
      )
      this.ballScratchQuatResult.slerpQuaternions(
        this.ballScratchQuatA,
        this.ballScratchQuatB,
        interpolationAlpha,
      )
      group.position.copy(this.ballScratchPositionA)
      group.quaternion.copy(this.ballScratchQuatResult)
    } else {
      syncVehicleTransform(groupRef, telemetry)
    }

    applyBallTelemetryToRuntime(runtime, telemetry, this.ballRespawnIdCounter)

    const forceImmediate = this.ballRespawnIdCounter !== this.lastPublishedBallRespawnId
    const due = this.ballPublisher.shouldPublish(
      clockElapsedMs,
      hudUpdateIntervalMs ?? DEFAULT_HUD_UPDATE_INTERVAL_MS,
      forceImmediate,
    )
    if (due) {
      this.lastPublishedBallRespawnId = this.ballRespawnIdCounter
      onFrame?.(runtime, telemetry)
    }
  }

  /**
   * The world's one authoritative per-frame stepping path — a thin pass-through to
   * `FixedTimestep.advance`, unchanged. `onTick` fires once per actual physics tick simulated this
   * call (0 or more), never once per render frame — the extension point tick-sensitive gameplay rules
   * (Native Course's checkpoint evaluation) attach to. Returns 0 (a no-op) before the world is ready.
   */
  advance(
    clockElapsedMs: number,
    running: boolean,
    onTick?: () => void,
    simulationSpeed = 1,
  ): number {
    if (!this.timestep || !this.engine) return 0
    const engine = this.engine
    // Ownership fix: `engine.step()` is called HERE, by PhysicsWorld itself — not by whatever
    // caller supplies `onTick`. `onTick` fires once per actual tick, AFTER the step, strictly for
    // telemetry-dependent per-tick gameplay hooks (`PhysicsVehicleController` reading telemetry for
    // `onPhysicsTick`) — it must never itself advance the simulation. This keeps PhysicsWorldController
    // the one literal call site for `engine.step()`, with exactly one authoritative stepping path per
    // world (`advance()` for ordinary frames, `stepImmediate()` for settling — both call `step()` only
    // from within this class).
    return this.timestep.advance(
      clockElapsedMs,
      running,
      () => {
        engine.step(1)
        onTick?.()
      },
      simulationSpeed,
    )
  }

  tickFrame(
    clockElapsedMs: number,
    running: boolean,
    simulationSpeed: number,
    infiniteBoost: boolean,
    interpolate = false,
  ): number {
    if (!this.engine || !this.timestep) return 0
    this.isTickingNow = true
    try {
      const engine = this.engine
      const vehicles = this.vehicles.values()

      const boostJustEnabled = this.setInfiniteBoost(infiniteBoost)
      for (const vehicle of vehicles) vehicle.prepareFrame({ boostJustEnabled, clockElapsedMs })

      const ticksSimulated = this.timestep.advance(
        clockElapsedMs,
        running,
        () => {
          for (const vehicle of vehicles) vehicle.beforePhysicsTick()
          engine.step(1)
          for (const vehicle of vehicles) vehicle.captureTickTelemetry()

          if (this.ballEnabledConfig && !this.ballSuspended) this.captureBallTick(engine)
          this.carSurfaceImpactObserver?.(engine.getCarSurfaceImpacts?.() ?? [])
          // Deliberately two passes: every participant's gameplay callback runs against telemetry that
          // was captured for ALL participants this tick, and no respawn directive is applied until every
          // callback has had a chance to run — so one vehicle's in-tick teleport can never corrupt
          // another's same-tick telemetry read or callback evaluation.
          const directives = vehicles.map(
            (vehicle) => [vehicle, vehicle.runGameplayCallback()] as const,
          )
          for (const [vehicle, spec] of directives) if (spec) vehicle.applyRespawnDirective(spec)
        },
        simulationSpeed,
      )

      const interpolationAlpha =
        interpolate && running ? this.timestep.getInterpolationAlpha() : null
      for (const vehicle of vehicles) vehicle.synchronizeFrame(clockElapsedMs, interpolationAlpha)
      if (this.ballEnabledConfig && !this.ballSuspended)
        this.synchronizeBallFrame(clockElapsedMs, interpolationAlpha)

      return ticksSimulated
    } finally {
      this.isTickingNow = false
      // Safe boundary: every vehicle's lifecycle methods for this frame have already run, so the
      // registry can now be mutated freely without splicing a collection mid-iteration.
      this.processPendingRemovals()
    }
  }

  /**
   * World-owned settle-tick mechanism (replaces Dodge Direction's current direct `engine.step()`
   * bypass of `FixedTimestep`). Steps the same engine instance directly, the same number of times,
   * outside the render-frame cadence — still the world's one stepping authority, just invoked once at
   * a specific moment (vehicle spawn/respawn) instead of once per rendered frame. Deliberately takes
   * no `onTick` callback and never fires one: settling must not advance exercise timers, evaluate
   * scoring, detect checkpoints, or generate movement-audio events. A no-op before the world is ready.
   */
  stepImmediate(ticks: number): void {
    if (!this.engine) return
    const engine = this.engine

    const wasBallEnabled = this.ballEnabledConfig && engine.isBallEnabled()
    const restoreState = wasBallEnabled ? engine.getBallTelemetry() : null
    if (wasBallEnabled) engine.setBallEnabled(false)
    engine.boostPads?.setSuspended(true)
    try {
      for (let i = 0; i < ticks; i++) engine.step(1)
    } finally {
      engine.boostPads?.setSuspended(false)
    }
    if (restoreState) {
      engine.setBallEnabled(true) // resets to native default rest state (engine.ts's documented contract)
      engine.setBallState(restoreState) // ...then explicitly restored to its actual pre-settle state
      this.resetBallPresentationPoses({
        position: restoreState.position,
        orientation: restoreState.orientation,
      })
    }
  }

  /**
   * Re-syncs the accumulator/clock so the next `advance()` call simulates zero ticks of
   * already-elapsed time from before a reset/respawn/settle boundary, instead of replaying it —
   * mirrors every current driver's existing `timestep.reset(clockElapsedMs)` convention. Callers
   * (`PhysicsVehicleController`) call this immediately after `stepImmediate()` or any teleport, which
   * is what guarantees regular stepping and immediate stepping never interfere with one another: by
   * the time `advance()` is next called, the accumulator has no memory of the immediate-stepped ticks.
   */
  resetClock(clockElapsedMs: number): void {
    this.timestep?.reset(clockElapsedMs)
  }

  getAccumulatorSeconds(): number {
    return this.timestep?.getAccumulatorSeconds() ?? 0
  }

  /** Read-only accessor — see `FixedTimestep.getInterpolationAlpha()`'s own doc comment. Returns 0
   *  before the world is ready. Diagnostic/informational use; `tickFrame()` itself reads the SAME
   *  underlying value directly (not through this method) when `interpolate` is requested. */
  getInterpolationAlpha(): number {
    return this.timestep?.getInterpolationAlpha() ?? 0
  }
}
