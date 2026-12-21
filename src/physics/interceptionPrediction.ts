import { predictionPoints } from './predictionSampling'
import { seedPredictionBall } from './ballPrediction'
import { ARENA_WORLD_BOUNDS, registerArenaCollision } from './arenaCollision'
import { BALL_IMPACT_STRIDE, readBallImpacts, type NativeBallImpact } from './ballImpactTelemetry'
import { BALL_TELEMETRY_FLOATS } from './ballTelemetry'
import type { CarControlsInput } from './engine'
import {
  createPhysicsWorld,
  createPhysicsWorldInModule,
  type RocketSimWorldHandle,
} from './rocketSimBridge'
import { goalCrossing, type ShotForecast } from './shotPrediction'
import { TELEMETRY_FLOATS_PER_CAR } from './telemetry'
import {
  seedPredictionCar,
  type PredictionOptions,
  VEHICLE_PREDICTION_SECONDS,
  VEHICLE_PREDICTION_MAX_SLOTS,
  VEHICLE_PREDICTION_POINTS,
  VEHICLE_PREDICTION_STRIDE,
  VEHICLE_PREDICTION_TICK_RATE,
} from './vehiclePrediction'

export interface InterceptionOptions extends PredictionOptions {
  predictShot?: boolean
}

export interface InterceptionResult {
  shot: ShotForecast | null
  contact: NativeBallImpact | null
  contactSeconds: number | null
  /** Index of first sampled ball center after contact. */
  firstPostContactSample: number
  /** Sampled sphere-to-oriented-hitbox clearance, in native UU. */
  closestGapUU: number
}

export const INTERCEPTION_POINTS = VEHICLE_PREDICTION_POINTS
export const INTERCEPTION_INTERVAL_MS = 125

/** The Octane physics chassis, not the visual model or center-to-center distance. */
export function ballChassisGapUU(
  heap: Float32Array,
  car: number,
  ball: number,
  radius: number,
): number {
  const x = heap[ball]! - heap[car]!
  const y = heap[ball + 1]! - heap[car + 1]!
  const z = heap[ball + 2]! - heap[car + 2]!
  const distance = (axis: number, offset: number, half: number) =>
    Math.max(
      0,
      Math.abs(
        x * heap[car + axis]! + y * heap[car + axis + 1]! + z * heap[car + axis + 2]! - offset,
      ) - half,
    )
  return Math.max(
    0,
    Math.hypot(
      distance(3, 13.8757, 120.507 / 2),
      distance(6, 0, 86.6994 / 2),
      distance(9, 20.755, 38.6591 / 2),
    ) - radius,
  )
}

function initialize(handle: RocketSimWorldHandle) {
  const { world, module } = handle
  try {
    if (
      !world.removeCar ||
      !world.getCarSlotCount ||
      !world.setCarDodgeDeadzone ||
      !world.setBallEnabled ||
      !world.setBallState ||
      !world.getBallTelemetryPtr ||
      !world.getBallRadius ||
      !world.setBallImpactCapture ||
      !world.getBallImpactPtr ||
      !world.getBallImpactCount ||
      world.getBallImpactStride?.() !== BALL_IMPACT_STRIDE ||
      world.getBallTelemetryFloatCount?.() !== BALL_TELEMETRY_FLOATS ||
      world.getTelemetryFloatsPerCar() !== TELEMETRY_FLOATS_PER_CAR
    )
      throw new Error('Interception prediction requires car-aware ball impact telemetry')
    world.setBallEnabled(true)
    registerArenaCollision(module, world)
    world.setBallImpactCapture(true)
    world.setBallContactCapture?.(true)
    return handle
  } catch (error) {
    world.delete()
    throw error
  }
}

/** Coupled forecast in an isolated arena; neither live body is stepped or modified. */
export class InterceptionPrediction {
  private handle: RocketSimWorldHandle | null

  private constructor(handle: RocketSimWorldHandle) {
    this.handle = handle
  }

  static async create() {
    return new InterceptionPrediction(
      initialize(await createPhysicsWorld(VEHICLE_PREDICTION_TICK_RATE, ARENA_WORLD_BOUNDS)),
    )
  }

  get fullState() {
    return Boolean(this.handle?.world.copyCarStateFrom)
  }
  get gentleContacts() {
    return Boolean(this.handle?.world.setBallContactCapture)
  }
  get slotCount() {
    return this.handle?.world.getCarSlotCount?.() ?? 0
  }

  private prepare() {
    const handle = this.handle
    if (!handle) throw new Error('Interception prediction has been disposed')
    if (handle.world.getCarSlotCount!() < VEHICLE_PREDICTION_MAX_SLOTS) return handle
    this.dispose()
    this.handle = initialize(
      createPhysicsWorldInModule(handle.module, VEHICLE_PREDICTION_TICK_RATE, ARENA_WORLD_BOUNDS),
    )
    return this.handle
  }

  predict(
    carState: Float32Array,
    ballState: Float32Array,
    controls: CarControlsInput,
    options: InterceptionOptions,
    positions: Float32Array,
  ): InterceptionResult {
    const points = predictionPoints(options.seconds ?? VEHICLE_PREDICTION_SECONDS)
    if (
      carState.length !== TELEMETRY_FLOATS_PER_CAR ||
      ballState.length !== BALL_TELEMETRY_FLOATS ||
      !carState.every(Number.isFinite) ||
      !ballState.every(Number.isFinite) ||
      positions.length !== points * 3 ||
      !Number.isFinite(options.dodgeDeadzone)
    )
      throw new Error('Invalid interception prediction buffers')

    const handle = this.prepare()
    const { world, module } = handle
    world.setInfiniteBoost(options.infiniteBoost)
    seedPredictionBall(world, ballState)
    const car = world.spawnPredictionCar ? world.spawnPredictionCar() : world.spawnCarOctane()
    if (car < 0) throw new Error('Prediction car allocation failed')
    const result: InterceptionResult = {
      shot: options.predictShot ? { goal: null, postTouchSpeedUU: null } : null,
      contact: null,
      contactSeconds: null,
      firstPostContactSample: points,
      closestGapUU: Infinity,
    }
    let removed: boolean
    try {
      seedPredictionCar(handle, car, 'current', carState, controls, options)
      const radius = world.getBallRadius!()
      // Preserve the Phase 3 batch size when shots are disabled. Single ticks let us
      // read the exact post-touch velocity and catch crossings between rendered dots.
      let stride = result.shot ? 1 : VEHICLE_PREDICTION_STRIDE
      const endTick = (points - 1) * VEHICLE_PREDICTION_STRIDE
      let previousX = ballState[0]!,
        previousY = ballState[1]!,
        previousZ = ballState[2]!
      for (let tick = 0; tick <= endTick; tick += stride) {
        if (tick > 0) world.step(stride)
        const ballOffset = world.getBallTelemetryPtr!() / 4
        const heap = module.HEAPF32
        if (tick > 0 && !result.contact && world.getBallImpactCount!() > 0) {
          const impacts = readBallImpacts(
            heap,
            world.getBallImpactPtr!(),
            world.getBallImpactCount!(),
            BALL_IMPACT_STRIDE,
          )
          for (const impact of impacts) {
            if (
              impact.nativeCarId &&
              (!result.contact || impact.tickOffset < result.contact.tickOffset)
            )
              result.contact = impact
          }
          if (result.contact) {
            const contactTick = tick - stride + result.contact.tickOffset + 1
            result.contactSeconds = contactTick / VEHICLE_PREDICTION_TICK_RATE
            result.firstPostContactSample = Math.ceil(contactTick / VEHICLE_PREDICTION_STRIDE)
            if (result.shot && !result.shot.goal) {
              result.shot.postTouchSpeedUU = Math.hypot(
                heap[ballOffset + 12]!,
                heap[ballOffset + 13]!,
                heap[ballOffset + 14]!,
              )
            }
          }
        }
        if (tick > 0 && result.shot && !result.shot.goal) {
          const x = heap[ballOffset]!,
            y = heap[ballOffset + 1]!,
            z = heap[ballOffset + 2]!
          result.shot.goal = goalCrossing(
            previousX,
            previousY,
            previousZ,
            x,
            y,
            z,
            radius,
            tick,
            VEHICLE_PREDICTION_TICK_RATE,
          )
          previousX = x
          previousY = y
          previousZ = z
        }
        if (tick % VEHICLE_PREDICTION_STRIDE !== 0) continue
        if (result.shot?.goal) stride = VEHICLE_PREDICTION_STRIDE
        const i = tick / VEHICLE_PREDICTION_STRIDE
        const carOffset = world.getTelemetryPtr() / 4 + car * TELEMETRY_FLOATS_PER_CAR
        if (!result.contact)
          result.closestGapUU = Math.min(
            result.closestGapUU,
            ballChassisGapUU(heap, carOffset, ballOffset, radius),
          )
        else result.closestGapUU = 0
        for (let axis = 0; axis < 3; axis++) {
          const value = heap[ballOffset + axis]!
          if (!Number.isFinite(value)) throw new Error('Non-finite predicted ball position')
          positions[i * 3 + axis] = value
        }
      }
    } finally {
      removed = world.removeCar!(car)
      if (!removed) this.dispose()
    }
    if (!removed) throw new Error('Prediction car removal failed')
    return result
  }

  dispose() {
    const handle = this.handle
    this.handle = null
    handle?.world.delete()
  }
}
