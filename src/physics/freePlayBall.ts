import type { Vector3Tuple } from '@/engine/types'
import { ARENA, isArenaSafeBallCenter } from './arenaGeometry'
import { UU_TO_SCENE, type AirDojoRigidBodyState } from './coordinates'
import type { BallTelemetry, CarTelemetry } from './engine'

export const FREE_PLAY_BALL_REVISION = 'directional-20261214-r1'

export type FreePlayBallAction = 'roof' | 'front' | 'pass' | 'launch'
const u = (value: number) => value * UU_TO_SCENE
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const GRAVITY = u(650)
const ROOF_HEIGHT = u(20.755 + 38.6591 / 2)
const ROOF_FORWARD = u(13.8757)
const CLEARANCE = u(3)

/** Conservative full-height main arena, with banks and corners accounted for.
 * Goal tunnels remain excluded as teleport targets. All inputs are scene units. */
function isSafe(position: Vector3Tuple, radius: number): boolean {
  const [x, y, z] = position
  return isArenaSafeBallCenter(
    x / UU_TO_SCENE,
    -z / UU_TO_SCENE,
    y / UU_TO_SCENE,
    radius / UU_TO_SCENE,
    true,
  )
}

const dot = (a: Vector3Tuple, b: Vector3Tuple) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const distance = (a: Vector3Tuple, b: Vector3Tuple) =>
  Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])

/** Avoid spawning inside the Octane/Fennec rigid body. Use the same dimensions
 * and offsets as VehicleHitbox, in the car's actual local coordinate frame. */
function clearsCar(
  position: Vector3Tuple,
  radius: number,
  car: CarTelemetry,
  forward: Vector3Tuple,
  up: Vector3Tuple,
) {
  const d: Vector3Tuple = [
    position[0] - car.position[0],
    position[1] - car.position[1],
    position[2] - car.position[2],
  ]
  const right: Vector3Tuple = [
    forward[1] * up[2] - forward[2] * up[1],
    forward[2] * up[0] - forward[0] * up[2],
    forward[0] * up[1] - forward[1] * up[0],
  ]
  const dx = Math.max(0, Math.abs(dot(d, right)) - u(86.6994 / 2))
  const dy = Math.max(0, Math.abs(dot(d, up) - u(20.755)) - u(38.6591 / 2))
  const dz = Math.max(0, Math.abs(dot(d, forward) - ROOF_FORWARD) - u(120.507 / 2))
  return Math.hypot(dx, dy, dz) >= radius + u(0.5)
}

/** Project into the conservative main-arena envelope at the requested height. */
function projectArena(
  p: Vector3Tuple,
  radius: number,
  maxY = u(ARENA.height) - radius - CLEARANCE,
): Vector3Tuple | null {
  const minY = radius + CLEARANCE
  if (maxY < minY || !p.every(Number.isFinite)) return null
  if (p[1] >= minY && p[1] <= maxY && isSafe(p, radius)) return p
  const y = clamp(p[1], minY, maxY)
  const x = clamp(
    p[0],
    -u(ARENA.halfWidth) + radius + CLEARANCE,
    u(ARENA.halfWidth) - radius - CLEARANCE,
  )
  const z = clamp(
    p[2],
    -u(ARENA.halfLength) + radius + CLEARANCE,
    u(ARENA.halfLength) - radius - CLEARANCE,
  )
  if (isSafe([x, y, z], radius)) return [x, y, z]
  if (!isSafe([0, y, 0], radius)) return null
  let lo = 0,
    hi = 1
  for (let i = 0; i < 24; i++) {
    const mid = (lo + hi) / 2
    if (isSafe([x * mid, y, z * mid], radius)) lo = mid
    else hi = mid
  }
  return [x * lo, y, z * lo]
}

/** Keep an already valid target unchanged; otherwise project inward at the
 * requested altitude. Search alternative directions if that overlaps the car.
 * This is a conservative approximation, not an exact native collision query. */
function resolvePlacement(
  requested: Vector3Tuple,
  radius: number,
  car: CarTelemetry,
  forward: Vector3Tuple,
  up: Vector3Tuple,
  maxY = u(ARENA.height) - radius - CLEARANCE,
): Vector3Tuple | null {
  const minY = radius + CLEARANCE
  if (maxY < minY || !requested.every(Number.isFinite)) return null
  const valid = (p: Vector3Tuple) =>
    p[1] <= maxY && isSafe(p, radius) && clearsCar(p, radius, car, forward, up)
  if (valid(requested)) return requested
  const project = (p: Vector3Tuple) => projectArena(p, radius, maxY)
  let best: Vector3Tuple | null = null
  let score = Infinity
  const consider = (candidate: Vector3Tuple) => {
    const p = project(candidate)
    if (!p || !valid(p)) return
    const d = distance(p, requested)
    if (d < score) {
      best = p
      score = d
    }
  }
  consider(requested)
  if (best) return best
  // A clamped target can end up inside the car, e.g. roof towards a wall.
  // Try nearby positions around the car and around the desired target.
  for (const scale of [1, 2, 4]) {
    const step = (radius + u(100)) * scale
    for (const origin of [requested, car.position]) {
      for (let x = -1; x <= 1; x++)
        for (let y = -1; y <= 1; y++)
          for (let z = -1; z <= 1; z++) {
            if (!x && !y && !z) continue
            const d = step / Math.hypot(x, y, z)
            consider([origin[0] + x * d, origin[1] + y * d, origin[2] + z * d])
          }
    }
    if (best) return best
  }
  consider([0, minY, 0])
  consider([0, (minY + maxY) / 2, 0])
  return best
}

// Standard RocketSim gravity and ball damping. Bullet's 120 Hz integration
// is v[n+1] = q*v[n] - g*dt. Inverting its displacement gives a one-shot
// intercept without homing or modifying the physics engine.
const TICK_RATE = 120
const DT = 1 / TICK_RATE
const BALL_DAMPING = Math.pow(0.97, DT)
export const FREE_PLAY_PASS = {
  stationarySpeedUU: 50,
  noseLeadUU: 200,
  preferredSpeedUU: 1800,
  maxSpeedUU: 5900,
  minFlightTicks: 30,
  maxFlightTicks: 240,
  flightTickStep: 6,
} as const

function flightCoefficients(ticks: number) {
  const sum = (BALL_DAMPING * (1 - BALL_DAMPING ** ticks)) / (1 - BALL_DAMPING)
  return { travel: DT * sum, drop: (GRAVITY * DT * DT * (ticks - sum)) / (1 - BALL_DAMPING) }
}

function flightPosition(origin: Vector3Tuple, velocity: Vector3Tuple, ticks: number): Vector3Tuple {
  const { travel, drop } = flightCoefficients(ticks)
  return [
    origin[0] + velocity[0] * travel,
    origin[1] + velocity[1] * travel - drop,
    origin[2] + velocity[2] * travel,
  ]
}

function passBall(
  car: CarTelemetry,
  ball: BallTelemetry,
  radius: number,
  forward: Vector3Tuple,
  up: Vector3Tuple,
) {
  const onField = car.isOnGround && up[1] >= 0.9 && car.position[1] <= u(70)
  const velocity: Vector3Tuple = onField
    ? [car.linearVelocity[0], 0, car.linearVelocity[2]]
    : car.linearVelocity
  const speed = Math.hypot(...velocity)
  const moving = speed >= u(FREE_PLAY_PASS.stationarySpeedUU)
  const direction: Vector3Tuple = moving
    ? [velocity[0] / speed, velocity[1] / speed, velocity[2] / speed]
    : forward
  const lead = Math.max(u(FREE_PLAY_PASS.noseLeadUU), radius + u(100))
  const targetAt = (ticks: number): Vector3Tuple | null => {
    const t = ticks * DT
    const lift = car.isOnGround ? radius + u(20 - 17.03) : 0
    const predicted: [number, number, number] = [
      car.position[0] + velocity[0] * t + direction[0] * lead + up[0] * lift,
      car.position[1] +
        velocity[1] * t +
        direction[1] * lead +
        up[1] * lift -
        (car.isOnGround ? 0 : (GRAVITY * t * t) / 2),
      car.position[2] + velocity[2] * t + direction[2] * lead + up[2] * lift,
    ]
    if (onField) predicted[1] = radius + u(20)
    return projectArena(predicted, radius)
  }
  const targets = new Map<number, Vector3Tuple | null>()
  const solve = (origin: Vector3Tuple) => {
    const candidates: {
      linearVelocity: Vector3Tuple
      ticks: number
      score: number
    }[] = []
    for (
      let ticks = FREE_PLAY_PASS.minFlightTicks;
      ticks <= FREE_PLAY_PASS.maxFlightTicks;
      ticks += FREE_PLAY_PASS.flightTickStep
    ) {
      if (!targets.has(ticks)) targets.set(ticks, targetAt(ticks))
      const target = targets.get(ticks)
      if (!target || distance(target, origin) < u(100)) continue
      const { travel, drop } = flightCoefficients(ticks)
      const v: Vector3Tuple = [
        (target[0] - origin[0]) / travel,
        (target[1] - origin[1] + drop) / travel,
        (target[2] - origin[2]) / travel,
      ]
      const magnitude = Math.hypot(...v)
      if (magnitude > u(FREE_PLAY_PASS.maxSpeedUU)) continue
      const score = Math.abs(magnitude - u(FREE_PLAY_PASS.preferredSpeedUU)) + u(100) * ticks * DT
      candidates.push({ linearVelocity: v, ticks, score })
    }
    candidates.sort((a, b) => a.score - b.score)
    for (const { linearVelocity: v, ticks } of candidates) {
      // Reject paths that would hit the floor, roof or bank before the target.
      // A conservative sampled envelope; actual collision remains native.
      let clear = true
      for (let k = 1; k < ticks; k += 6) {
        if (!isSafe(flightPosition(origin, v, k), radius)) {
          clear = false
          break
        }
      }
      if (clear) return { position: origin, linearVelocity: v }
    }
    return null
  }
  const origin = resolvePlacement(ball.position, radius, car, forward, up)
  if (origin && distance(origin, car.position) >= u(350)) {
    const result = solve(origin)
    if (result) return result
  }
  // When the ball is already too close or no direct flight fits the arena,
  // choose a nearby origin ahead, behind or to either side of the car.
  const right: Vector3Tuple = [
    forward[1] * up[2] - forward[2] * up[1],
    forward[2] * up[0] - forward[0] * up[2],
    forward[0] * up[1] - forward[1] * up[0],
  ]
  for (const dir of [
    direction,
    [-direction[0], -direction[1], -direction[2]] as Vector3Tuple,
    right,
    [-right[0], -right[1], -right[2]] as Vector3Tuple,
  ]) {
    const candidate: [number, number, number] = [
      car.position[0] + dir[0] * u(1000),
      car.position[1] + dir[1] * u(1000),
      car.position[2] + dir[2] * u(1000),
    ]
    if (onField) candidate[1] = radius + CLEARANCE
    const safe = resolvePlacement(candidate, radius, car, forward, up)
    if (!safe || distance(safe, car.position) < u(350)) continue
    const result = solve(safe)
    if (result) return result
  }
  return null
}

/** A one-shot free play command; null means that the requested placement is unsafe.
 * No car mutation, no extra simulation steps, no per-frame work. */
function computeFreePlayBallState(
  action: FreePlayBallAction,
  car: CarTelemetry,
  ball: BallTelemetry,
  radius: number,
  forward: Vector3Tuple,
  up: Vector3Tuple,
): AirDojoRigidBodyState | null {
  if (
    !Number.isFinite(radius) ||
    radius <= 0 ||
    ![...car.position, ...car.linearVelocity, ...forward, ...up].every(Number.isFinite)
  )
    return null
  const [cx, cy, cz] = car.position
  let position: Vector3Tuple
  let linearVelocity: Vector3Tuple
  if (action === 'roof') {
    // Follow the local roof even in midair; isSafe still guards the arena.
    const lift = ROOF_HEIGHT + radius + CLEARANCE
    position = [
      cx + up[0] * lift + forward[0] * ROOF_FORWARD,
      cy + up[1] * lift + forward[1] * ROOF_FORWARD,
      cz + up[2] * lift + forward[2] * ROOF_FORWARD,
    ]
    linearVelocity = [...car.linearVelocity]
  } else if (action === 'front') {
    const ahead = Math.max(u(350), radius + u(100))
    // The local roof normal points into the arena on a wall or the ceiling.
    // Preserve the usual rolling-ball height on the flat ground, but never
    // flatten the forward axis when driving up a wall or flying.
    const lift = radius + CLEARANCE - u(17.03)
    position = [
      cx + forward[0] * ahead + up[0] * lift,
      cy + forward[1] * ahead + up[1] * lift,
      cz + forward[2] * ahead + up[2] * lift,
    ]
    if (car.isOnGround && up[1] >= 0.9 && cy <= u(70))
      position = [position[0], radius + CLEARANCE, position[2]]
    linearVelocity = [...car.linearVelocity]
  } else if (action === 'pass') {
    const pass = passBall(car, ball, radius, forward, up)
    if (!pass) return null
    return {
      position: pass.position,
      orientation: ball.orientation,
      linearVelocity: pass.linearVelocity,
      angularVelocity: [0, 0, 0],
    }
  } else {
    // Launch from the current ball position, not from a lowered height near
    // the ceiling. Deliberately overshoot the ballistic apex so it bounces.
    position = [ball.position[0], Math.max(radius + CLEARANCE, ball.position[1]), ball.position[2]]
    const safe = resolvePlacement(position, radius, car, forward, up)
    if (!safe) return null
    position = safe
    const headroom = Math.max(0, u(ARENA.height) - radius - position[1])
    linearVelocity = [0, Math.max(u(1150), Math.sqrt(2 * GRAVITY * (headroom + u(350)))), 0]
  }
  const groundFront = action === 'front' && car.isOnGround && up[1] >= 0.9 && cy <= u(70)
  const safe = resolvePlacement(
    position,
    radius,
    car,
    forward,
    up,
    groundFront ? radius + CLEARANCE : undefined,
  )
  if (!safe) return null
  return {
    position: safe,
    orientation: ball.orientation,
    linearVelocity,
    angularVelocity: [0, 0, 0],
  }
}

/** Opt-in diagnostics for the actual gameplay path, without changing simulation. */
export function buildFreePlayBallState(
  action: FreePlayBallAction,
  car: CarTelemetry,
  ball: BallTelemetry,
  radius: number,
  forward: Vector3Tuple,
  up: Vector3Tuple,
): AirDojoRigidBodyState | null {
  const next = computeFreePlayBallState(action, car, ball, radius, forward, up)
  if (
    (globalThis as typeof globalThis & { airdojoDebugFreePlay?: boolean }).airdojoDebugFreePlay ===
    true
  ) {
    const uu = (v: Vector3Tuple) => v.map((x) => Math.round((x / UU_TO_SCENE) * 100) / 100)
    console.info(
      '[FreePlayBall]',
      JSON.stringify({
        revision: FREE_PLAY_BALL_REVISION,
        action,
        forward,
        up,
        carPositionUU: uu(car.position),
        carVelocityUU: uu(car.linearVelocity),
        isOnGround: car.isOnGround,
        ballPositionUU: uu(ball.position),
        requestedPositionUU: next ? uu(next.position) : null,
        requestedVelocityUU: next ? uu(next.linearVelocity) : null,
      }),
    )
  }
  return next
}
