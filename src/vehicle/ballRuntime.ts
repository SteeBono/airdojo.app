import { Vector3 } from 'three'

export interface BallRuntime {
  position: Vector3
  velocity: Vector3
  angularVelocity: Vector3
  enabled: boolean
  physicsReady: boolean
  /** Bumped on `resetBall()`/`setBallState()`/world recreation — the same "discontinuity" signal
   *  `VehicleRuntime.respawnId` already provides, consumed by HUD force-publish and (indirectly,
   *  via `PhysicsWorldController`'s own pose-history reset) by render interpolation. */
  respawnId: number
}

export function createBallRuntime(): BallRuntime {
  return {
    position: new Vector3(),
    velocity: new Vector3(),
    angularVelocity: new Vector3(),
    enabled: false,
    physicsReady: false,
    respawnId: 0,
  }
}

export function resetBallRuntimeToIdle(runtime: BallRuntime, respawnId: number): void {
  runtime.position.set(0, 0, 0)
  runtime.velocity.set(0, 0, 0)
  runtime.angularVelocity.set(0, 0, 0)
  runtime.enabled = false
  runtime.physicsReady = false
  runtime.respawnId = respawnId
}
