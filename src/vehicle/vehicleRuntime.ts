import { Vector3 } from 'three'

/**
 * Mutable per-frame telemetry, written by physics drivers
 * and read imperatively by visual and audio consumers.
 */
export interface VehicleRuntime {
  velocity: Vector3
  steering: number
  isOnGround: boolean
  /** Native physics flag, including RocketSim hysteresis. */
  isSupersonic: boolean
  isBoosting: boolean
  throttle: number
  acceleratePressed: boolean
  reversePressed: boolean

  // Jump and dodge telemetry
  isFlipping: boolean
  hasJumped: boolean
  hasDoubleJumped: boolean
  hasFlipped: boolean

  respawnId: number
  physicsReady: boolean
}

export function createVehicleRuntime(): VehicleRuntime {
  return {
    velocity: new Vector3(),
    steering: 0,
    isOnGround: false,
    isSupersonic: false,
    isBoosting: false,
    throttle: 0,
    acceleratePressed: false,
    reversePressed: false,

    isFlipping: false,
    hasJumped: false,
    hasDoubleJumped: false,
    hasFlipped: false,

    respawnId: 0,
    physicsReady: false,
  }
}
