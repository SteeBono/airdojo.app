import type { BallTelemetry } from '@/physics/engine'
import type { BallRuntime } from '@/vehicle/ballRuntime'

export function applyBallTelemetryToRuntime(
  runtime: BallRuntime,
  telemetry: BallTelemetry,
  respawnId: number,
): void {
  runtime.position.set(...telemetry.position)
  runtime.velocity.set(...telemetry.linearVelocity)
  runtime.angularVelocity.set(...telemetry.angularVelocity)
  runtime.enabled = true
  runtime.physicsReady = true
  runtime.respawnId = respawnId
}
