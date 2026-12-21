// Telemetry layout must match the native bridge exactly. Keep existing field offsets stable.
import type { RocketSimRigidBodyState } from './coordinates'
import type { RocketSimWorldHandle } from './rocketSimBridge'

export const TELEMETRY_FLOATS_PER_CAR = 30

export function readCarTelemetry(
  heapF32: Float32Array,
  ptr: number,
  carIndex: number,
): RocketSimRigidBodyState {
  const floatOffset = ptr / 4 + carIndex * TELEMETRY_FLOATS_PER_CAR
  const b = heapF32.subarray(floatOffset, floatOffset + TELEMETRY_FLOATS_PER_CAR)
  // Non-null assertions below are safe: `b` is always exactly
  // TELEMETRY_FLOATS_PER_CAR (30) long by construction, so indices 0-17 are
  // always in range — `noUncheckedIndexedAccess` doesn't know that for a
  // generic Float32Array (unlike a fixed-length tuple), hence the asserts.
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

export function readCarIsOnGround(heapF32: Float32Array, ptr: number, carIndex: number): boolean {
  const floatOffset = ptr / 4 + carIndex * TELEMETRY_FLOATS_PER_CAR + 18
  return heapF32[floatOffset] !== 0
}

export function readCarBoost(heapF32: Float32Array, ptr: number, carIndex: number): number {
  const floatOffset = ptr / 4 + carIndex * TELEMETRY_FLOATS_PER_CAR + 19
  return heapF32[floatOffset]!
}

export function readCarIsSupersonic(heapF32: Float32Array, ptr: number, carIndex: number): boolean {
  const floatOffset = ptr / 4 + carIndex * TELEMETRY_FLOATS_PER_CAR + 20
  return heapF32[floatOffset] !== 0
}

export function readCarWheelsWithContact(
  heapF32: Float32Array,
  ptr: number,
  carIndex: number,
): readonly [boolean, boolean, boolean, boolean] {
  const floatOffset = ptr / 4 + carIndex * TELEMETRY_FLOATS_PER_CAR + 21
  return [
    heapF32[floatOffset]! !== 0,
    heapF32[floatOffset + 1]! !== 0,
    heapF32[floatOffset + 2]! !== 0,
    heapF32[floatOffset + 3]! !== 0,
  ]
}

export interface CarJumpDodgeState {
  isJumping: boolean
  hasJumped: boolean
  isFlipping: boolean
  hasFlipped: boolean
  hasDoubleJumped: boolean
}

export function readCarJumpDodgeState(
  heapF32: Float32Array,
  ptr: number,
  carIndex: number,
): CarJumpDodgeState {
  const floatOffset = ptr / 4 + carIndex * TELEMETRY_FLOATS_PER_CAR + 25
  return {
    isJumping: heapF32[floatOffset]! !== 0,
    hasJumped: heapF32[floatOffset + 1]! !== 0,
    isFlipping: heapF32[floatOffset + 2]! !== 0,
    hasFlipped: heapF32[floatOffset + 3]! !== 0,
    hasDoubleJumped: heapF32[floatOffset + 4]! !== 0,
  }
}

/** Copy the current native car telemetry into caller-owned memory. The facade validates active IDs. */
export function copyCarSnapshot(
  { module, world }: RocketSimWorldHandle,
  carId: number,
  target: Float32Array,
): boolean {
  if (
    target.length !== TELEMETRY_FLOATS_PER_CAR ||
    !Number.isInteger(carId) ||
    carId < 0 ||
    world.getTelemetryFloatsPerCar() !== TELEMETRY_FLOATS_PER_CAR ||
    (world.getCarSlotCount && carId >= world.getCarSlotCount())
  )
    return false
  const offset = world.getTelemetryPtr() / 4 + carId * TELEMETRY_FLOATS_PER_CAR
  const heap = module.HEAPF32
  if (!Number.isInteger(offset) || offset < 0 || offset + target.length > heap.length) return false
  target.set(heap.subarray(offset, offset + target.length))
  return target.every(Number.isFinite)
}
