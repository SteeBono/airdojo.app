// Physical telemetry is authoritative; render interpolation is presentation-only.
import { getBenchmarkProbe } from '@/diagnostics/benchmarkProbe'
import type { RefObject } from 'react'
import { Quaternion, Vector3, type Group } from 'three'
import type { Orientation, Vector3Tuple } from '@/engine/types'
import { ZERO_CAR_CONTROLS, type CarControlsInput, type CarTelemetry } from '@/physics/engine'
import type { VehicleRuntime } from '@/vehicle/vehicleRuntime'
import type { PhysicsWorldHandle } from './PhysicsWorld'
import type { WorldVehicleParticipant } from './PhysicsWorldController'
import { applyTelemetryToRuntime, resetRuntimeToIdle } from './runtimeSync'
import { createThrottledPublisher, type ThrottledPublisher } from './throttledPublish'
import { syncVehicleTransform } from './transformSync'
import { inputTelemetry } from '@/three/inputTelemetryRecorder'

/** Matches every current driver's HUD-publish cadence (~8Hz, spec's 5-10Hz range). */
export const DEFAULT_HUD_UPDATE_INTERVAL_MS = 120

export interface RespawnSpec {
  position: Vector3Tuple
  orientation: Orientation
  linearVelocity?: Vector3Tuple
  boostAmount?: number
}

interface PresentationPose {
  position: Vector3Tuple
  orientation: Orientation
}

export interface VehicleFrameOptions {
  /** Read live via `.current` at each relevant lifecycle call — never snapshotted once per frame, so a
   *  mid-frame change is always reflected the next time it's read. */
  controls: RefObject<CarControlsInput>
  runtime: VehicleRuntime
  vehicleRef: RefObject<Group | null> | undefined
  /** Mirrors every current driver's "frozen while paused" convention — see `04` §2.1/§5. Centralized
   *  world-stepping ownership (whether the arena advances at all) now belongs to
   *  `PhysicsWorldController.tickFrame()`'s own `running` argument; this copy is this vehicle's own
   *  display/freeze concern only (velocity/steering/throttle, audio pause). */
  running: boolean
  /** Per-car physics parameter (`setCarDodgeDeadzone`) — required, applied on change only. */
  dodgeDeadzone: number
  /** Bump this value (any monotonic counter) to request an in-place respawn; `respawnSpec` is the
   *  target applied when a change is detected. Unifies `resetRequestedRef`/`recoveryActionRef`. */
  respawnRequest: number
  respawnSpec: RespawnSpec
  /** Ticks to settle (step the world immediately, bypassing the accumulator) after a respawn this
   *  tick — Dodge Direction's drop-and-settle behavior, `04` §1.4. 0/undefined for every other mode.
   *  REJECTED explicitly (throws) if requested while `world.nativeCarCount > 1` — settling steps the
   *  whole shared arena, which would silently advance every other registered vehicle; multi-vehicle
   *  worlds get a plain in-place teleport instead. See `prepareFrame()`. */
  settleTicks?: number
  /** Fires once per ACTUAL physics tick (not per render frame) — the extension point tick-sensitive
   *  gameplay rules (Dodge Direction's dodge-tracking, Native Course's checkpoint/fall-recovery
   *  evaluation) attach to. Deliberately the only event-like hook here — no new vehicle-event queue, no
   *  `MovementEvents.ts` rewrite. Receives `controls` alongside `telemetry` — the applied controls for
   *  that tick, not re-derived.
   *
   *  May optionally return a `RespawnSpec`, applied immediately (synchronously, before the next tick in
   *  the same catch-up loop) rather than deferred to the next frame via `respawnRequest`. This is the
   *  one case `respawnRequest`/`respawnSpec` cannot express: Native Course's fall/checkpoint-triggered
   *  respawn must take effect inside the SAME catch-up loop that detected it — e.g. under a multi-tick
   *  catch-up (a slow frame), a car that falls on tick 2 of 3 must resume simulating from the respawned
   *  position on tick 3, not keep falling for the rest of the frame. Returning `undefined`/`void`
   *  (Dodge/Spatial's existing contract) is a pure no-op — zero behavior change for them. Unlike
   *  `respawnRequest`'s teleport, an in-tick respawn deliberately does NOT reset the world clock (no
   *  accumulator pile-up risk: it fires from strictly inside the accumulator's own catch-up loop, never
   *  from a paused/resumed frame boundary). */
  onPhysicsTick?: (telemetry: CarTelemetry, controls: CarControlsInput) => RespawnSpec | void
  /** Throttled to `hudUpdateIntervalMs` (~8Hz default) — NOT called every render frame. Force-published
   *  immediately on a respawnId change. */
  onFrame?: (runtime: VehicleRuntime, telemetry: CarTelemetry | null) => void
  hudUpdateIntervalMs?: number
}

export class PhysicsVehicleController implements WorldVehicleParticipant {
  private world: PhysicsWorldHandle | null = null
  private carId: number | null = null
  private registeredGeneration = -1
  private appliedDodgeDeadzone: number | null = null
  private lastConsumedRespawnRequest = 0
  private respawnIdCounter = 0
  private lastPublishedRespawnId = 0
  private readonly publisher: ThrottledPublisher = createThrottledPublisher()

  private frameOptions: VehicleFrameOptions | null = null

  private didTeleportThisFrame = false
  /** Captured once per actual physics tick by `captureTickTelemetry()`, consumed by
   *  `runGameplayCallback()` — kept as instance state (rather than a closure variable) because the two
   *  are now separate methods, called in separate passes over every registered vehicle. */
  private tickTelemetry: CarTelemetry | null = null

  private previousPresentationPose: PresentationPose | null = null
  private currentPresentationPose: PresentationPose | null = null
  /** Reused across frames to avoid allocating a `Vector3`/`Quaternion` on every interpolated
   *  `synchronizeFrame()` call — only their numeric components are ever written. */
  private readonly scratchPositionA = new Vector3()
  private readonly scratchPositionB = new Vector3()
  private readonly scratchQuatA = new Quaternion()
  private readonly scratchQuatB = new Quaternion()
  private readonly scratchQuatResult = new Quaternion()

  /** Collapses interpolation history to a single pose — called at every discontinuity (spawn/respawn)
   *  so `synchronizeFrame()` can never interpolate across a teleport: `lerp(pose, pose, anyAlpha)`
   *  trivially equals `pose`, regardless of what alpha happens to be mid-transition. */
  private resetPresentationPoses(pose: PresentationPose): void {
    this.previousPresentationPose = pose
    this.currentPresentationPose = pose
  }

  /** Null until `registerWithWorld()` succeeds. */
  getCarId(): number | null {
    return this.carId
  }

  /** Current mapped input, not a second poll of hardware. Respawn/settle frames use neutral input. */
  getPredictionControls(): CarControlsInput {
    return this.didTeleportThisFrame
      ? ZERO_CAR_CONTROLS
      : (this.frameOptions?.controls.current ?? ZERO_CAR_CONTROLS)
  }

  /** Increments on every spawn/respawn — the same convention every current driver's
   *  `respawnIdRef`/`resetIdRef` already uses, now centralized. */
  get respawnId(): number {
    return this.respawnIdCounter
  }

  /** True once this controller owns a car in the world's CURRENT generation. False if never
   *  registered, or if the world has since been recreated out from under it (a *new* generation).
   *  Deliberately checks generation only, not overall world readiness/disposal — after a world is
   *  disposed (not recreated), its generation is unchanged, so this can still report `true` even
   *  though the world no longer has a live engine. `tick()` is the method that's actually safe to
   *  call unconditionally; it additionally checks `world.getEngine()` is non-null before trusting
   *  this flag at all. Callers that need "is this genuinely safe to act on right now" should prefer
   *  `tick()`'s own guard over calling this method in isolation. */
  isRegisteredWith(world: PhysicsWorldHandle): boolean {
    return this.carId != null && this.registeredGeneration === world.generation
  }

  /**
   * Spawns this vehicle's car into `world` (which must already be ready) at `spawn`, optionally
   * settling it via `world.stepImmediate()` first (Dodge Direction's drop-and-settle). Records the
   * world's current `generation` — `isRegisteredWith()`/`tick()` use this to detect a world
   * recreation and refuse to act on a stale `carId` rather than silently reusing one that belongs to
   * a disposed arena. Returns `false` (and registers nothing) if the world isn't ready yet; the
   * caller (a React effect keyed on world readiness/generation) is expected to retry once it is.
   *
   * `vehicleId` is a caller-supplied, stable identifier for this logical vehicle slot (e.g. `'player'`,
   * or a distinct id per vehicle in a multi-vehicle scene) — see this file's top-of-file doc comment
   * and `hasNativeCarForVehicleId()`'s own doc comment for why this exists: React gives no way to tell
   * "the same controller instance re-registering under StrictMode" apart from "a brand new controller
   * instance mounted in place of a previous one" using instance identity alone, once the OLD instance is
   * gone. `vehicleId` is the explicit, caller-owned contract that makes that distinction possible.
   */
  registerWithWorld(
    world: PhysicsWorldHandle,
    spawn: RespawnSpec,
    vehicleId: string,
    settleTicks = 0,
  ): boolean {
    this.world = world

    // Idempotent per world generation — critical under React StrictMode's dev-only mount -> cleanup
    // -> mount double-invoke. Unlike `usePhysicsWorld`'s own async engine creation (naturally guarded
    // by its own generation check before the *async* completion is adopted), registering a vehicle
    // into an *already-ready* world is synchronous, so a double-invoked registration effect would
    // otherwise call `spawnCarOctane()` twice — and since no per-car removal exists (see this file's
    // top-of-file doc comment), the first car would leak as an orphaned, still-simulated body. This
    // check is sufficient because React preserves this controller's own state (created via `useRef`)
    // unchanged across the double-invoke — it is not a fresh instance the second time.
    if (this.carId != null && this.registeredGeneration === world.generation) {
      // Re-affirm registry membership even if a StrictMode cleanup's dispose() already logically
      // unregistered us in between — idempotent (VehicleRegistry is Set-based), and does NOT imply a
      // new native car: `recordNativeCarAllocation()` is never called from this branch.
      world.registerVehicle(this)
      return true
    }

    const engine = world.getEngine()
    if (!engine || !world.isReady) return false

    if (world.hasNativeCarForVehicleId(vehicleId)) {
      throw new Error(
        `PhysicsVehicleController.registerWithWorld(): vehicle id "${vehicleId}" already has a native ` +
          'car allocated in this world generation. A new controller instance cannot safely claim the ' +
          'same vehicle id while a live one still owns it — call ' +
          `world.removeVehicle("${vehicleId}") explicitly first if the intent is to replace it (see this ` +
          "file's top-of-file ownership-contract doc comment), otherwise this would silently leave the " +
          'previous car orphaned while spawning another. This is an unsupported dynamic remount; if ' +
          'this is genuinely a new, additional vehicle, give it its own distinct vehicleId.',
      )
    }

    // Reject settling (not spawning) once a second native car would share the arena — settling steps
    // the WHOLE arena immediately, which would silently advance every other already-registered
    // vehicle. Checked BEFORE spawning so a rejected request never leaves a half-registered car.
    if (settleTicks > 0 && world.nativeCarCount >= 1) {
      throw new Error(
        'PhysicsVehicleController.registerWithWorld(): settleTicks settling is not supported once ' +
          'more than one native car shares the arena (nativeCarCount >= 1 already) — register without ' +
          'settleTicks in multi-vehicle worlds instead of silently advancing every other vehicle.',
      )
    }

    this.carId = engine.spawnCarOctane()
    world.recordNativeCarAllocation(vehicleId, this.carId, this) // exactly once per genuine spawn — never from the early-return above
    this.registeredGeneration = world.generation
    this.appliedDodgeDeadzone = null
    world.registerVehicle(this)

    engine.setCarState(
      this.carId,
      {
        position: spawn.position,
        orientation: spawn.orientation,
        linearVelocity: spawn.linearVelocity ?? [0, 0, 0],
        angularVelocity: [0, 0, 0],
      },
      spawn.boostAmount ?? 100,
    )
    engine.setCarControls(this.carId, ZERO_CAR_CONTROLS)

    if (settleTicks > 0) world.stepImmediate(settleTicks)

    this.resetPresentationPoses({ position: spawn.position, orientation: spawn.orientation })
    this.respawnIdCounter += 1
    return true
  }

  dispose(): void {
    this.world?.unregisterVehicle(this)
  }

  notifyRemoved(): void {
    this.carId = null
    this.registeredGeneration = -1
    this.appliedDodgeDeadzone = null
    this.tickTelemetry = null
    this.previousPresentationPose = null
    this.currentPresentationPose = null
    this.didTeleportThisFrame = false
  }

  /** Stores this frame's render-fresh options for every subsequent lifecycle call this frame — called
   *  directly from `PhysicsVehicle`'s render body (not from an effect or `useFrame`), the same "always
   *  read the latest ref" pattern this codebase already uses elsewhere. */
  setFrameOptions(options: VehicleFrameOptions): void {
    this.frameOptions = options
  }

  private isReadyNow(): boolean {
    return (
      this.world != null &&
      this.carId != null &&
      this.registeredGeneration === this.world.generation &&
      this.world.getEngine() != null
    )
  }

  /** Once per render frame, before any physics ticks this frame — dodge deadzone, the infinite-boost
   *  refill-on-transition, and frame-level respawn-request processing. See `WorldVehicleParticipant`'s
   *  own doc comment for the full call order `PhysicsWorldController.tickFrame()` drives this with. */
  prepareFrame(frame: { boostJustEnabled: boolean; clockElapsedMs: number }): void {
    this.didTeleportThisFrame = false
    this.tickTelemetry = null
    if (!this.isReadyNow() || !this.frameOptions) return
    const world = this.world!
    const engine = world.getEngine()!
    const carId = this.carId!
    const options = this.frameOptions

    if (this.appliedDodgeDeadzone !== options.dodgeDeadzone) {
      engine.setCarDodgeDeadzone(carId, options.dodgeDeadzone)
      this.appliedDodgeDeadzone = options.dodgeDeadzone
    }

    // Refilling the tank on enable is this vehicle's own responsibility (the world has no
    // telemetry/carId to do it itself) — `tickFrame()` tells every registered vehicle about the SAME
    // transition, so every one of them refills, not just whichever vehicle happens to run first.
    if (frame.boostJustEnabled) {
      const t = engine.getCarTelemetry(carId)
      if (t.boost < 100) {
        engine.setCarState(
          carId,
          {
            position: t.position,
            orientation: t.orientation,
            linearVelocity: t.linearVelocity,
            angularVelocity: t.angularVelocity,
          },
          100,
        )
      }
    }

    if (options.respawnRequest !== this.lastConsumedRespawnRequest) {
      this.lastConsumedRespawnRequest = options.respawnRequest
      const multiVehicle = world.nativeCarCount > 1

      if (options.settleTicks && multiVehicle) {
        throw new Error(
          'PhysicsVehicleController: a respawn requested settleTicks while more than one native car ' +
            'shares this arena (nativeCarCount > 1) — rejected explicitly rather than silently ' +
            'stepping the whole arena and advancing every other registered vehicle.',
        )
      }

      const spawn = options.respawnSpec
      engine.setCarState(
        carId,
        {
          position: spawn.position,
          orientation: spawn.orientation,
          linearVelocity: spawn.linearVelocity ?? [0, 0, 0],
          angularVelocity: [0, 0, 0],
        },
        spawn.boostAmount ?? 100,
      )
      engine.setCarControls(carId, ZERO_CAR_CONTROLS)
      // Single-vehicle worlds only: settling steps this one shared arena immediately, outside the
      // accumulator, so `resetClock()` re-syncs the clock to match (see `PhysicsWorldController
      // .resetClock()`'s own doc comment). Multi-vehicle worlds skip both: no settle happened, and
      // resetClock() would resync the ONE SHARED clock based on a single vehicle's respawn, corrupting
      // every other registered vehicle's catch-up — see this class's module-level architectural note.
      if (!multiVehicle) {
        if (options.settleTicks) world.stepImmediate(options.settleTicks)
        world.resetClock(frame.clockElapsedMs)
      }
      this.resetPresentationPoses({ position: spawn.position, orientation: spawn.orientation })
      this.respawnIdCounter += 1
      this.didTeleportThisFrame = true
    }
  }

  beforePhysicsTick(): void {
    if (!this.isReadyNow() || !this.frameOptions) return
    const engine = this.world!.getEngine()!
    const controls = this.didTeleportThisFrame
      ? ZERO_CAR_CONTROLS
      : this.frameOptions.controls.current
    engine.setCarControls(this.carId!, controls)
  }

  captureTickTelemetry(): void {
    if (!this.isReadyNow()) return
    const telemetry = this.world!.getEngine()!.getCarTelemetry(this.carId!)
    this.tickTelemetry = telemetry
    const sample = getBenchmarkProbe()?.onCarTick
    if (sample && this.frameOptions) {
      const controls = this.didTeleportThisFrame
        ? ZERO_CAR_CONTROLS
        : this.frameOptions.controls.current
      sample({
        position: telemetry.position,
        velocity: telemetry.linearVelocity,
        onGround: telemetry.isOnGround,
        throttle: controls.throttle,
        boost: controls.boost,
        jump: controls.jump,
        steer: controls.steer,
      })
    }
    if (inputTelemetry.running && this.frameOptions) {
      const requested = this.frameOptions.controls.current
      inputTelemetry.captureTick(
        requested,
        this.didTeleportThisFrame ? ZERO_CAR_CONTROLS : requested,
        telemetry,
        this.respawnId,
        this.carId!,
        this.world!.generation,
      )
    }
    this.previousPresentationPose = this.currentPresentationPose
    this.currentPresentationPose = {
      position: telemetry.position,
      orientation: telemetry.orientation,
    }
  }

  /** Once per ACTUAL physics tick, after every registered vehicle has captured its own telemetry for
   *  that tick — runs this vehicle's `onPhysicsTick` gameplay hook against its own already-captured
   *  telemetry; may return a `RespawnSpec` requesting an immediate in-tick teleport. */
  runGameplayCallback(): RespawnSpec | void {
    if (!this.isReadyNow() || !this.tickTelemetry || !this.frameOptions) return
    return this.frameOptions.onPhysicsTick?.(this.tickTelemetry, this.frameOptions.controls.current)
  }

  applyRespawnDirective(spec: RespawnSpec): void {
    if (!this.isReadyNow()) return
    const engine = this.world!.getEngine()!
    const carId = this.carId!
    engine.setCarState(
      carId,
      {
        position: spec.position,
        orientation: spec.orientation,
        linearVelocity: spec.linearVelocity ?? [0, 0, 0],
        angularVelocity: [0, 0, 0],
      },
      spec.boostAmount ?? 100,
    )
    engine.setCarControls(carId, ZERO_CAR_CONTROLS)
    this.resetPresentationPoses({ position: spec.position, orientation: spec.orientation })
    this.respawnIdCounter += 1
    this.didTeleportThisFrame = true
  }

  synchronizeFrame(clockElapsedMs: number, interpolationAlpha: number | null): void {
    if (!this.frameOptions) return
    const { runtime, hudUpdateIntervalMs, vehicleRef } = this.frameOptions

    if (!this.isReadyNow()) {
      resetRuntimeToIdle(runtime, this.respawnIdCounter)
      this.publishIfDue(clockElapsedMs, runtime, null, hudUpdateIntervalMs)
      return
    }

    const engine = this.world!.getEngine()!
    const carId = this.carId!
    const telemetry = engine.getCarTelemetry(carId)
    const controls = this.frameOptions.controls.current
    const isBoosting =
      this.frameOptions.running &&
      !this.didTeleportThisFrame &&
      Boolean(controls.boost) &&
      telemetry.boost > 0

    const usedInterpolation =
      interpolationAlpha != null &&
      this.previousPresentationPose != null &&
      this.currentPresentationPose != null &&
      vehicleRef?.current != null
    if (
      interpolationAlpha != null &&
      this.previousPresentationPose &&
      this.currentPresentationPose &&
      vehicleRef?.current
    ) {
      const vehicle = vehicleRef.current
      const previous = this.previousPresentationPose
      const current = this.currentPresentationPose
      this.scratchPositionA.set(previous.position[0], previous.position[1], previous.position[2])
      this.scratchPositionB.set(current.position[0], current.position[1], current.position[2])
      this.scratchPositionA.lerp(this.scratchPositionB, interpolationAlpha)
      this.scratchQuatA.set(
        previous.orientation.quaternion[0],
        previous.orientation.quaternion[1],
        previous.orientation.quaternion[2],
        previous.orientation.quaternion[3],
      )
      this.scratchQuatB.set(
        current.orientation.quaternion[0],
        current.orientation.quaternion[1],
        current.orientation.quaternion[2],
        current.orientation.quaternion[3],
      )
      this.scratchQuatResult.slerpQuaternions(
        this.scratchQuatA,
        this.scratchQuatB,
        interpolationAlpha,
      )
      vehicle.position.copy(this.scratchPositionA)
      vehicle.quaternion.copy(this.scratchQuatResult)
    } else {
      syncVehicleTransform(vehicleRef, telemetry)
    }

    applyTelemetryToRuntime(runtime, telemetry, controls, {
      frozen: !this.frameOptions.running,
      didTeleport: this.didTeleportThisFrame,
      isBoosting,
      respawnId: this.respawnIdCounter,
    })

    if (inputTelemetry.running)
      inputTelemetry.capturePresentation(
        controls,
        telemetry,
        this.respawnId,
        carId,
        this.world!.generation,
        usedInterpolation ? interpolationAlpha : null,
      )
    this.publishIfDue(clockElapsedMs, runtime, telemetry, hudUpdateIntervalMs)
  }

  private publishIfDue(
    clockElapsedMs: number,
    runtime: VehicleRuntime,
    telemetry: CarTelemetry | null,
    hudUpdateIntervalMs: number | undefined,
  ): void {
    const forceImmediate = this.respawnIdCounter !== this.lastPublishedRespawnId
    const due = this.publisher.shouldPublish(
      clockElapsedMs,
      hudUpdateIntervalMs ?? DEFAULT_HUD_UPDATE_INTERVAL_MS,
      forceImmediate,
    )
    if (due) {
      this.lastPublishedRespawnId = this.respawnIdCounter
      this.frameOptions?.onFrame?.(runtime, telemetry)
    }
  }
}
