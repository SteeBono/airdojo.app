import type { Vector3Tuple } from '@/engine/types'
import type { VehicleRuntime } from '@/vehicle/vehicleRuntime'

/** Minimal slice of `CarTelemetry` this module needs — avoids importing the full physics engine module. */
export interface RuntimeTelemetryInput {
  linearVelocity: Vector3Tuple
  isOnGround: boolean
  isSupersonic: boolean
  isFlipping: boolean
  hasJumped: boolean
  hasDoubleJumped: boolean
  hasFlipped: boolean
}

/** Minimal slice of `CarControlsInput` this module needs. */
export interface RuntimeControlsInput {
  steer: number
  throttle: number
  acceleratePressed?: boolean
  reversePressed?: boolean
}

/**
 * Resets a `SpatialVehicleRuntime` to its "no physics yet" idle shape — used by every driver while
 * the WASM engine/car hasn't finished its async spawn yet (confirmed identical across all three
 * drivers' pre-engine-ready branch).
 */
export function resetRuntimeToIdle(runtime: VehicleRuntime, respawnId: number): void {
  runtime.velocity.set(0, 0, 0)
  runtime.steering = 0
  runtime.isOnGround = false
  runtime.isSupersonic = false
  runtime.isBoosting = false
  runtime.isFlipping = false
  runtime.hasJumped = false
  runtime.hasDoubleJumped = false
  runtime.hasFlipped = false
  runtime.throttle = 0
  runtime.acceleratePressed = false
  runtime.reversePressed = false
  runtime.physicsReady = false
  runtime.respawnId = respawnId
}

export interface ApplyTelemetryOptions {
  /**
   * True while the driver is not actually advancing/applying this tick's controls for visual
   * purposes (Spatial/Native Course while `!running`/`!physicsRunning`; Dodge's own paused
   * early-return branch) — freezes velocity/steering/throttle to zero instead of reflecting
   * telemetry/controls, matching each driver's pre-extraction wheel-roll/steering-freeze behavior.
   */
  frozen: boolean
  /**
   * True on a tick where this driver just force-applied `setCarState` (a reset/respawn/teleport) —
   * suppresses jump/flip/boost-related fields from reading the forced state as a real rising edge,
   * and (when combined with `frozen: false`) zeroes `throttle` for this one tick only.
   */
  didTeleport: boolean
  /** Each driver computes its own boost-activation formula (differs in which gating flags it ANDs together) — passed through verbatim, never recomputed here. */
  isBoosting: boolean
  /** Source counter differs per driver (`respawnIdRef`/`resetIdRef`) — passed through verbatim. */
  respawnId: number
}

/**
 * Populates a `SpatialVehicleRuntime` from this tick's real telemetry/applied-controls — used by
 * every driver's "engine is ready" path. `physicsReady` is unconditionally `true` here, matching all
 * three drivers' confirmed behavior (it is only ever `false` via `resetRuntimeToIdle`, never reset by
 * this function based on `frozen`/`didTeleport`).
 */
export function applyTelemetryToRuntime(
  runtime: VehicleRuntime,
  telemetry: RuntimeTelemetryInput,
  controls: RuntimeControlsInput,
  options: ApplyTelemetryOptions,
): void {
  if (options.frozen) {
    runtime.velocity.set(0, 0, 0)
    runtime.steering = 0
    runtime.throttle = 0
  } else {
    runtime.velocity.set(...telemetry.linearVelocity)
    runtime.steering = controls.steer
    runtime.throttle = options.didTeleport ? 0 : controls.throttle
  }

  // Raw button metadata is independent of signed throttle. Legacy/scripted controls
  // may omit it; zero throttle alone must never imply simultaneous input.
  const active = !options.frozen && !options.didTeleport
  runtime.acceleratePressed = active && (controls.acceleratePressed ?? false)
  runtime.reversePressed = active && (controls.reversePressed ?? false)

  runtime.isOnGround = telemetry.isOnGround
  runtime.isSupersonic = !options.didTeleport && telemetry.isSupersonic
  runtime.isBoosting = options.isBoosting
  runtime.isFlipping = !options.didTeleport && telemetry.isFlipping
  runtime.hasJumped = !options.didTeleport && telemetry.hasJumped
  runtime.hasDoubleJumped = !options.didTeleport && telemetry.hasDoubleJumped
  runtime.hasFlipped = !options.didTeleport && telemetry.hasFlipped
  runtime.respawnId = options.respawnId
  runtime.physicsReady = true
}
