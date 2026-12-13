import type { Vector3Tuple } from '@/engine/types'
import { ARENA, USE_ARENA_V2 } from './arenaGeometry'
import { isArenaV2SafeBallCenter } from './arenaGeometryV2'
import { ARENA as ARENA_V1 } from './arenaGeometryV1'
import { UU_TO_SCENE, type AirDojoRigidBodyState } from './coordinates'
import type { BallTelemetry, CarTelemetry } from './engine'

export type FreePlayBallAction = 'roof' | 'front' | 'pass' | 'launch'
const u = (value: number) => value * UU_TO_SCENE
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const GRAVITY = u(650)
const ROOF_HEIGHT = u(20.755 + 38.6591 / 2)
const ROOF_FORWARD = u(13.8757)
const CLEARANCE = u(3)

/** Deliberately conservative central volume: excludes curved walls, corners and goal tunnels.
 * Commands never teleport the ball into a collider. All inputs/outputs use scene units. */
function isSafe(position: Vector3Tuple, radius: number): boolean {
  const [x, y, z] = position
  // Preserve the existing conservative command envelope; the new corner
  // extent is not a circular radius and must not be used as one.
  const central = Math.abs(x) <= u(ARENA.halfWidth - ARENA_V1.cornerRadius) - radius &&
    Math.abs(z) <= u(ARENA.halfLength - ARENA_V1.cornerRadius) - radius &&
    y >= radius && y <= u(ARENA.height - ARENA.ceilingRadius) - radius
  return central && (!USE_ARENA_V2 || isArenaV2SafeBallCenter(x / UU_TO_SCENE, -z / UU_TO_SCENE, y / UU_TO_SCENE, radius / UU_TO_SCENE))
}

/** A one-shot free play command; null means that the requested placement is unsafe.
 * No car mutation, no extra simulation steps, no per-frame work. */
export function buildFreePlayBallState(
  action: FreePlayBallAction,
  car: CarTelemetry,
  ball: BallTelemetry,
  radius: number,
  forward: Vector3Tuple,
  up: Vector3Tuple,
): AirDojoRigidBodyState | null {
  if (!Number.isFinite(radius) || radius <= 0) return null
  const [cx, cy, cz] = car.position
  const horizontal = Math.hypot(forward[0], forward[2])
  const fx = horizontal > 1e-6 ? forward[0] / horizontal : 0
  const fz = horizontal > 1e-6 ? forward[2] / horizontal : -1
  let position: Vector3Tuple
  let linearVelocity: Vector3Tuple
  if (action === 'roof') {
    // Do not place a ball through the floor/ceiling while driving on a wall or upside down.
    if (!car.isOnGround || up[1] < 0.9 || cy > u(70)) return null
    const lift = ROOF_HEIGHT + radius + CLEARANCE
    position = [cx + up[0] * lift + forward[0] * ROOF_FORWARD,
      cy + up[1] * lift + forward[1] * ROOF_FORWARD,
      cz + up[2] * lift + forward[2] * ROOF_FORWARD]
    linearVelocity = [...car.linearVelocity]
  } else if (action === 'front') {
    if (horizontal < 0.2 || !car.isOnGround || up[1] < 0.9 || cy > u(70)) return null

    const distance = Math.max(u(350), radius + u(100))

    position = [
      cx + fx * distance,
      radius + CLEARANCE,
      cz + fz * distance,
    ]

    linearVelocity = [...car.linearVelocity]
  } else if (action === 'pass') {
    if (!car.isOnGround || up[1] < 0.9 || cy > u(70)) return null
    // Pass from the current ball location, with a fallback setup if already too close.
    position = [...ball.position]
    if (!isSafe(position, radius) || Math.hypot(position[0] - cx, position[2] - cz) < u(350)) {
      position = [cx + fx * u(1000), radius + CLEARANCE, cz + fz * u(1000)]
    }
    if (!isSafe(position, radius)) return null
    const dx = cx - position[0], dz = cz - position[2]
    const duration = clamp(Math.hypot(dx, dz) / u(1600), 0.4, 1.8)
    // Ballistic aim at the car's current ground position, not a homing/assisted ball.
    linearVelocity = [dx / duration, (radius + u(20) - position[1]) / duration + GRAVITY * duration / 2, dz / duration]
  } else {
    // Pop the existing ball straight up; no teleport except a small floor clearance.
    position = [ball.position[0], Math.max(radius + CLEARANCE, ball.position[1]), ball.position[2]]
    const headroom = u(ARENA.height - ARENA.ceilingRadius) - radius - position[1]
    if (headroom < u(100)) return null
    linearVelocity = [0, Math.min(u(1150), Math.sqrt(2 * GRAVITY * headroom)), 0]
  }
  if (!isSafe(position, radius)) return null
  return { position, orientation: ball.orientation, linearVelocity, angularVelocity: [0, 0, 0] }
}
