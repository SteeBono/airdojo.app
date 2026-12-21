import { predictionPoints } from './predictionSampling'
import { ARENA_WORLD_BOUNDS, registerArenaCollision } from './arenaCollision'
import { ZERO_CAR_CONTROLS, type CarControlsInput } from './engine'
import {
  createPhysicsWorld,
  createPhysicsWorldInModule,
  type RocketSimWorldHandle,
} from './rocketSimBridge'
import { TELEMETRY_FLOATS_PER_CAR } from './telemetry'

export const VEHICLE_PREDICTION_TICK_RATE = 120
export const VEHICLE_PREDICTION_SECONDS = 2
export const VEHICLE_PREDICTION_STRIDE = 4
export const VEHICLE_PREDICTION_POINTS =
  (VEHICLE_PREDICTION_SECONDS * VEHICLE_PREDICTION_TICK_RATE) / VEHICLE_PREDICTION_STRIDE + 1
export const VEHICLE_PREDICTION_INTERVAL_MS = 125
// Native removal tombstones slots. Rotate the isolated arena before that array grows indefinitely.
export const VEHICLE_PREDICTION_MAX_SLOTS = 2048

export type VehiclePredictionMode = 'off' | 'passive' | 'current' | 'comparison'
export type VehiclePredictionPath = Exclude<VehiclePredictionMode, 'off' | 'comparison'>

export interface PredictionOptions {
  seconds?: number
  infiniteBoost: boolean
  dodgeDeadzone: number
  /** With an upgraded bridge, copy complete CarState, previous controls and pending impulse. */
  copyFullState?: (target: RocketSimWorldHandle, carId: number) => boolean
}

function initialize(handle: RocketSimWorldHandle): RocketSimWorldHandle {
  try {
    const { world, module } = handle
    if (
      !world.removeCar ||
      !world.getCarSlotCount ||
      !world.setBallEnabled ||
      !world.setCarDodgeDeadzone ||
      world.getTelemetryFloatsPerCar() !== TELEMETRY_FLOATS_PER_CAR
    )
      throw new Error('Vehicle prediction requires the current RocketSim bridge')
    world.setBallEnabled(false)
    registerArenaCollision(module, world)
    return handle
  } catch (error) {
    handle.world.delete()
    throw error
  }
}

/**
 * The compact bridge cannot restore airborne jump timers. Never manufacture a fresh jump
 * from a held button if the snapshot is airborne or already jumping/flipping.
 */
export function forecastControls(
  path: VehiclePredictionPath,
  controls: CarControlsInput,
  snapshot: Float32Array,
  fullState: boolean,
): CarControlsInput {
  if (path === 'passive') return ZERO_CAR_CONTROLS
  if (
    !fullState &&
    controls.jump &&
    (snapshot[18] === 0 ||
      snapshot[25] !== 0 ||
      snapshot[26] !== 0 ||
      snapshot[27] !== 0 ||
      snapshot[28] !== 0 ||
      snapshot[29] !== 0)
  ) {
    return { ...controls, jump: false }
  }
  return controls
}

export function seedPredictionCar(
  handle: RocketSimWorldHandle,
  car: number,
  path: VehiclePredictionPath,
  snapshot: Float32Array,
  controls: CarControlsInput,
  options: PredictionOptions,
) {
  const { world } = handle
  const fullState = Boolean(world.copyCarStateFrom && options.copyFullState)
  if (fullState) {
    if (!options.copyFullState!(handle, car)) throw new Error('Native prediction state copy failed')
  } else {
    world.setCarState(
      car,
      snapshot[0]!,
      snapshot[1]!,
      snapshot[2]!,
      snapshot[3]!,
      snapshot[4]!,
      snapshot[5]!,
      snapshot[6]!,
      snapshot[7]!,
      snapshot[8]!,
      snapshot[9]!,
      snapshot[10]!,
      snapshot[11]!,
      snapshot[12]!,
      snapshot[13]!,
      snapshot[14]!,
      snapshot[15]!,
      snapshot[16]!,
      snapshot[17]!,
      snapshot[19]!,
    )
  }
  world.setCarDodgeDeadzone!(car, options.dodgeDeadzone)
  const input = forecastControls(path, controls, snapshot, fullState)
  world.setCarControls(
    car,
    input.throttle,
    input.steer,
    input.pitch,
    input.yaw,
    input.roll,
    input.jump,
    input.boost,
    input.handbrake,
  )
}

export class VehiclePrediction {
  private handle: RocketSimWorldHandle | null

  private constructor(handle: RocketSimWorldHandle) {
    this.handle = handle
  }

  static async create(): Promise<VehiclePrediction> {
    return new VehiclePrediction(
      initialize(await createPhysicsWorld(VEHICLE_PREDICTION_TICK_RATE, ARENA_WORLD_BOUNDS)),
    )
  }

  get supportsFullState(): boolean {
    return Boolean(this.handle?.world.copyCarStateFrom)
  }

  /** No forecast cars remain alive between predictions; the reusable arena holds bounded slot metadata. */
  get slotCount(): number {
    return this.handle?.world.getCarSlotCount?.() ?? 0
  }

  private prepare(): RocketSimWorldHandle {
    const handle = this.handle
    if (!handle) throw new Error('Vehicle prediction has been disposed')
    if (handle.world.getCarSlotCount!() < VEHICLE_PREDICTION_MAX_SLOTS) return handle
    this.handle = null
    handle.world.delete()
    this.handle = initialize(
      createPhysicsWorldInModule(handle.module, VEHICLE_PREDICTION_TICK_RATE, ARENA_WORLD_BOUNDS),
    )
    return this.handle
  }

  predict(
    path: VehiclePredictionPath,
    snapshot: Float32Array,
    controls: CarControlsInput,
    options: PredictionOptions,
    positions: Float32Array,
  ): void {
    const points = predictionPoints(options.seconds ?? VEHICLE_PREDICTION_SECONDS)
    if (
      snapshot.length !== TELEMETRY_FLOATS_PER_CAR ||
      !snapshot.every(Number.isFinite) ||
      positions.length !== points * 3 ||
      !Number.isFinite(options.dodgeDeadzone)
    )
      throw new Error('Invalid vehicle prediction buffers')

    const handle = this.prepare()
    const { world, module } = handle
    world.setInfiniteBoost(options.infiniteBoost)
    // SetCarState preserves its destination's internal jump history. Always use a clean
    // car rather than inadvertently carrying a previous forecast's hidden state forward.
    const car = world.spawnPredictionCar ? world.spawnPredictionCar() : world.spawnCarOctane()
    if (car < 0) throw new Error('Prediction car allocation failed')
    let removed: boolean
    try {
      seedPredictionCar(handle, car, path, snapshot, controls, options)
      for (let i = 0; i < points; i++) {
        if (i > 0) world.step(VEHICLE_PREDICTION_STRIDE)
        const offset = world.getTelemetryPtr() / 4 + car * TELEMETRY_FLOATS_PER_CAR
        const heap = module.HEAPF32
        for (let axis = 0; axis < 3; axis++) {
          const value = heap[offset + axis]!
          if (!Number.isFinite(value)) throw new Error('Non-finite predicted vehicle position')
          positions[i * 3 + axis] = value
        }
      }
    } finally {
      removed = world.removeCar!(car)
      if (!removed) this.dispose()
    }
    if (!removed) throw new Error('Prediction car removal failed')
  }

  dispose(): void {
    const handle = this.handle
    this.handle = null
    handle?.world.delete()
  }
}
