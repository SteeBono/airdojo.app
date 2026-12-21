import type { RocketSimRigidBodyState } from './coordinates'
import type { RocketSimWorldHandle } from './rocketSimBridge'

/**
 * Fixed ball telemetry layout written by the WASM bridge's `PhysicsWorld::Step()` and every
 * ball-state-mutating method (`setBallEnabled`, `setBallState`, `resetBall` — see
 * scripts/physics/bridge/bridge.cpp's `WriteBallTelemetry()`), 18 floats, in this exact order
 * (same field order/units as the first 18 floats of the per-car layout — telemetry.ts):
 *
 * ```
 * [0-2]   position (uu)
 * [3-5]   rotMat forward
 * [6-8]   rotMat right
 * [9-11]  rotMat up
 * [12-14] velocity (uu/s)
 * [15-17] angular velocity (rad/s)
 * ```
 *
 * Unconditionally all-zero whenever the ball is disabled — callers must gate on `isBallEnabled()`
 * before trusting a read (see engine.ts's `getBallTelemetry()`).
 *
 * Kept here as a single named constant so the JS-side layout and the C++-side layout can be
 * cross-checked at runtime (see engine.ts), mirroring `TELEMETRY_FLOATS_PER_CAR`'s own convention.
 */
export const BALL_TELEMETRY_FLOATS = 18

/**
 * Reads the ball's rigid-body state out of the shared WASM ball telemetry buffer.
 *
 * IMPORTANT: always pass a freshly-read `heapF32` (e.g. `module.HEAPF32`) taken immediately before
 * calling this — do not cache a `Float32Array` view across ticks (see `telemetry.ts`'s
 * `readCarTelemetry` for the identical `ALLOW_MEMORY_GROWTH` rationale this mirrors).
 *
 * `ptr` is the byte offset returned by `PhysicsWorld.getBallTelemetryPtr()`.
 */
export function readBallTelemetry(heapF32: Float32Array, ptr: number): RocketSimRigidBodyState {
  const floatOffset = ptr / 4
  const b = heapF32.subarray(floatOffset, floatOffset + BALL_TELEMETRY_FLOATS)
  // Non-null assertions below are safe: `b` is always exactly BALL_TELEMETRY_FLOATS long by
  // construction, so indices 0-17 are always in range — `noUncheckedIndexedAccess` doesn't know
  // that for a generic Float32Array (unlike a fixed-length tuple), hence the asserts.
  return {
    pos: { x: b[0]!, y: b[1]!, z: b[2]! },
    rotMat: {
      forward: { x: b[3]!, y: b[4]!, z: b[5]! },
      right: { x: b[6]!, y: b[7]!, z: b[8]! },
      up: { x: b[9]!, y: b[10]!, z: b[11]! },
    },
    vel: { x: b[12]!, y: b[13]!, z: b[14]! },
    angVel: { x: b[15]!, y: b[16]!, z: b[17]! },
  }
}

/** Copy the current native state into caller-owned memory without converting or stepping. */
export function copyBallSnapshot(
  { module, world }: RocketSimWorldHandle,
  target: Float32Array,
): boolean {
  if (
    target.length !== BALL_TELEMETRY_FLOATS ||
    !world.isBallEnabled?.() ||
    !world.getBallTelemetryPtr ||
    world.getBallTelemetryFloatCount?.() !== BALL_TELEMETRY_FLOATS
  )
    return false
  const offset = world.getBallTelemetryPtr() / 4
  const heap = module.HEAPF32
  if (!Number.isInteger(offset) || offset < 0 || offset + BALL_TELEMETRY_FLOATS > heap.length)
    return false
  target.set(heap.subarray(offset, offset + BALL_TELEMETRY_FLOATS))
  return target.every(Number.isFinite)
}
