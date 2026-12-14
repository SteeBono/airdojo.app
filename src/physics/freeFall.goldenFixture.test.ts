// @vitest-environment node
//
// This file loads the actual Emscripten/Embind WASM module, which has no
// need for (and actively breaks under) jsdom — jsdom's simulated `window`/
// `location` object makes Emscripten's environment detection think it's
// running in a browser, but `import.meta.url` still resolves through
// jsdom's fake `http://localhost:3000` origin rather than a real file://
// URL, which corrupts the module's locateFile path resolution (observed
// failure: `ENOENT ...\AirRoller\http:\localhost:3000\...\rocketSim.wasm`,
// jsdom's fake origin literally concatenated onto a filesystem path).
// Overriding to Vitest's plain `node` environment for just this file (the
// vite.config.ts-wide default stays `jsdom` for everything else, which does
// need a DOM) makes Emscripten correctly take its Node/fs-based loading path.
import { describe, expect, it } from 'vitest'
import fixtureJson from './__fixtures__/free-fall-120-ticks.json'
import { rocketSimStateToThree, type RocketSimRigidBodyState } from './coordinates'
import { createPhysicsEngine, ZERO_CAR_CONTROLS } from './engine'

interface FixtureTick {
  tick: number
  pos: [number, number, number]
  rotForward: [number, number, number]
  rotRight: [number, number, number]
  rotUp: [number, number, number]
  vel: [number, number, number]
  angVel: [number, number, number]
  boost: number
  isOnGround: boolean
  isSupersonic: boolean
  isJumping: boolean
  hasJumped: boolean
  isFlipping: boolean
  hasFlipped: boolean
  hasDoubleJumped: boolean
}

interface Fixture {
  scenario: string
  rocketSimCommit: string
  tickRate: number
  ticks: FixtureTick[]
}

const fixture = fixtureJson as unknown as Fixture

const POSITION_TOLERANCE_SCENE = 1e-2
const VELOCITY_TOLERANCE_SCENE = 1e-2
// No rotation occurs anywhere in a pure free-fall scenario (zero angular
// velocity, no torque-producing input) — tolerance here is much tighter than
// a generic aerial-physics scenario would warrant.
const ANGLE_TOLERANCE_RAD = 1e-5

function quaternionAngularDistance(
  a: readonly [number, number, number, number],
  b: readonly [number, number, number, number],
): number {
  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]
  return 2 * Math.acos(Math.min(1, Math.abs(dot)))
}

function fixtureTickToRocketSimState(t: FixtureTick): RocketSimRigidBodyState {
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

describe('golden fixture: free-fall-120-ticks', () => {
  it('was generated against the pinned RocketSim commit', () => {
    expect(fixture.rocketSimCommit).toBe('c2baacb8f4b441dd8505e63c2aeb5a1679b60b02')
  })

  it('contains valid three-dimensional vectors for every tick', () => {
    for (const tick of fixture.ticks) {
      const vectors = [tick.pos, tick.rotForward, tick.rotRight, tick.rotUp, tick.vel, tick.angVel]

      for (const vector of vectors) {
        expect(vector).toHaveLength(3)
        expect(vector.every(Number.isFinite)).toBe(true)
      }
    }
  })

  it('is a genuine free-fall scenario (sanity-checks the fixture itself, not the engine)', () => {
    const first = fixture.ticks[0]
    const last = fixture.ticks[fixture.ticks.length - 1]
    expect(first).toBeDefined()
    expect(last).toBeDefined()
    expect(first!.pos[2]).toBeGreaterThan(1900) // starts high above the floor
    expect(last!.pos[2]).toBeLessThan(first!.pos[2]) // has fallen
    // Tick 0's isOnGround is a known stale artifact: RocketSim's CarState
    // defaults isOnGround=true at construction, and SetState() (used to set
    // the fixture's initial conditions) doesn't touch it — only a real
    // Step()'s wheel raycasts do (see engine.ts's setCarState doc comment).
    // So only ticks 1+ reflect actual contact state; tick 0 is excluded here
    // deliberately, not an oversight.
    expect(fixture.ticks.slice(1).every((t) => !t.isOnGround)).toBe(true) // never reaches the floor during the 120 real ticks
    expect(fixture.ticks).toHaveLength(121) // tick 0 (initial state) through tick 120
  })

  it("the WASM engine's tick-by-tick trajectory matches the native-RocketSim fixture", async () => {
    const engine = await createPhysicsEngine(fixture.tickRate)
    try {
      const carId = engine.spawnCarOctane()
      const initialTick = fixture.ticks[0]
      expect(initialTick).toBeDefined()
      // RocketSim's own `AddCar` default spawn pose is not what the fixture's
      // initial conditions describe — this must be set explicitly via
      // `setCarState`, matching exactly what the native harness did when it
      // generated the fixture (see scripts/physics/native-harness/main.cpp
      // and scripts/physics/common/PhysicsWorldSetup.h). Skipping this would
      // silently compare against the wrong trajectory entirely.
      engine.setCarState(
        carId,
        rocketSimStateToThree(fixtureTickToRocketSimState(initialTick!)),
        initialTick!.boost,
      )
      engine.setCarControls(carId, ZERO_CAR_CONTROLS)

      for (const expectedTick of fixture.ticks) {
        if (expectedTick.tick > 0) engine.step(1)

        const actual = engine.getCarTelemetry(carId)
        const expectedScene = rocketSimStateToThree(fixtureTickToRocketSimState(expectedTick))

        for (let axis = 0; axis < 3; axis++) {
          expect(Math.abs(actual.position[axis]! - expectedScene.position[axis]!)).toBeLessThan(
            POSITION_TOLERANCE_SCENE,
          )
          expect(
            Math.abs(actual.linearVelocity[axis]! - expectedScene.linearVelocity[axis]!),
          ).toBeLessThan(VELOCITY_TOLERANCE_SCENE)
        }

        const angularDistance = quaternionAngularDistance(
          actual.orientation.quaternion,
          expectedScene.orientation.quaternion,
        )
        expect(angularDistance).toBeLessThan(ANGLE_TOLERANCE_RAD)

        expect(actual.isOnGround).toBe(expectedTick.isOnGround)
      }
    } finally {
      engine.dispose()
    }
  })
})
