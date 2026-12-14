// @vitest-environment node
//
// Loads the real Emscripten/Embind WASM module — breaks under jsdom's fake origin (see
// freeFall.goldenFixture.test.ts's identical directive/comment).

import { describe, expect, it } from 'vitest'
import ballCarCollisionFixture from './__fixtures__/ball-car-collision.json'
import ballCarCollisionScenario from './__scenarios__/ball-car-collision.json'
import ballFloorBounceFixture from './__fixtures__/ball-floor-bounce.json'
import ballFloorBounceScenario from './__scenarios__/ball-floor-bounce.json'
import ballFreeFallFixture from './__fixtures__/ball-free-fall.json'
import ballFreeFallScenario from './__scenarios__/ball-free-fall.json'
import ballRollingFrictionFixture from './__fixtures__/ball-rolling-friction.json'
import ballRollingFrictionScenario from './__scenarios__/ball-rolling-friction.json'
import ballSpinFixture from './__fixtures__/ball-spin.json'
import ballSpinScenario from './__scenarios__/ball-spin.json'
import ballZeroVelFixture from './__fixtures__/ball-zero-velocity-sleep-characterization.json'
import ballZeroVelScenario from './__scenarios__/ball-zero-velocity-sleep-characterization.json'
import { quaternionAngularDistance } from './scenarioFixtureUtils'
import { rocketSimStateToThree, type RocketSimRigidBodyState } from './coordinates'
import { createPhysicsEngine, ZERO_CAR_CONTROLS, type CarControlsInput } from './engine'

interface BallFixtureTick {
  tick: number
  pos: [number, number, number]
  rotForward: [number, number, number]
  rotRight: [number, number, number]
  rotUp: [number, number, number]
  vel: [number, number, number]
  angVel: [number, number, number]
}

interface CarFixtureTick extends BallFixtureTick {
  boost: number
  isOnGround: boolean
  isSupersonic: boolean
  isJumping: boolean
  hasJumped: boolean
  isFlipping: boolean
  hasFlipped: boolean
  hasDoubleJumped: boolean
  wheelsWithContact: [boolean, boolean, boolean, boolean]
}

interface BallFixture {
  scenario: string
  rocketSimCommit: string
  tickRate: number
  ticks?: CarFixtureTick[]
  ballTicks?: BallFixtureTick[]
}

interface BallScenarioConfig {
  enabled: boolean
  pos?: [number, number, number]
  vel?: [number, number, number]
  angVel?: [number, number, number]
  rotForward?: [number, number, number]
  rotRight?: [number, number, number]
  rotUp?: [number, number, number]
}

interface BallScenario {
  scenario: string
  tickRate: number
  ticks: number
  initialCar?: {
    pos: [number, number, number]
    vel: [number, number, number]
    rotForward: [number, number, number]
    rotRight: [number, number, number]
    rotUp: [number, number, number]
    angVel: [number, number, number]
    boost: number
  }
  controlSequence?: Array<CarControlsInput & { fromTick: number }>
  ball?: BallScenarioConfig
}

const EXPECTED_COMMIT = 'c2baacb8f4b441dd8505e63c2aeb5a1679b60b02'

const POSITION_TOLERANCE_SCENE = 1e-2
const VELOCITY_TOLERANCE_SCENE = 1e-2
const ANGLE_TOLERANCE_RAD = 1e-3 // looser than free-fall's 1e-5: ball scenarios include spin/bounce/collision

function fixtureTickToRocketSimState(t: BallFixtureTick): RocketSimRigidBodyState {
  return {
    pos: {
      x: t.pos[0],
      y: t.pos[1],
      z: t.pos[2],
    },
    rotMat: {
      forward: {
        x: t.rotForward[0],
        y: t.rotForward[1],
        z: t.rotForward[2],
      },
      right: {
        x: t.rotRight[0],
        y: t.rotRight[1],
        z: t.rotRight[2],
      },
      up: {
        x: t.rotUp[0],
        y: t.rotUp[1],
        z: t.rotUp[2],
      },
    },
    vel: {
      x: t.vel[0],
      y: t.vel[1],
      z: t.vel[2],
    },
    angVel: {
      x: t.angVel[0],
      y: t.angVel[1],
      z: t.angVel[2],
    },
  }
}

/**
 * Mirrors scripts/physics/native-harness/main.cpp's `ReadBallConfig` defaults EXACTLY — same
 * default rest position/orientation/zero velocity when a scenario's "ball" key omits a field. A
 * mismatch here would silently compare against different initial conditions than what generated
 * the fixture.
 */
function resolveBallInitialState(ball: BallScenarioConfig): RocketSimRigidBodyState {
  return {
    pos: ball.pos
      ? {
          x: ball.pos[0],
          y: ball.pos[1],
          z: ball.pos[2],
        }
      : { x: 0, y: 0, z: 93.15 }, // RLConst::BALL_REST_Z
    rotMat:
      ball.rotForward && ball.rotRight && ball.rotUp
        ? {
            forward: {
              x: ball.rotForward[0],
              y: ball.rotForward[1],
              z: ball.rotForward[2],
            },
            right: {
              x: ball.rotRight[0],
              y: ball.rotRight[1],
              z: ball.rotRight[2],
            },
            up: {
              x: ball.rotUp[0],
              y: ball.rotUp[1],
              z: ball.rotUp[2],
            },
          }
        : {
            forward: { x: 1, y: 0, z: 0 },
            right: { x: 0, y: 1, z: 0 },
            up: { x: 0, y: 0, z: 1 },
          },
    vel: ball.vel
      ? {
          x: ball.vel[0],
          y: ball.vel[1],
          z: ball.vel[2],
        }
      : { x: 0, y: 0, z: 0 },
    angVel: ball.angVel
      ? {
          x: ball.angVel[0],
          y: ball.angVel[1],
          z: ball.angVel[2],
        }
      : { x: 0, y: 0, z: 0 },
  }
}

function resolveControlsAtTick(
  sequence: ReadonlyArray<CarControlsInput & { fromTick: number }> | undefined,
  tick: number,
): CarControlsInput {
  if (!sequence || sequence.length === 0) return ZERO_CAR_CONTROLS
  let active = sequence[0]!
  for (const entry of sequence) {
    if (entry.fromTick <= tick) active = entry
    else break
  }
  return active
}

async function runBallScenarioAgainstFixture(
  scenario: BallScenario,
  fixture: BallFixture,
): Promise<void> {
  expect(fixture.rocketSimCommit).toBe(EXPECTED_COMMIT)

  const engine = await createPhysicsEngine(scenario.tickRate)
  try {
    let carId = -1
    if (scenario.initialCar) {
      carId = engine.spawnCarOctane()
      engine.setCarState(
        carId,
        rocketSimStateToThree({
          pos: {
            x: scenario.initialCar.pos[0],
            y: scenario.initialCar.pos[1],
            z: scenario.initialCar.pos[2],
          },
          rotMat: {
            forward: {
              x: scenario.initialCar.rotForward[0],
              y: scenario.initialCar.rotForward[1],
              z: scenario.initialCar.rotForward[2],
            },
            right: {
              x: scenario.initialCar.rotRight[0],
              y: scenario.initialCar.rotRight[1],
              z: scenario.initialCar.rotRight[2],
            },
            up: {
              x: scenario.initialCar.rotUp[0],
              y: scenario.initialCar.rotUp[1],
              z: scenario.initialCar.rotUp[2],
            },
          },
          vel: {
            x: scenario.initialCar.vel[0],
            y: scenario.initialCar.vel[1],
            z: scenario.initialCar.vel[2],
          },
          angVel: {
            x: scenario.initialCar.angVel[0],
            y: scenario.initialCar.angVel[1],
            z: scenario.initialCar.angVel[2],
          },
        }),
        scenario.initialCar.boost,
      )
      engine.setCarControls(carId, resolveControlsAtTick(scenario.controlSequence, 0))
    }

    if (scenario.ball?.enabled) {
      engine.setBallEnabled(true)
      engine.setBallState(rocketSimStateToThree(resolveBallInitialState(scenario.ball)))
    }

    const carTicks = fixture.ticks ?? []
    const ballTicks = fixture.ballTicks ?? []
    const tickCount = Math.max(carTicks.length, ballTicks.length)

    for (let i = 0; i < tickCount; i++) {
      const expectedCarTick = carTicks[i]
      const tickNumber = expectedCarTick?.tick ?? ballTicks[i]!.tick

      if (tickNumber > 0) {
        if (carId >= 0) {
          engine.setCarControls(carId, resolveControlsAtTick(scenario.controlSequence, tickNumber))
        }
        engine.step(1) // the ONE step call — car and ball (if both present) advance together
      }

      if (expectedCarTick && carId >= 0) {
        const actual = engine.getCarTelemetry(carId)
        const expectedScene = rocketSimStateToThree(fixtureTickToRocketSimState(expectedCarTick))
        const label = `tick ${tickNumber} (car)`
        for (let axis = 0; axis < 3; axis++) {
          expect(
            Math.abs(actual.position[axis]! - expectedScene.position[axis]!),
            `${label}: position[${axis}]`,
          ).toBeLessThan(POSITION_TOLERANCE_SCENE)
          expect(
            Math.abs(actual.linearVelocity[axis]! - expectedScene.linearVelocity[axis]!),
            `${label}: linearVelocity[${axis}]`,
          ).toBeLessThan(VELOCITY_TOLERANCE_SCENE)
        }
        expect(
          quaternionAngularDistance(
            actual.orientation.quaternion,
            expectedScene.orientation.quaternion,
          ),
          `${label}: orientation`,
        ).toBeLessThan(ANGLE_TOLERANCE_RAD)
        expect(actual.isOnGround, `${label}: isOnGround`).toBe(expectedCarTick.isOnGround)
        expect(actual.wheelsWithContact, `${label}: wheelsWithContact`).toEqual(
          expectedCarTick.wheelsWithContact,
        )
      }

      const expectedBallTick = ballTicks[i]
      if (expectedBallTick) {
        const actualBall = engine.getBallTelemetry()
        const expectedScene = rocketSimStateToThree(fixtureTickToRocketSimState(expectedBallTick))
        const label = `tick ${tickNumber} (ball)`
        for (let axis = 0; axis < 3; axis++) {
          expect(
            Math.abs(actualBall.position[axis]! - expectedScene.position[axis]!),
            `${label}: position[${axis}]`,
          ).toBeLessThan(POSITION_TOLERANCE_SCENE)
          expect(
            Math.abs(actualBall.linearVelocity[axis]! - expectedScene.linearVelocity[axis]!),
            `${label}: linearVelocity[${axis}]`,
          ).toBeLessThan(VELOCITY_TOLERANCE_SCENE)
          expect(
            Math.abs(actualBall.angularVelocity[axis]! - expectedScene.angularVelocity[axis]!),
            `${label}: angularVelocity[${axis}]`,
          ).toBeLessThan(VELOCITY_TOLERANCE_SCENE)
        }
        expect(
          quaternionAngularDistance(
            actualBall.orientation.quaternion,
            expectedScene.orientation.quaternion,
          ),
          `${label}: orientation`,
        ).toBeLessThan(ANGLE_TOLERANCE_RAD)
      }
    }
  } finally {
    engine.dispose()
  }
}

describe('native/WASM golden-fixture parity', () => {
  it('ball-free-fall', async () => {
    await runBallScenarioAgainstFixture(
      ballFreeFallScenario as unknown as BallScenario,
      ballFreeFallFixture as unknown as BallFixture,
    )
  })

  it('ball-floor-bounce', async () => {
    await runBallScenarioAgainstFixture(
      ballFloorBounceScenario as unknown as BallScenario,
      ballFloorBounceFixture as unknown as BallFixture,
    )
  })

  it('ball-rolling-friction', async () => {
    await runBallScenarioAgainstFixture(
      ballRollingFrictionScenario as unknown as BallScenario,
      ballRollingFrictionFixture as unknown as BallFixture,
    )
  })

  it('ball-spin', async () => {
    await runBallScenarioAgainstFixture(
      ballSpinScenario as unknown as BallScenario,
      ballSpinFixture as unknown as BallFixture,
    )
  })

  it('ball-car-collision (combined car-and-ball parity)', async () => {
    await runBallScenarioAgainstFixture(
      ballCarCollisionScenario as unknown as BallScenario,
      ballCarCollisionFixture as unknown as BallFixture,
    )
  })

  it('ball-zero-velocity-sleep-characterization', async () => {
    await runBallScenarioAgainstFixture(
      ballZeroVelScenario as unknown as BallScenario,
      ballZeroVelFixture as unknown as BallFixture,
    )
  })
})
