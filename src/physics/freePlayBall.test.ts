import { describe, expect, it } from 'vitest'
import { buildFreePlayBallState } from './freePlayBall'
import { UU_TO_SCENE } from './coordinates'
import type { BallTelemetry, CarTelemetry } from './engine'
import type { Vector3Tuple } from '@/engine/types'
const u = (v: number) => v * UU_TO_SCENE
const radius = u(91.25)
const orientation = { quaternion: [0, 0, 0, 1] as [number, number, number, number] }
const body = { orientation, angularVelocity: [0,0,0] as Vector3Tuple, linearVelocity: [0,0,0] as Vector3Tuple }
const car = { ...body, position: [0,u(17.03),0], linearVelocity: [0,0,-u(500)], isOnGround: true } as unknown as CarTelemetry
const ball: BallTelemetry = { ...body, position: [0,radius,-u(1200)] }
const forward: Vector3Tuple = [0,0,-1]
const up: Vector3Tuple = [0,1,0]
describe('Arena free play ball commands', () => {
  it('places the ball above the actual hitbox roof with matching car velocity', () => {
    const result = buildFreePlayBallState('roof',car,ball,radius,forward,up)!
    expect(result.position[1]).toBeCloseTo(u(17.03+20.755+38.6591/2+91.25+3))
    expect(result.linearVelocity).toEqual(car.linearVelocity)
    expect(result.angularVelocity).toEqual([0,0,0])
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

    const result = buildFreePlayBallState(
      'front', stationaryCar, ball, radius, forward, up,
    )!

    expect(result.linearVelocity).toEqual([0, 0, 0])
  })

  it('preserves the full car velocity vector when placing the ball ahead', () => {
    const movingCar: CarTelemetry = {
      ...car,
      linearVelocity: [u(300), 0, -u(800)],
    }

    const result = buildFreePlayBallState(
      'front', movingCar, ball, radius, forward, up,
    )!

    expect(result.linearVelocity).toEqual(movingCar.linearVelocity)
  })
  it('passes from the existing ball position toward the car', () => {
    const result = buildFreePlayBallState('pass',car,ball,radius,forward,up)!
    expect(result.position).toEqual(ball.position)
    expect(result.linearVelocity[2]).toBeGreaterThan(0)
    expect(result.linearVelocity[1]).toBeGreaterThan(0)
  })
  it('launches vertically without moving the ball horizontally', () => {
    const result = buildFreePlayBallState('launch',car,ball,radius,forward,up)!
    expect(result.position[2]).toBe(ball.position[2])
    expect(result.linearVelocity).toEqual([0,u(1150),0])
  })
  it('rejects roof placement on walls and front placement near the boundary', () => {
    expect(buildFreePlayBallState('roof',car,ball,radius,forward,[1,0,0])).toBeNull()
    expect(buildFreePlayBallState('front',{...car,position:[0,u(17),-u(4200)]},ball,radius,forward,up)).toBeNull()
  })
  it('rejects launch near the ceiling', () => {
    expect(buildFreePlayBallState('launch',car,{...ball,position:[0,u(1900),0]},radius,forward,up)).toBeNull()
  })
})
