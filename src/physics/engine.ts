// Expose the native bridge through a typed facade using scene-space transforms.
import { getBenchmarkProbe } from '@/diagnostics/benchmarkProbe'
import { registerArenaCollision } from './arenaCollision'
export { ARENA_WORLD_BOUNDS } from './arenaCollision'
import type { NativeMapDefinitionV1 } from '@/maps/types'
import {
  rocketSimStateToThree,
  threeStateToRocketSim,
  UU_TO_SCENE,
  type AirDojoRigidBodyState,
} from './coordinates'
import { createBoostPadEngine, type BoostPadEngine } from './boostPads'
export { STANDARD_BOOST_PADS, ensureStandardBoostPads, isBoostPadActiveInMask } from './boostPads'
import { BALL_TELEMETRY_FLOATS, copyBallSnapshot, readBallTelemetry } from './ballTelemetry'
import { readBallImpacts, type NativeBallImpact } from './ballImpactTelemetry'
import { readCarSurfaceImpacts, type NativeCarSurfaceImpact } from './carSurfaceImpactTelemetry'
import { registerNativeMapGeometry, type NativeMapGeometryHandle } from './nativeMapGeometry'
import {
  createPhysicsWorld,
  type PhysicsWorldBounds,
  type RocketSimWorldHandle,
} from './rocketSimBridge'
import {
  copyCarSnapshot,
  readCarBoost,
  readCarIsOnGround,
  readCarIsSupersonic,
  readCarJumpDodgeState,
  readCarTelemetry,
  readCarWheelsWithContact,
  TELEMETRY_FLOATS_PER_CAR,
  type CarJumpDodgeState,
} from './telemetry'

export function createOnceWarner(): (key: string, message: string) => void {
  const warned = new Set<string>()
  return (key, message) => {
    if (warned.has(key)) return
    warned.add(key)
    console.warn(message)
  }
}

const warnOnce = createOnceWarner()

export type { PhysicsWorldBounds }

export interface CarControlsInput {
  /** [-1, 1] */
  throttle: number
  /** Optional raw input metadata for audio; never forwarded to RocketSim. */
  acceleratePressed?: boolean
  reversePressed?: boolean
  /** [-1, 1] */
  steer: number
  /** [-1, 1] */
  pitch: number
  /** [-1, 1] */
  yaw: number
  /** [-1, 1] */
  roll: number
  jump: boolean
  boost: boolean
  handbrake: boolean
}

export const ZERO_CAR_CONTROLS: CarControlsInput = {
  throttle: 0,
  steer: 0,
  pitch: 0,
  yaw: 0,
  roll: 0,
  jump: false,
  boost: false,
  handbrake: false,
}

export interface CarTelemetry extends AirDojoRigidBodyState, CarJumpDodgeState {
  isOnGround: boolean
  /** Boost amount, from 0 to 100. */
  boost: number
  isSupersonic: boolean
  /** Per-wheel ground contact, front wheels first. */
  wheelsWithContact: readonly [boolean, boolean, boolean, boolean]
}

export type BallTelemetry = AirDojoRigidBodyState

export interface PhysicsEngine {
  /** Undefined for legacy WASM binaries; no JS pickup simulation fallback. */
  boostPads?: BoostPadEngine
  /** Spawns an Octane car over the engine's floor; returns a car id for the other methods. */
  spawnCarOctane(): number

  removeCar(carId: number): boolean

  getCarSlotCount(): number

  getActiveCarCount(): number
  setCarControls(carId: number, controls: CarControlsInput): void

  setCarDodgeDeadzone(carId: number, value: number): void
  /** Enables unlimited boost without modifying the vehicle's rigid-body state. */
  setInfiniteBoost(enabled: boolean): void

  setCarState(carId: number, state: AirDojoRigidBodyState, boost?: number): void

  step(ticks?: number): void

  getCarTelemetry(carId: number): CarTelemetry
  /** Read-only native telemetry seed; optional for legacy/test engines. */
  copyCarSnapshot?(carId: number, target: Float32Array): boolean
  /** Full CarState copy into an isolated native destination when the bridge supports it. */
  copyCarStateTo?(carId: number, destination: RocketSimWorldHandle, destinationId: number): boolean

  loadNativeMapGeometry(map: NativeMapDefinitionV1): NativeMapGeometryHandle
  /** Optional for existing test doubles; implemented by every real engine. */
  loadArenaGeometry?(): void

  /**
   * Toggles ball participation. Disabling fully removes the ball's rigid body from the live
   * physics world (not a collision-filter flag — see `Arena::SetBallEnabled`'s native implementation
   * comment for why), guaranteeing zero vehicle interaction regardless of relative position.
   * Idempotent. Re-enabling always resets the ball to its native default rest state first. No-ops
   * with a one-time console warning if the loaded WASM binary predates ball support.
   */
  setBallEnabled(enabled: boolean): void
  /** Returns `false` (the safe default — "no ball" is never wrong to assume) with a one-time
   *  console warning if the loaded WASM binary predates ball support. */
  isBallEnabled(): boolean
  /**
   * Reads the ball's current rigid-body state. Throws if the ball is not currently enabled —
   * mirrors `getCarTelemetry()`'s "caller must check readiness first" contract exactly: this is a
   * guard against a caller-side bug (reading state no one should be reading yet), not a
   * feature-detection path. Gate on `isBallEnabled()` before calling.
   */
  getBallTelemetry(): BallTelemetry
  /** Optional raw native snapshot for isolated prediction; never advances the live world. */
  copyBallSnapshot?(target: Float32Array): boolean
  /** Optional, read-only native event channel. Values remain in RocketSim Z-up UU. */
  setBallImpactCapture?(enabled: boolean): void
  getBallImpacts?(): NativeBallImpact[]
  setCarSurfaceImpactCapture?(enabled: boolean): void
  getCarSurfaceImpacts?(): NativeCarSurfaceImpact[]
  /**
   * Overwrites the ball's position/orientation/velocity/angular-velocity directly. Explicit no-op
   * (with a one-time console warning only if the WASM binary predates ball support — NOT warned
   * every call when merely disabled, matching `setCarState`'s own silent-no-op-when-invalid
   * precedent) while the ball is disabled; call this AFTER `setBallEnabled(true)` for a specific
   * state immediately upon activation. Immediately reflected in `getBallTelemetry()` — no extra
   * `step()` required.
   */
  setBallState(state: AirDojoRigidBodyState): void
  /** Resets the ball to RocketSim's native default rest state. Same disabled-is-a-no-op rule as
   *  `setBallState`. */
  resetBall(): void
  /** Native physical radius, in scene units (already converted — see `coordinates.ts`'s
   *  `UU_TO_SCENE`). Returns `0` (not a plausible real radius, so an unambiguous "unsupported"
   *  sentinel) with a one-time console warning if the loaded WASM binary predates ball support. */
  getBallRadius(): number

  /** Frees the underlying WASM-side world. Must be called when a physics-driven page unmounts. */
  dispose(): void
}

export async function createPhysicsEngine(
  tickRate = 120,
  worldBounds?: PhysicsWorldBounds,
): Promise<PhysicsEngine> {
  if (!Number.isFinite(tickRate) || tickRate < 15 || tickRate > 120) {
    throw new Error(
      `tickRate must be in [15, 120] (RocketSim's own supported range), got ${tickRate}`,
    )
  }

  const handle: RocketSimWorldHandle = await createPhysicsWorld(tickRate, worldBounds)
  const { module, world } = handle

  let boostPads: BoostPadEngine | undefined
  try {
    // Defensive cross-check: the telemetry buffer layout is a fragile contract
    // between two independently-built artifacts (the C++ bridge and this TS
    // module). If a future WASM rebuild changes the per-car float count
    // without updating TELEMETRY_FLOATS_PER_CAR here, fail loudly immediately
    // rather than silently reading garbage out of the buffer.
    const actualFloatsPerCar = world.getTelemetryFloatsPerCar()
    if (actualFloatsPerCar !== TELEMETRY_FLOATS_PER_CAR) {
      throw new Error(
        `Telemetry layout mismatch: WASM module reports ${actualFloatsPerCar} floats/car, ` +
          `TypeScript expects ${TELEMETRY_FLOATS_PER_CAR} (telemetry.ts). Rebuild one side to match the other.`,
      )
    }

    if (typeof world.getBallTelemetryFloatCount === 'function') {
      const actualBallFloats = world.getBallTelemetryFloatCount()
      if (actualBallFloats !== BALL_TELEMETRY_FLOATS) {
        throw new Error(
          `Ball telemetry layout mismatch: WASM module reports ${actualBallFloats} floats, ` +
            `TypeScript expects ${BALL_TELEMETRY_FLOATS} (ballTelemetry.ts). Rebuild one side to match the other.`,
        )
      }
    }
    boostPads = createBoostPadEngine(world)
  } catch (error) {
    // The native world has already been allocated. Do not leak it if validation fails.
    world.delete()
    throw error
  }

  const activeCarIds = new Set<number>()
  let disposed = false

  return {
    boostPads,
    spawnCarOctane() {
      const carId = world.spawnCarOctane()
      activeCarIds.add(carId)
      return carId
    },
    removeCar(carId) {
      if (typeof world.removeCar !== 'function') {
        warnOnce(
          'removeCar',
          'removeCar: loaded WASM binary predates vehicle removal support — rebuild via ' +
            'scripts/physics/build-wasm.sh. The vehicle was NOT removed.',
        )
        return false
      }
      const removed = world.removeCar(carId)
      if (removed) activeCarIds.delete(carId)
      return removed
    },
    getCarSlotCount() {
      if (typeof world.getCarSlotCount !== 'function') {
        warnOnce(
          'getCarSlotCount',
          'getCarSlotCount: loaded WASM binary predates this method — rebuild via ' +
            'scripts/physics/build-wasm.sh.',
        )
        return -1
      }
      return world.getCarSlotCount()
    },
    getActiveCarCount() {
      if (typeof world.getActiveCarCount !== 'function') {
        warnOnce(
          'getActiveCarCount',
          'getActiveCarCount: loaded WASM binary predates this method — rebuild via ' +
            'scripts/physics/build-wasm.sh.',
        )
        return -1
      }
      return world.getActiveCarCount()
    },
    setCarControls(carId, controls) {
      world.setCarControls(
        carId,
        controls.throttle,
        controls.steer,
        controls.pitch,
        controls.yaw,
        controls.roll,
        controls.jump,
        controls.boost,
        controls.handbrake,
      )
    },
    setCarState(carId, state, boost = 0) {
      const rsState = threeStateToRocketSim(state)
      world.setCarState(
        carId,
        rsState.pos.x,
        rsState.pos.y,
        rsState.pos.z,
        rsState.rotMat.forward.x,
        rsState.rotMat.forward.y,
        rsState.rotMat.forward.z,
        rsState.rotMat.right.x,
        rsState.rotMat.right.y,
        rsState.rotMat.right.z,
        rsState.rotMat.up.x,
        rsState.rotMat.up.y,
        rsState.rotMat.up.z,
        rsState.vel.x,
        rsState.vel.y,
        rsState.vel.z,
        rsState.angVel.x,
        rsState.angVel.y,
        rsState.angVel.z,
        boost,
      )
    },
    step(ticks = 1) {
      const sample = getBenchmarkProbe()?.onNativeStep
      const started = sample ? performance.now() : 0
      world.step(ticks)
      sample?.(performance.now() - started, ticks)
    },
    setCarDodgeDeadzone(carId, value) {
      if (typeof world.setCarDodgeDeadzone !== 'function') {
        warnOnce(
          'setCarDodgeDeadzone',
          'setCarDodgeDeadzone: loaded WASM binary predates this method — rebuild via ' +
            'scripts/physics/build-wasm.sh. Dodge Deadzone setting has no effect until then.',
        )
        return
      }
      world.setCarDodgeDeadzone(carId, value)
    },
    setInfiniteBoost(enabled) {
      world.setInfiniteBoost(enabled)
    },
    copyCarSnapshot(carId, target) {
      return !disposed && activeCarIds.has(carId) && copyCarSnapshot(handle, carId, target)
    },
    copyCarStateTo(carId, destination, destinationId) {
      if (
        disposed ||
        !activeCarIds.has(carId) ||
        destination.module !== module ||
        destination.world === world ||
        !destination.world.copyCarStateFrom
      )
        return false
      return destination.world.copyCarStateFrom(world, carId, destinationId)
    },
    getCarTelemetry(carId) {
      if (!activeCarIds.has(carId)) {
        throw new Error(
          `getCarTelemetry(${carId}): no active car with this id — it was never spawned, has already ` +
            'been removed, or is otherwise invalid. There is no native bounds check on this path ' +
            '(telemetry reads go straight at WASM linear memory), so this is a TypeScript-side-only ' +
            'guard. This indicates a caller bug: every production caller gates telemetry reads behind ' +
            'its own "is this vehicle currently registered and ready" check first.',
        )
      }
      // Re-fetch getTelemetryPtr() and module.HEAPF32 fresh on every call —
      // see telemetry.ts's note on ALLOW_MEMORY_GROWTH detaching stale views.
      const ptr = world.getTelemetryPtr()
      const rsState = readCarTelemetry(module.HEAPF32, ptr, carId)
      const isOnGround = readCarIsOnGround(module.HEAPF32, ptr, carId)
      const boost = readCarBoost(module.HEAPF32, ptr, carId)
      const isSupersonic = readCarIsSupersonic(module.HEAPF32, ptr, carId)
      const wheelsWithContact = readCarWheelsWithContact(module.HEAPF32, ptr, carId)
      const jumpDodgeState = readCarJumpDodgeState(module.HEAPF32, ptr, carId)
      return {
        ...rocketSimStateToThree(rsState),
        isOnGround,
        boost,
        isSupersonic,
        wheelsWithContact,
        ...jumpDodgeState,
      }
    },
    loadArenaGeometry() {
      registerArenaCollision(module, world)
    },
    loadNativeMapGeometry(map) {
      return registerNativeMapGeometry(module, world, map)
    },
    setBallEnabled(enabled) {
      if (typeof world.setBallEnabled !== 'function') {
        warnOnce(
          'setBallEnabled',
          'setBallEnabled: loaded WASM binary predates ball support — rebuild via ' +
            'scripts/physics/build-wasm.sh. Ball participation remains unavailable.',
        )
        return
      }
      world.setBallEnabled(enabled)
    },
    isBallEnabled() {
      if (typeof world.isBallEnabled !== 'function') {
        warnOnce(
          'isBallEnabled',
          'isBallEnabled: loaded WASM binary predates ball support — rebuild via ' +
            'scripts/physics/build-wasm.sh.',
        )
        return false
      }
      return world.isBallEnabled()
    },
    setBallImpactCapture(enabled) {
      if (
        !world.setBallImpactCapture ||
        !world.getBallImpactPtr ||
        !world.getBallImpactCount ||
        !world.getBallImpactStride
      ) {
        if (enabled)
          warnOnce(
            'ballImpacts',
            'Ball impact effects require the updated WASM bridge. Rebuild via scripts/physics/build-wasm.sh.',
          )
        return
      }
      world.setBallImpactCapture(enabled)
    },
    getBallImpacts() {
      if (!world.getBallImpactPtr || !world.getBallImpactCount || !world.getBallImpactStride)
        return []
      const count = world.getBallImpactCount()
      if (!count) return []
      const ptr = world.getBallImpactPtr(),
        stride = world.getBallImpactStride()
      return readBallImpacts(module.HEAPF32, ptr, count, stride)
    },
    setCarSurfaceImpactCapture(enabled) {
      if (
        !world.setCarSurfaceImpactCapture ||
        !world.getCarSurfaceImpactPtr ||
        !world.getCarSurfaceImpactCount ||
        !world.getCarSurfaceImpactStride
      ) {
        if (enabled)
          warnOnce(
            'carSurfaceImpacts',
            'Car surface impact effects require the updated WASM bridge.',
          )
        return
      }
      world.setCarSurfaceImpactCapture(enabled)
    },
    getCarSurfaceImpacts() {
      if (
        !world.getCarSurfaceImpactPtr ||
        !world.getCarSurfaceImpactCount ||
        !world.getCarSurfaceImpactStride
      )
        return []
      const count = world.getCarSurfaceImpactCount()
      if (!count) return []
      return readCarSurfaceImpacts(
        module.HEAPF32,
        world.getCarSurfaceImpactPtr(),
        count,
        world.getCarSurfaceImpactStride(),
      )
    },
    copyBallSnapshot(target) {
      return !disposed && copyBallSnapshot(handle, target)
    },
    getBallTelemetry() {
      if (typeof world.getBallTelemetryPtr !== 'function' || !world.isBallEnabled?.()) {
        throw new Error(
          'getBallTelemetry(): the ball is not currently enabled (or the loaded WASM binary ' +
            'predates ball support) — there is no active ball state to read. Gate on ' +
            'isBallEnabled() before calling, exactly as getCarTelemetry() requires an active carId.',
        )
      }
      // Re-fetch getBallTelemetryPtr() and module.HEAPF32 fresh on every call — same
      // ALLOW_MEMORY_GROWTH rationale as getCarTelemetry().
      const ptr = world.getBallTelemetryPtr()
      const rsState = readBallTelemetry(module.HEAPF32, ptr)
      return rocketSimStateToThree(rsState)
    },
    setBallState(state) {
      if (typeof world.setBallState !== 'function') {
        warnOnce(
          'setBallState',
          'setBallState: loaded WASM binary predates ball support — rebuild via ' +
            'scripts/physics/build-wasm.sh. The ball was NOT moved.',
        )
        return
      }
      const rsState = threeStateToRocketSim(state)
      world.setBallState(
        rsState.pos.x,
        rsState.pos.y,
        rsState.pos.z,
        rsState.rotMat.forward.x,
        rsState.rotMat.forward.y,
        rsState.rotMat.forward.z,
        rsState.rotMat.right.x,
        rsState.rotMat.right.y,
        rsState.rotMat.right.z,
        rsState.rotMat.up.x,
        rsState.rotMat.up.y,
        rsState.rotMat.up.z,
        rsState.vel.x,
        rsState.vel.y,
        rsState.vel.z,
        rsState.angVel.x,
        rsState.angVel.y,
        rsState.angVel.z,
      )
    },
    resetBall() {
      if (typeof world.resetBall !== 'function') {
        warnOnce(
          'resetBall',
          'resetBall: loaded WASM binary predates ball support — rebuild via ' +
            'scripts/physics/build-wasm.sh. The ball was NOT reset.',
        )
        return
      }
      world.resetBall()
    },
    getBallRadius() {
      if (typeof world.getBallRadius !== 'function') {
        warnOnce(
          'getBallRadius',
          'getBallRadius: loaded WASM binary predates ball support — rebuild via ' +
            'scripts/physics/build-wasm.sh.',
        )
        return 0
      }
      return world.getBallRadius() * UU_TO_SCENE
    },
    dispose() {
      if (disposed) return
      disposed = true
      activeCarIds.clear()
      world.delete()
    },
  }
}
