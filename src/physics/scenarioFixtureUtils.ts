import { expect } from 'vitest'
import { rocketSimStateToThree, type RocketSimRigidBodyState } from './coordinates'
import { createPhysicsEngine, type CarControlsInput } from './engine'
import { createPhysicsWorld, type EmbindModule, type EmbindPhysicsWorld } from './rocketSimBridge'
import {
  readCarIsOnGround,
  readCarIsSupersonic,
  readCarJumpDodgeState,
  readCarTelemetry,
  readCarWheelsWithContact,
} from './telemetry'

export interface FixtureTick {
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
  wheelsWithContact: [boolean, boolean, boolean, boolean]
}

export interface Fixture {
  scenario: string
  rocketSimCommit: string
  tickRate: number
  ticks: FixtureTick[]
}

/** Mirrors scripts/physics/scenarios/*.json's sparse control-sequence format — see scripts/physics/native-harness/main.cpp's own doc comment for the exact "applies from fromTick until the next entry" semantics this replicates. */
export interface ScenarioControlEntry extends CarControlsInput {
  fromTick: number
}

export interface ScenarioInitialCar {
  pos: [number, number, number]
  vel: [number, number, number]
  rotForward: [number, number, number]
  rotRight: [number, number, number]
  rotUp: [number, number, number]
  angVel: [number, number, number]
  boost: number
}

export interface Scenario {
  scenario: string
  tickRate: number
  ticks: number
  initialCar: ScenarioInitialCar
  controlSequence: ScenarioControlEntry[]
}

export function fixtureTickToRocketSimState(t: FixtureTick): RocketSimRigidBodyState {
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

function initialCarToRocketSimState(ic: ScenarioInitialCar): RocketSimRigidBodyState {
  return fixtureTickToRocketSimState({
    ...ic,
    // fixtureTickToRocketSimState only reads the fields below; the rest are
    // irrelevant placeholders to satisfy FixtureTick's shape.
    tick: 0,
    boost: ic.boost,
    isOnGround: false,
    isSupersonic: false,
    isJumping: false,
    hasJumped: false,
    isFlipping: false,
    hasFlipped: false,
    hasDoubleJumped: false,
    wheelsWithContact: [false, false, false, false],
  })
}

export function quaternionAngularDistance(
  a: readonly [number, number, number, number],
  b: readonly [number, number, number, number],
): number {
  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]
  return 2 * Math.acos(Math.min(1, Math.abs(dot)))
}

/**
 * Resolves which `CarControlsInput` is active at a given tick, per the
 * sparse "applies from fromTick onward" convention — mirrors
 * scripts/physics/native-harness/main.cpp's `applyControlsForTick` exactly
 * (including the critical detail that for fixture tick K>0, the controls
 * active *for that tick's Step()* are resolved at K, not K-1 — see
 * `runScenarioAgainstFixture` below for where this is applied).
 */
export function resolveControlsAtTick(
  sequence: readonly ScenarioControlEntry[],
  tick: number,
): CarControlsInput {
  let active: ScenarioControlEntry = sequence[0]!
  for (const entry of sequence) {
    if (entry.fromTick <= tick) active = entry
    else break
  }
  return active
}

export interface FixtureTolerances {
  /** Scene units. */
  position: number
  /** Scene units/s. */
  velocity: number
  /** Radians, via quaternion angular distance. */
  angleRad: number
}

/**
 * Octane's wheel index convention (`Car::_BulletSetup`, `front = i<2`,
 * `left = i%2`): 0=front-right, 1=front-left, 2=back-right, 3=back-left.
 */
function withAxlePairSwapped(
  w: FixtureTick['wheelsWithContact'],
  axle: 'front' | 'back',
): FixtureTick['wheelsWithContact'] {
  const [a, b] = axle === 'front' ? [0, 1] : [2, 3]
  const swapped: [boolean, boolean, boolean, boolean] = [...w]
  swapped[a] = w[b]!
  swapped[b] = w[a]!
  return swapped
}

export interface RunScenarioOptions {
  wheelContactTransitionTicks?: readonly number[]
}

export async function runScenarioAgainstFixture(
  scenario: Scenario,
  fixture: Fixture,
  tolerances: FixtureTolerances,
  options: RunScenarioOptions = {},
): Promise<void> {
  const transitionTicks = new Set(options.wheelContactTransitionTicks ?? [])
  const engine = await createPhysicsEngine(fixture.tickRate)
  try {
    const carId = engine.spawnCarOctane()
    engine.setCarState(
      carId,
      rocketSimStateToThree(initialCarToRocketSimState(scenario.initialCar)),
      scenario.initialCar.boost,
    )

    for (let tickIndex = 0; tickIndex < fixture.ticks.length; tickIndex++) {
      const expectedTick = fixture.ticks[tickIndex]!
      if (expectedTick.tick > 0) {
        engine.setCarControls(
          carId,
          resolveControlsAtTick(scenario.controlSequence, expectedTick.tick),
        )
        engine.step(1)
      } else {
        engine.setCarControls(carId, resolveControlsAtTick(scenario.controlSequence, 0))
      }

      const actual = engine.getCarTelemetry(carId)
      const expectedScene = rocketSimStateToThree(fixtureTickToRocketSimState(expectedTick))
      const tickLabel = `tick ${expectedTick.tick}`

      for (let axis = 0; axis < 3; axis++) {
        expect(
          Math.abs(actual.position[axis]! - expectedScene.position[axis]!),
          `${tickLabel}: position[${axis}]`,
        ).toBeLessThan(tolerances.position)
        expect(
          Math.abs(actual.linearVelocity[axis]! - expectedScene.linearVelocity[axis]!),
          `${tickLabel}: linearVelocity[${axis}]`,
        ).toBeLessThan(tolerances.velocity)
      }

      const angularDistance = quaternionAngularDistance(
        actual.orientation.quaternion,
        expectedScene.orientation.quaternion,
      )
      expect(angularDistance, `${tickLabel}: orientation angular distance`).toBeLessThan(
        tolerances.angleRad,
      )

      expect(actual.isOnGround, `${tickLabel}: isOnGround`).toBe(expectedTick.isOnGround)
      expect(actual.isSupersonic, `${tickLabel}: isSupersonic`).toBe(expectedTick.isSupersonic)
      if (transitionTicks.has(expectedTick.tick)) {
        const candidates = [
          expectedTick.wheelsWithContact,
          fixture.ticks[tickIndex - 1]?.wheelsWithContact,
          fixture.ticks[tickIndex + 1]?.wheelsWithContact,
          withAxlePairSwapped(expectedTick.wheelsWithContact, 'front'),
          withAxlePairSwapped(expectedTick.wheelsWithContact, 'back'),
        ].filter((c): c is FixtureTick['wheelsWithContact'] => c !== undefined)
        const matchesAny = candidates.some(
          (c) =>
            c[0] === actual.wheelsWithContact[0] &&
            c[1] === actual.wheelsWithContact[1] &&
            c[2] === actual.wheelsWithContact[2] &&
            c[3] === actual.wheelsWithContact[3],
        )
        expect(
          matchesAny,
          `${tickLabel}: wheelsWithContact (±1 tick / axle-pair-swap) — got ${JSON.stringify(actual.wheelsWithContact)}, expected one of ${JSON.stringify(candidates)}`,
        ).toBe(true)
      } else {
        expect(actual.wheelsWithContact, `${tickLabel}: wheelsWithContact`).toEqual(
          expectedTick.wheelsWithContact,
        )
      }
      expect(actual.isJumping, `${tickLabel}: isJumping`).toBe(expectedTick.isJumping)
      expect(actual.hasJumped, `${tickLabel}: hasJumped`).toBe(expectedTick.hasJumped)
      expect(actual.isFlipping, `${tickLabel}: isFlipping`).toBe(expectedTick.isFlipping)
      expect(actual.hasFlipped, `${tickLabel}: hasFlipped`).toBe(expectedTick.hasFlipped)
      expect(actual.hasDoubleJumped, `${tickLabel}: hasDoubleJumped`).toBe(
        expectedTick.hasDoubleJumped,
      )
    }
  } finally {
    engine.dispose()
  }
}

export interface StaticGeometryEntry {
  type: 'box' | 'triangleMesh'
  pos: [number, number, number]
  rotForward: [number, number, number]
  rotRight: [number, number, number]
  rotUp: [number, number, number]
  friction: number
  restitution: number
  /** box only. */
  halfExtents?: [number, number, number]
  /** triangleMesh only, local space. */
  verts?: number[]
  /** triangleMesh only. */
  indices?: number[]
}

export interface WorldBoundsScenarioConfig {
  useCustomBroadphase?: boolean
  min?: [number, number, number]
  max?: [number, number, number]
  includeDefaultWalls?: boolean
  wallExtentX?: number
  wallHeight?: number
}

export interface ScenarioWithGeometry extends Scenario {
  staticGeometry?: StaticGeometryEntry[]
  worldBounds?: WorldBoundsScenarioConfig
}

/** Writes `floats` into the world's scratch buffer (growing it first) — mirrors nativeGeometryBridge.test.ts's identical local helper. */
function writeScratch(module: EmbindModule, world: EmbindPhysicsWorld, floats: number[]): void {
  world.ensureScratchFloats(floats.length)
  const view = new Float32Array(module.HEAPF32.buffer, world.getScratchPtr(), floats.length)
  view.set(floats)
}

function registerStaticGeometry(
  module: EmbindModule,
  world: EmbindPhysicsWorld,
  entries: readonly StaticGeometryEntry[],
): void {
  for (const g of entries) {
    if (g.type === 'box') {
      const [hx, hy, hz] = g.halfExtents!
      const shapeId = world.addShapeBox(hx, hy, hz)
      world.addStaticBody(
        shapeId,
        g.pos[0],
        g.pos[1],
        g.pos[2],
        ...g.rotForward,
        ...g.rotRight,
        ...g.rotUp,
        g.friction,
        g.restitution,
      )
    } else {
      // Triangle-mesh world transform must be baked into the vertex data itself (see
      // addShapeTriangleMesh's own doc comment — a real, empirically-confirmed RocketSim
      // broadphase bug) — the body is then always placed at the IDENTITY transform.
      writeScratch(module, world, [...g.verts!, ...g.indices!])
      const shapeId = world.addShapeTriangleMesh(
        g.verts!.length,
        g.indices!.length,
        g.pos[0],
        g.pos[1],
        g.pos[2],
        ...g.rotForward,
        ...g.rotRight,
        ...g.rotUp,
      )
      world.addStaticBody(shapeId, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, g.friction, g.restitution)
    }
  }
}

const DEFAULT_MIN: [number, number, number] = [-5600, -6000, 0]
const DEFAULT_MAX: [number, number, number] = [5600, 6000, 2200]

/**
 * Same contract as `runScenarioAgainstFixture`, but operates at the raw `EmbindPhysicsWorld` layer
 * (same one `nativeGeometryBridge.test.ts` uses) instead of through `engine.ts`'s higher-level API,
 * so it can register a scenario's own `staticGeometry` and pass `worldBounds` through to world
 * creation — neither of which `engine.ts`'s `PhysicsEngine` interface exposes an ad-hoc way to do
 * (it only loads geometry via a full `NativeMapDefinitionV1`). Tick-order (apply this tick's
 * controls, then step, then read telemetry) exactly mirrors both `runScenarioAgainstFixture` and
 * `scripts/physics/native-harness/main.cpp`'s own `applyControlsForTick`/`Step`/`WriteTickEntry`
 * sequence.
 */
export async function runScenarioAgainstFixtureWithGeometry(
  scenario: ScenarioWithGeometry,
  fixture: Fixture,
  tolerances: FixtureTolerances,
  options: RunScenarioOptions = {},
): Promise<void> {
  const transitionTicks = new Set(options.wheelContactTransitionTicks ?? [])
  const wb = scenario.worldBounds
  const { module, world } = await createPhysicsWorld(
    fixture.tickRate,
    wb
      ? {
          useCustomBroadphase: wb.useCustomBroadphase ?? true,
          min: wb.min ?? DEFAULT_MIN,
          max: wb.max ?? DEFAULT_MAX,
          includeDefaultWalls: wb.includeDefaultWalls ?? true,
          wallExtentX: wb.wallExtentX ?? 4096,
          wallHeight: wb.wallHeight ?? 2048,
        }
      : undefined,
  )
  try {
    registerStaticGeometry(module, world, scenario.staticGeometry ?? [])
    const carId = world.spawnCarOctane()
    const ic = scenario.initialCar
    world.setCarState(
      carId,
      ic.pos[0],
      ic.pos[1],
      ic.pos[2],
      ic.rotForward[0],
      ic.rotForward[1],
      ic.rotForward[2],
      ic.rotRight[0],
      ic.rotRight[1],
      ic.rotRight[2],
      ic.rotUp[0],
      ic.rotUp[1],
      ic.rotUp[2],
      ic.vel[0],
      ic.vel[1],
      ic.vel[2],
      ic.angVel[0],
      ic.angVel[1],
      ic.angVel[2],
      ic.boost,
    )

    const ptr = world.getTelemetryPtr()

    for (let tickIndex = 0; tickIndex < fixture.ticks.length; tickIndex++) {
      const expectedTick = fixture.ticks[tickIndex]!
      if (expectedTick.tick > 0) {
        const c = resolveControlsAtTick(scenario.controlSequence, expectedTick.tick)
        world.setCarControls(
          carId,
          c.throttle,
          c.steer,
          c.pitch,
          c.yaw,
          c.roll,
          c.jump,
          c.boost,
          c.handbrake,
        )
        world.step(1)
      } else {
        const c = resolveControlsAtTick(scenario.controlSequence, 0)
        world.setCarControls(
          carId,
          c.throttle,
          c.steer,
          c.pitch,
          c.yaw,
          c.roll,
          c.jump,
          c.boost,
          c.handbrake,
        )
      }

      const rsState = readCarTelemetry(module.HEAPF32, ptr, 0)
      const actualScene = rocketSimStateToThree(rsState)
      const isOnGround = readCarIsOnGround(module.HEAPF32, ptr, 0)
      const isSupersonic = readCarIsSupersonic(module.HEAPF32, ptr, 0)
      const wheelsWithContact = readCarWheelsWithContact(module.HEAPF32, ptr, 0)
      const jumpDodge = readCarJumpDodgeState(module.HEAPF32, ptr, 0)

      const expectedScene = rocketSimStateToThree(fixtureTickToRocketSimState(expectedTick))
      const tickLabel = `tick ${expectedTick.tick}`

      for (let axis = 0; axis < 3; axis++) {
        expect(
          Math.abs(actualScene.position[axis]! - expectedScene.position[axis]!),
          `${tickLabel}: position[${axis}]`,
        ).toBeLessThan(tolerances.position)
        expect(
          Math.abs(actualScene.linearVelocity[axis]! - expectedScene.linearVelocity[axis]!),
          `${tickLabel}: linearVelocity[${axis}]`,
        ).toBeLessThan(tolerances.velocity)
      }

      const angularDistance = quaternionAngularDistance(
        actualScene.orientation.quaternion,
        expectedScene.orientation.quaternion,
      )
      expect(angularDistance, `${tickLabel}: orientation angular distance`).toBeLessThan(
        tolerances.angleRad,
      )

      expect(isOnGround, `${tickLabel}: isOnGround`).toBe(expectedTick.isOnGround)
      expect(isSupersonic, `${tickLabel}: isSupersonic`).toBe(expectedTick.isSupersonic)
      if (transitionTicks.has(expectedTick.tick)) {
        const candidates = [
          expectedTick.wheelsWithContact,
          fixture.ticks[tickIndex - 1]?.wheelsWithContact,
          fixture.ticks[tickIndex + 1]?.wheelsWithContact,
          withAxlePairSwapped(expectedTick.wheelsWithContact, 'front'),
          withAxlePairSwapped(expectedTick.wheelsWithContact, 'back'),
        ].filter((c): c is FixtureTick['wheelsWithContact'] => c !== undefined)
        const matchesAny = candidates.some(
          (c) =>
            c[0] === wheelsWithContact[0] &&
            c[1] === wheelsWithContact[1] &&
            c[2] === wheelsWithContact[2] &&
            c[3] === wheelsWithContact[3],
        )
        expect(
          matchesAny,
          `${tickLabel}: wheelsWithContact (±1 tick / axle-pair-swap) — got ${JSON.stringify(wheelsWithContact)}, expected one of ${JSON.stringify(candidates)}`,
        ).toBe(true)
      } else {
        expect(wheelsWithContact, `${tickLabel}: wheelsWithContact`).toEqual(
          expectedTick.wheelsWithContact,
        )
      }
      expect(jumpDodge.isJumping, `${tickLabel}: isJumping`).toBe(expectedTick.isJumping)
      expect(jumpDodge.hasJumped, `${tickLabel}: hasJumped`).toBe(expectedTick.hasJumped)
      expect(jumpDodge.isFlipping, `${tickLabel}: isFlipping`).toBe(expectedTick.isFlipping)
      expect(jumpDodge.hasFlipped, `${tickLabel}: hasFlipped`).toBe(expectedTick.hasFlipped)
      expect(jumpDodge.hasDoubleJumped, `${tickLabel}: hasDoubleJumped`).toBe(
        expectedTick.hasDoubleJumped,
      )
    }
  } finally {
    world.delete()
  }
}
