import { predictionPoints } from './predictionSampling'
// A separate native arena, never stepped through the gameplay controller or its benchmark probe.
import { ARENA_WORLD_BOUNDS, registerArenaCollision } from './arenaCollision'
import { BALL_TELEMETRY_FLOATS } from './ballTelemetry'
import { createPhysicsWorld, type RocketSimWorldHandle } from './rocketSimBridge'

export const BALL_PREDICTION_TICK_RATE = 120
export const BALL_PREDICTION_SECONDS = 3
export const BALL_PREDICTION_STRIDE = 4 // 30 position samples per simulated second
export const BALL_PREDICTION_INTERVAL_MS = 100
export const BALL_PREDICTION_POINTS =
  (BALL_PREDICTION_TICK_RATE * BALL_PREDICTION_SECONDS) / BALL_PREDICTION_STRIDE + 1

export function seedPredictionBall(world: RocketSimWorldHandle['world'], snapshot: Float32Array) {
  world.setBallEnabled!(false)
  world.setBallEnabled!(true)
  world.setBallState!(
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
  )
}

export class BallPrediction {
  private disposed = false

  private readonly handle: RocketSimWorldHandle

  private constructor(handle: RocketSimWorldHandle) {
    this.handle = handle
  }

  static async create(): Promise<BallPrediction> {
    const handle = await createPhysicsWorld(BALL_PREDICTION_TICK_RATE, ARENA_WORLD_BOUNDS)
    const { world, module } = handle
    try {
      if (
        !world.setBallEnabled ||
        !world.isBallEnabled ||
        !world.setBallState ||
        !world.getBallTelemetryPtr ||
        world.getBallTelemetryFloatCount?.() !== BALL_TELEMETRY_FLOATS
      ) {
        throw new Error('Ball prediction requires the current RocketSim bridge')
      }
      world.setBallEnabled(true)
      registerArenaCollision(module, world)
      if (!world.isBallEnabled()) throw new Error('Prediction ball could not be enabled')
      return new BallPrediction(handle)
    } catch (error) {
      world.delete()
      throw error
    }
  }

  /**
   * Re-seed from live native telemetry (Z-up, uu), then sample into caller-owned storage.
   * Removing/re-adding the ball clears old contact manifolds and resets hidden ball state
   * before restoring the complete exposed rigid-body state. No cars or future touches.
   */
  predict(
    snapshot: Float32Array,
    positions: Float32Array,
    seconds = BALL_PREDICTION_SECONDS,
  ): void {
    const points = predictionPoints(seconds)
    if (this.disposed) throw new Error('Ball prediction has been disposed')
    if (
      snapshot.length !== BALL_TELEMETRY_FLOATS ||
      !snapshot.every(Number.isFinite) ||
      positions.length !== points * 3
    ) {
      throw new Error('Invalid ball prediction buffers')
    }

    const { world, module } = this.handle
    seedPredictionBall(world, snapshot)
    for (let i = 0; i < points; i++) {
      if (i !== 0) world.step(BALL_PREDICTION_STRIDE)
      const offset = world.getBallTelemetryPtr!() / 4
      // The heap may grow between native calls; never retain its view across steps.
      const heap = module.HEAPF32
      for (let axis = 0; axis < 3; axis++) {
        const value = heap[offset + axis]!
        if (!Number.isFinite(value)) throw new Error('Non-finite predicted ball position')
        positions[i * 3 + axis] = value
      }
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.handle.world.delete()
  }
}
