import { describe, expect, it } from 'vitest'
import { buildFreePlayBallState, FREE_PLAY_PASS } from './freePlayBall'
import { isArenaSafeBallCenter } from './arenaGeometry'
import { UU_TO_SCENE } from './coordinates'
import type { BallTelemetry, CarTelemetry } from './engine'
import type { Vector3Tuple } from '@/engine/types'
const u = (v: number) => v * UU_TO_SCENE
const radius = u(91.25)
const orientation = { quaternion: [0, 0, 0, 1] as [number, number, number, number] }
const body = {
  orientation,
  angularVelocity: [0, 0, 0] as Vector3Tuple,
  linearVelocity: [0, 0, 0] as Vector3Tuple,
}
const car = {
  ...body,
  position: [0, u(17.03), 0],
  linearVelocity: [0, 0, -u(500)],
  isOnGround: true,
} as unknown as CarTelemetry
const ball: BallTelemetry = { ...body, position: [0, radius, -u(1200)] }
const forward: Vector3Tuple = [0, 0, -1]
const up: Vector3Tuple = [0, 1, 0]
describe('Arena free play ball commands', () => {
  it('places the ball above the actual hitbox roof with matching car velocity', () => {
    const result = buildFreePlayBallState('roof', car, ball, radius, forward, up)!
    expect(result.position[1]).toBeCloseTo(u(17.03 + 20.755 + 38.6591 / 2 + 91.25 + 3))
    expect(result.linearVelocity).toEqual(car.linearVelocity)
    expect(result.angularVelocity).toEqual([0, 0, 0])
  })
  it('places the ball ahead of the car with matching car velocity', () => {
    const result = buildFreePlayBallState('front', car, ball, radius, forward, up)!

    expect(result.position[2]).toBeCloseTo(-u(350))
    expect(result.position[1]).toBeCloseTo(radius + u(3))
    expect(result.linearVelocity).toEqual(car.linearVelocity)
    expect(result.angularVelocity).toEqual([0, 0, 0])
  })
  it('places a stationary ball ahead of a stationary car', () => {
    const stationaryCar: CarTelemetry = {
      ...car,
      linearVelocity: [0, 0, 0],
    }

    const result = buildFreePlayBallState('front', stationaryCar, ball, radius, forward, up)!

    expect(result.linearVelocity).toEqual([0, 0, 0])
  })

  it('preserves the full car velocity vector when placing the ball ahead', () => {
    const movingCar: CarTelemetry = {
      ...car,
      linearVelocity: [u(300), 0, -u(800)],
    }

    const result = buildFreePlayBallState('front', movingCar, ball, radius, forward, up)!

    expect(result.linearVelocity).toEqual(movingCar.linearVelocity)
  })
  it('passes from the existing ball position toward the car', () => {
    const result = buildFreePlayBallState('pass', car, ball, radius, forward, up)!
    expect(result.position).toEqual(ball.position)
    expect(result.linearVelocity[2]).toBeGreaterThan(0)
    expect(result.linearVelocity[1]).toBeGreaterThan(0)
  })
  it('launches vertically without moving the ball horizontally', () => {
    const result = buildFreePlayBallState('launch', car, ball, radius, forward, up)!
    expect(result.position[2]).toBe(ball.position[2])
    expect(result.linearVelocity[0]).toBe(0)
    expect(result.linearVelocity[2]).toBe(0)
    expect(result.position[1] + result.linearVelocity[1] ** 2 / (2 * u(650))).toBeGreaterThan(
      u(2048) - radius,
    )
  })
  function expectSafe(result: ReturnType<typeof buildFreePlayBallState>) {
    if (!result) throw new Error('Expected a safe placement')
    const [x, y, z] = result.position
    expect(
      isArenaSafeBallCenter(
        x / UU_TO_SCENE,
        -z / UU_TO_SCENE,
        y / UU_TO_SCENE,
        radius / UU_TO_SCENE,
        true,
      ),
    ).toBe(true)
    return result
  }
  it('moves an unsafe sideways roof target above the floor', () => {
    const result = expectSafe(buildFreePlayBallState('roof', car, ball, radius, forward, [1, 0, 0]))
    expect(result.position[1]).toBeGreaterThan(radius)
  })
  it('keeps a safe front placement near the back wall instead of rejecting it', () => {
    const result = expectSafe(
      buildFreePlayBallState(
        'front',
        { ...car, position: [0, u(17), -u(4200)] },
        ball,
        radius,
        forward,
        up,
      ),
    )
    expect(result.position[2]).toBeCloseTo(-u(4550))
    expect(result.position[1]).toBeCloseTo(radius + u(3))
  })
  const aerial: CarTelemetry = {
    ...car,
    isOnGround: false,
    position: [0, u(600), 0],
    linearVelocity: [u(100), u(200), -u(500)],
  }
  it('places a ball on the local roof in midair', () => {
    const result = buildFreePlayBallState('roof', aerial, ball, radius, forward, up)!
    expect(result.position[1]).toBeCloseTo(u(600 + 20.755 + 38.6591 / 2 + 91.25 + 3))
    expect(result.linearVelocity).toEqual(aerial.linearVelocity)
  })
  it('follows a rolled car roof in midair', () => {
    const result = buildFreePlayBallState('roof', aerial, ball, radius, forward, [1, 0, 0])!
    expect(result.position[0]).toBeCloseTo(u(20.755 + 38.6591 / 2 + 91.25 + 3))
    expect(result.position[1]).toBeCloseTo(u(600))
  })
  it('follows an upside-down roof when there is clearance', () => {
    const result = buildFreePlayBallState('roof', aerial, ball, radius, forward, [0, -1, 0])!
    expect(result.position[1]).toBeCloseTo(u(600 - 20.755 - 38.6591 / 2 - 91.25 - 3))
  })
  it('places the ball ahead at the local height when the car is in midair', () => {
    const result = buildFreePlayBallState('front', aerial, ball, radius, forward, up)!
    expect(result.position[2]).toBeCloseTo(-u(350))
    expect(result.position[1]).toBeCloseTo(u(600 - 17.03) + radius + u(3))
    expect(result.linearVelocity).toEqual(aerial.linearVelocity)
  })
  it('follows the nose direction for a vertical nose-up car', () => {
    const result = buildFreePlayBallState('front', aerial, ball, radius, [0, 1, 0], [-1, 0, 0])!
    expect(result.position[0]).toBeCloseTo(-(radius + u(3 - 17.03)))
    expect(result.position[1]).toBeCloseTo(u(950))
    expect(result.position[2]).toBeCloseTo(0)
  })
  it('follows the nose direction for a vertical nose-down car', () => {
    const result = buildFreePlayBallState('front', aerial, ball, radius, [0, -1, 0], [1, 0, 0])!
    expect(result.position[0]).toBeCloseTo(radius + u(3 - 17.03))
    expect(result.position[1]).toBeCloseTo(u(250))
  })
  // Independently integrate Bullet's standard damping and gravity at 120 Hz.
  function closestPassError(
    result: NonNullable<ReturnType<typeof buildFreePlayBallState>>,
    target: (t: number) => Vector3Tuple,
  ) {
    const p = [...result.position],
      v = [...result.linearVelocity]
    let error = Infinity
    for (let k = 1; k <= FREE_PLAY_PASS.maxFlightTicks; k++) {
      for (let axis = 0; axis < 3; axis++) {
        v[axis] = v[axis]! * 0.97 ** (1 / 120) - (axis === 1 ? u(650) / 120 : 0)
        p[axis] = p[axis]! + v[axis]! / 120
      }
      if (k >= FREE_PLAY_PASS.minFlightTicks) {
        const q = target(k / 120)
        error = Math.min(error, Math.hypot(p[0]! - q[0], p[1]! - q[1], p[2]! - q[2]))
      }
    }
    return error
  }
  it('passes toward the nose of a stationary car, not its center', () => {
    const result = buildFreePlayBallState(
      'pass',
      { ...car, linearVelocity: [0, 0, 0] },
      ball,
      radius,
      forward,
      up,
    )!
    expect(closestPassError(result, () => [0, radius + u(20), -u(200)])).toBeCloseTo(0)
  })
  it('leads a moving car in its travel direction, even when it differs from its nose', () => {
    for (const speed of [500, -500, 1500]) {
      const moving: CarTelemetry = { ...car, linearVelocity: [u(speed), 0, 0] }
      const result = buildFreePlayBallState('pass', moving, ball, radius, forward, up)!
      expect(result.position).toEqual(ball.position)
      expect(
        closestPassError(result, (t) => [u(speed * t + Math.sign(speed) * 200), radius + u(20), 0]),
      ).toBeCloseTo(0)
    }
  })
  it('predicts a flying car with its 3D velocity and gravity', () => {
    const flying: CarTelemetry = {
      ...aerial,
      position: [0, u(1100), 0],
      linearVelocity: [u(400), 0, -u(300)],
    }
    const result = buildFreePlayBallState(
      'pass',
      flying,
      { ...ball, position: [u(-800), u(1100), 0] },
      radius,
      forward,
      up,
    )!
    expect(
      closestPassError(result, (t) => [u(400 * t + 160), u(1100 - 325 * t * t), u(-300 * t - 120)]),
    ).toBeCloseTo(0)
  })
  it('places front on the side wall, maintaining nose direction and altitude', () => {
    const wall: CarTelemetry = { ...car, position: [u(4079), u(800), 0] }
    const result = expectSafe(
      buildFreePlayBallState('front', wall, ball, radius, [0, 1, 0], [-1, 0, 0]),
    )
    expect(result.position[1]).toBeCloseTo(u(1150))
    expect(result.position[0]).toBeGreaterThan(u(3800))
  })
  it('places front on the ceiling, not the floor', () => {
    const ceiling: CarTelemetry = { ...car, position: [0, u(2031), 0] }
    const result = expectSafe(
      buildFreePlayBallState('front', ceiling, ball, radius, forward, [0, -1, 0]),
    )
    expect(result.position[1]).toBeGreaterThan(u(1900))
    expect(result.position[2]).toBeCloseTo(-u(350))
  })
  it('launches the ball regardless of car contact', () => {
    expect(buildFreePlayBallState('launch', aerial, ball, radius, forward, up)).toEqual(
      buildFreePlayBallState('launch', car, ball, radius, forward, up),
    )
  })
  it('finds an alternative for an upside-down roof target through the floor', () => {
    const result = expectSafe(
      buildFreePlayBallState(
        'roof',
        { ...aerial, position: [0, u(100), 0] },
        ball,
        radius,
        forward,
        [0, -1, 0],
      ),
    )
    expect(result.position[1]).toBeGreaterThan(radius)
  })
  it('corrects a launch near the ceiling and still launches upward', () => {
    const result = expectSafe(
      buildFreePlayBallState(
        'launch',
        car,
        { ...ball, position: [0, u(1900), 0] },
        radius,
        forward,
        up,
      ),
    )
    expect(result.linearVelocity[1]).toBeGreaterThan(0)
    expect(result.position[1]).toBeCloseTo(u(1900))
    expect(result.position[1] + result.linearVelocity[1] ** 2 / (2 * u(650))).toBeGreaterThan(
      u(2048) - radius,
    )
  })
  it('preserves a safe roof target above the old 1536 UU restriction', () => {
    const result = expectSafe(
      buildFreePlayBallState(
        'roof',
        { ...aerial, position: [0, u(1600), 0] },
        ball,
        radius,
        forward,
        up,
      ),
    )
    expect(result.position[1]).toBeCloseTo(u(1600 + 20.755 + 38.6591 / 2 + 91.25 + 3))
  })
  it('finds a free roof target on the ceiling', () => {
    expectSafe(
      buildFreePlayBallState(
        'roof',
        { ...aerial, position: [0, u(2000), 0] },
        ball,
        radius,
        forward,
        [0, -1, 0],
      ),
    )
  })
  it('corrects a roof target facing outside the wall', () => {
    const wallCar: CarTelemetry = { ...aerial, position: [u(4050), u(700), 0] }
    const result = expectSafe(
      buildFreePlayBallState('roof', wallCar, ball, radius, forward, [1, 0, 0]),
    )
    expect(wallCar.position[0] - result.position[0]).toBeGreaterThan(u(50))
  })
  it('keeps a front target on the ground when facing outside the wall', () => {
    const result = expectSafe(
      buildFreePlayBallState(
        'front',
        { ...car, position: [u(3900), u(17), 0] },
        ball,
        radius,
        [1, 0, 0],
        up,
      ),
    )
    expect(result.position[1]).toBeCloseTo(radius + u(3))
  })
  it('finds a pass origin at the back wall even when the ball is too close', () => {
    const wallCar: CarTelemetry = { ...aerial, position: [0, u(600), -u(5000)] }
    expectSafe(
      buildFreePlayBallState(
        'pass',
        wallCar,
        { ...ball, position: wallCar.position },
        radius,
        forward,
        up,
      ),
    )
  })
  it('handles all four actions at representative banks, corners and goal positions', () => {
    const actions = ['roof', 'front', 'pass', 'launch'] as const
    for (const [x, y, z] of [
      [4000, 200, 3500],
      [3500, 100, 4500],
      [0, 200, 5700],
      [3900, 1800, 0],
      [-4000, 900, 0],
    ]) {
      const p: Vector3Tuple = [u(x!), u(y!), u(z!)]
      for (const action of actions)
        expectSafe(
          buildFreePlayBallState(
            action,
            { ...aerial, position: p },
            { ...ball, position: p },
            radius,
            forward,
            up,
          ),
        )
    }
  })
  it('rejects invalid radius', () => {
    expect(buildFreePlayBallState('roof', car, ball, 0, forward, up)).toBeNull()
  })
})
