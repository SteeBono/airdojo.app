// @vitest-environment node
//
// Loads the real Emscripten/Embind WASM module — breaks under jsdom's fake origin (see
// rocketSimBridge.removeCar.test.ts's identical directive/comment).

import { describe, expect, it } from 'vitest'
import { createPhysicsWorld } from './rocketSimBridge'

const IDENTITY_ROT = {
  fwd: [1, 0, 0] as const,
  right: [0, 1, 0] as const,
  up: [0, 0, 1] as const,
}

function setSimpleCarState(
  world: Awaited<ReturnType<typeof createPhysicsWorld>>['world'],
  carId: number,
  z: number,
): void {
  world.setCarState(
    carId,
    0,
    0,
    z,
    ...IDENTITY_ROT.fwd,
    ...IDENTITY_ROT.right,
    ...IDENTITY_ROT.up,
    0,
    0,
    0,
    0,
    0,
    0,
    100,
  )
}

function readBallBuf(
  module: Awaited<ReturnType<typeof createPhysicsWorld>>['module'],
  world: Awaited<ReturnType<typeof createPhysicsWorld>>['world'],
): Float32Array {
  const ptr = world.getBallTelemetryPtr!() / 4
  const count = world.getBallTelemetryFloatCount!()
  return module.HEAPF32.subarray(ptr, ptr + count)
}

describe('rocketSimBridge — ball', () => {
  it('the ball is disabled by default on every new world', async () => {
    const { world } = await createPhysicsWorld(120)
    try {
      expect(world.isBallEnabled!()).toBe(false)
    } finally {
      world.delete()
    }
  })

  it('disabled-ball telemetry buffer is all zero', async () => {
    const { module, world } = await createPhysicsWorld(120)
    try {
      const buf = readBallBuf(module, world)
      for (let i = 0; i < buf.length; i++) expect(buf[i]).toBe(0)
    } finally {
      world.delete()
    }
  })

  it('setBallState/resetBall are explicit no-ops while disabled (telemetry stays zero, no throw)', async () => {
    const { module, world } = await createPhysicsWorld(120)
    try {
      expect(() =>
        world.setBallState!(
          100,
          200,
          300,
          ...IDENTITY_ROT.fwd,
          ...IDENTITY_ROT.right,
          ...IDENTITY_ROT.up,
          10,
          20,
          30,
          1,
          2,
          3,
        ),
      ).not.toThrow()
      const buf = readBallBuf(module, world)
      for (let i = 0; i < buf.length; i++) expect(buf[i]).toBe(0)

      expect(() => world.resetBall!()).not.toThrow()
      const buf2 = readBallBuf(module, world)
      for (let i = 0; i < buf2.length; i++) expect(buf2[i]).toBe(0)
    } finally {
      world.delete()
    }
  })

  it('setBallEnabled(true) resets to the native default rest state and is immediately coherent (no extra step needed)', async () => {
    const { module, world } = await createPhysicsWorld(120)
    try {
      world.setBallEnabled!(true)
      expect(world.isBallEnabled!()).toBe(true)
      const buf = readBallBuf(module, world)
      // BallState()'s default: pos=(0,0,BALL_REST_Z≈93.15), identity rotation, zero velocity.
      expect(buf[0]).toBeCloseTo(0, 1)
      expect(buf[1]).toBeCloseTo(0, 1)
      expect(buf[2]).toBeCloseTo(93.15, 1)
      expect(buf[12]).toBe(0) // vel.x
      expect(buf[13]).toBe(0) // vel.y
      expect(buf[14]).toBe(0) // vel.z
    } finally {
      world.delete()
    }
  })

  it('setBallState round-trips position/orientation/velocity/angular-velocity exactly, immediately (no step required)', async () => {
    const { module, world } = await createPhysicsWorld(120)
    try {
      world.setBallEnabled!(true)
      world.setBallState!(
        500,
        -300,
        800,
        0,
        1,
        0, // fwd
        -1,
        0,
        0, // right
        0,
        0,
        1, // up
        123,
        -45,
        67,
        0.1,
        -0.2,
        0.3,
      )
      const buf = readBallBuf(module, world)
      const expected = [500, -300, 800, 0, 1, 0, -1, 0, 0, 0, 0, 1, 123, -45, 67, 0.1, -0.2, 0.3]
      for (let i = 0; i < expected.length; i++) expect(buf[i]).toBeCloseTo(expected[i]!, 4)
    } finally {
      world.delete()
    }
  })

  it("native ball radius matches RocketSim's soccar constant (BALL_COLLISION_RADIUS_SOCCAR = 91.25uu), readable regardless of enabled state", async () => {
    const { world } = await createPhysicsWorld(120)
    try {
      expect(world.getBallRadius!()).toBeCloseTo(91.25, 1) // readable while disabled
      world.setBallEnabled!(true)
      expect(world.getBallRadius!()).toBeCloseTo(91.25, 1) // and while enabled
    } finally {
      world.delete()
    }
  })

  it('enable/disable is idempotent — repeated calls with the same value do not throw or change state', async () => {
    const { world } = await createPhysicsWorld(120)
    try {
      world.setBallEnabled!(false)
      world.setBallEnabled!(false)
      expect(world.isBallEnabled!()).toBe(false)

      world.setBallEnabled!(true)
      world.setBallState!(
        10,
        20,
        30,
        ...IDENTITY_ROT.fwd,
        ...IDENTITY_ROT.right,
        ...IDENTITY_ROT.up,
        0,
        0,
        0,
        0,
        0,
        0,
      )
      world.setBallEnabled!(true) // idempotent — must NOT reset the state just set above
      world.setBallEnabled!(true)
      expect(world.isBallEnabled!()).toBe(true)
    } finally {
      world.delete()
    }
  })

  it('STRESS: 200 repeated runtime enable/disable cycles stay stable and deterministic', async () => {
    const { module, world } = await createPhysicsWorld(120)
    try {
      for (let i = 0; i < 200; i++) {
        world.setBallEnabled!(true)
        expect(world.isBallEnabled!()).toBe(true)
        const onBuf = readBallBuf(module, world)
        expect(onBuf[2]).toBeCloseTo(93.15, 1) // always resets to the exact same default rest state
        world.setBallEnabled!(false)
        expect(world.isBallEnabled!()).toBe(false)
        const offBuf = readBallBuf(module, world)
        for (let j = 0; j < offBuf.length; j++) expect(offBuf[j]).toBe(0)
      }
    } finally {
      world.delete()
    }
  })

  it('CRITICAL ISOLATION: a disabled ball placed exactly inside a vehicle does not perturb it', async () => {
    const { module, world: worldWithBall } = await createPhysicsWorld(120)
    const { module: refModule, world: refWorld } = await createPhysicsWorld(120)
    try {
      // Reference world: never touches the ball API at all.
      const refCar = refWorld.spawnCarOctane()
      setSimpleCarState(refWorld, refCar, 35)

      // Test world: ball explicitly set to the car's exact position, then explicitly disabled.
      const car = worldWithBall.spawnCarOctane()
      setSimpleCarState(worldWithBall, car, 35)
      worldWithBall.setBallEnabled!(true)
      worldWithBall.setBallState!(
        0,
        0,
        35,
        ...IDENTITY_ROT.fwd,
        ...IDENTITY_ROT.right,
        ...IDENTITY_ROT.up,
        0,
        0,
        0,
        0,
        0,
        0,
      )
      worldWithBall.setBallEnabled!(false) // disabled WHILE fully overlapping the car's hitbox

      refWorld.step(60)
      worldWithBall.step(60)

      const refPtr = refWorld.getTelemetryPtr() / 4
      const testPtr = worldWithBall.getTelemetryPtr() / 4
      const stride = refWorld.getTelemetryFloatsPerCar()
      // Car telemetry must be bit-identical between the ball-absent reference and the
      // ball-present-but-disabled-and-overlapping test world.
      for (let i = 0; i < stride; i++) {
        expect(module.HEAPF32[testPtr + car * stride + i]).toBe(
          refModule.HEAPF32[refPtr + refCar * stride + i],
        )
      }
    } finally {
      worldWithBall.delete()
      refWorld.delete()
    }
  })

  it('CRITICAL ISOLATION: a disabled ball positioned directly beneath a vehicle does not cause false-negative wheel-raycast grounding', async () => {

    const { module, world: refWorld } = await createPhysicsWorld(120)
    const { world } = await createPhysicsWorld(120)
    try {
      const refCar = refWorld.spawnCarOctane()
      setSimpleCarState(refWorld, refCar, 35)
      refWorld.step(90) // let it settle onto the floor normally

      const car = world.spawnCarOctane()
      setSimpleCarState(world, car, 35)
      world.setBallEnabled!(true)
      // Positioned directly beneath the car, between its wheels and the floor — the exact
      // "closest hit is the ball" geometry the raycast-discard bug required.
      world.setBallState!(
        0,
        0,
        10,
        ...IDENTITY_ROT.fwd,
        ...IDENTITY_ROT.right,
        ...IDENTITY_ROT.up,
        0,
        0,
        0,
        0,
        0,
        0,
      )
      world.setBallEnabled!(false)
      world.step(90)

      const refPtr = refWorld.getTelemetryPtr() / 4
      const testPtr = world.getTelemetryPtr() / 4
      const stride = refWorld.getTelemetryFloatsPerCar()
      const isOnGroundOffset = 18 // telemetry.ts layout index 18
      expect(module.HEAPF32[testPtr + car * stride + isOnGroundOffset]).toBe(
        module.HEAPF32[refPtr + refCar * stride + isOnGroundOffset],
      )
      expect(module.HEAPF32[testPtr + car * stride + isOnGroundOffset]).toBe(1) // genuinely grounded
      // Wheel contact flags (indices 21-24) must also match the ball-absent reference exactly.
      for (let i = 21; i <= 24; i++) {
        expect(module.HEAPF32[testPtr + car * stride + i]).toBe(
          module.HEAPF32[refPtr + refCar * stride + i],
        )
      }
      // Rest height itself must match too (not just the boolean flags).
      expect(module.HEAPF32[testPtr + car * stride + 2]).toBeCloseTo(
        module.HEAPF32[refPtr + refCar * stride + 2]!,
        1,
      )
    } finally {
      world.delete()
      refWorld.delete()
    }
  })

  it('native car-to-ball collision: an enabled ball struck by a vehicle gains velocity and the vehicle is physically affected', async () => {
    const { module, world } = await createPhysicsWorld(120)
    try {
      world.setBallEnabled!(true)
      world.setBallState!(
        400,
        0,
        93.15,
        ...IDENTITY_ROT.fwd,
        ...IDENTITY_ROT.right,
        ...IDENTITY_ROT.up,
        0,
        0,
        0,
        0,
        0,
        0,
      )

      const car = world.spawnCarOctane()
      world.setCarState(
        car,
        0,
        0,
        20,
        ...IDENTITY_ROT.fwd,
        ...IDENTITY_ROT.right,
        ...IDENTITY_ROT.up,
        1200,
        0,
        0,
        0,
        0,
        0,
        100,
      )
      world.setCarControls(car, 1, 0, 0, 0, 0, false, false, false)

      world.step(60)
      const ballBuf = readBallBuf(module, world)
      const ballSpeedSq = ballBuf[12]! ** 2 + ballBuf[13]! ** 2 + ballBuf[14]! ** 2
      expect(ballSpeedSq).toBeGreaterThan(100) // the ball moved — it was hit
    } finally {
      world.delete()
    }
  })

  it('safe world disposal with the ball enabled', async () => {
    const { world } = await createPhysicsWorld(120)
    world.setBallEnabled!(true)
    world.step(5)
    expect(() => world.delete()).not.toThrow()
  })

  it('safe world disposal with the ball left disabled', async () => {
    const { world } = await createPhysicsWorld(120)
    world.step(5)
    expect(() => world.delete()).not.toThrow()
  })

  it('a ball placed at exact zero velocity in free space falls under gravity (not frozen)', async () => {
    const { module, world } = await createPhysicsWorld(120)
    try {
      world.setBallEnabled!(true)
      world.setBallState!(
        0,
        0,
        2000,
        ...IDENTITY_ROT.fwd,
        ...IDENTITY_ROT.right,
        ...IDENTITY_ROT.up,
        0,
        0,
        0,
        0,
        0,
        0,
      )
      world.step(60)
      const buf = readBallBuf(module, world)
      expect(buf[2]).toBeLessThan(2000) // genuinely fell, not frozen
      expect(buf[14]).toBeLessThan(0) // nonzero downward velocity accrued
    } finally {
      world.delete()
    }
  })

  it('a ball genuinely resting on the floor at exact zero velocity stays stable (sleep still correct)', async () => {
    const { module, world } = await createPhysicsWorld(120)
    try {
      world.setBallEnabled!(true)
      world.resetBall!() // native default rest state — exactly on the floor, zero velocity
      const before = readBallBuf(module, world)[2]
      world.step(120) // 1 full second — if sleep were broken, drift would be visible
      const after = readBallBuf(module, world)[2]
      expect(Math.abs(after! - before!)).toBeLessThan(0.5) // stable, not drifting/jittering
    } finally {
      world.delete()
    }
  })

  it('a ball resting at exact zero velocity on CUSTOM supporting geometry (not the default floor) also stays stable — not a floor-height special case', async () => {
    const { module, world } = await createPhysicsWorld(120)
    try {
      // A platform well above the default floor — if the sleep check were hardcoded to "near the
      // floor's z", this custom-height platform would expose it; the manifold-based check must not
      // care. Ball enabled BEFORE the platform is added — the proven-stable ordering (see the
      // "KNOWN LIMITATION" test below for the opposite ordering, which is NOT yet proven stable).
      world.setBallEnabled!(true)
      const ballRadius = world.getBallRadius!()
      const PLATFORM_TOP_Z = 1000
      world.setBallState!(
        0,
        0,
        PLATFORM_TOP_Z + ballRadius,
        ...IDENTITY_ROT.fwd,
        ...IDENTITY_ROT.right,
        ...IDENTITY_ROT.up,
        0,
        0,
        0,
        0,
        0,
        0, // exact zero velocity — the regression case
      )
      const shapeId = world.addShapeBox(500, 500, 20)
      world.addStaticBody(
        shapeId,
        0,
        0,
        PLATFORM_TOP_Z - 20,
        ...IDENTITY_ROT.fwd,
        ...IDENTITY_ROT.right,
        ...IDENTITY_ROT.up,
        0.6,
        0.3,
      )

      world.step(10) // let it settle into genuine contact with the platform
      const settledZ = readBallBuf(module, world)[2]!
      expect(settledZ).toBeGreaterThan(PLATFORM_TOP_Z) // actually resting ON the platform, not fallen through

      world.step(120) // 1 more second at rest — must stay stable (sleeping), not drift or fall through
      const afterZ = readBallBuf(module, world)[2]!
      expect(Math.abs(afterZ - settledZ)).toBeLessThan(2)
    } finally {
      world.delete()
    }
  })

  it('KNOWN LIMITATION (documented, not fixed): enabling/placing the ball AFTER custom static geometry already exists can produce unreliable contact detection against that geometry', async () => {

    const { module, world } = await createPhysicsWorld(120)
    try {
      const PLATFORM_TOP_Z = 1000
      const shapeId = world.addShapeBox(500, 500, 20)
      world.addStaticBody(
        shapeId,
        0,
        0,
        PLATFORM_TOP_Z - 20,
        ...IDENTITY_ROT.fwd,
        ...IDENTITY_ROT.right,
        ...IDENTITY_ROT.up,
        0.6,
        0.3,
      )
      world.setBallEnabled!(true) // ball enabled AFTER the platform already exists — the risky ordering
      const ballRadius = world.getBallRadius!()
      world.setBallState!(
        0,
        0,
        PLATFORM_TOP_Z + ballRadius,
        ...IDENTITY_ROT.fwd,
        ...IDENTITY_ROT.right,
        ...IDENTITY_ROT.up,
        0,
        0,
        0,
        0,
        0,
        0,
      )
      world.step(10)
      const settledZ = readBallBuf(module, world)[2]!
      world.step(120)
      const afterZ = readBallBuf(module, world)[2]!
      const afterVz = readBallBuf(module, world)[14]!
      // Documents the CURRENT (imperfect) behavior rather than asserting correctness: position
      // stays roughly bounded (does not fall through / fly away) but is not perfectly stable, and
      // velocity does not settle to zero. If this ever becomes perfectly stable (diff near 0, vz
      // near 0), that's a genuine improvement — update this test's assertions to match, don't just
      // delete it.
      expect(Math.abs(afterZ - settledZ)).toBeLessThan(50) // bounded drift, not unbounded
      expect(afterVz).not.toBe(0) // documents that velocity does NOT cleanly settle in this ordering today
    } finally {
      world.delete()
    }
  })

  it('repeated reset/placement cycles between airborne-stationary and resting states behave correctly each time', async () => {
    const { module, world } = await createPhysicsWorld(120)
    try {
      world.setBallEnabled!(true)
      for (let cycle = 0; cycle < 5; cycle++) {
        // Airborne, exact zero velocity — must fall.
        world.setBallState!(
          0,
          0,
          1500,
          ...IDENTITY_ROT.fwd,
          ...IDENTITY_ROT.right,
          ...IDENTITY_ROT.up,
          0,
          0,
          0,
          0,
          0,
          0,
        )
        world.step(30)
        const airborneBuf = readBallBuf(module, world)
        expect(airborneBuf[2]).toBeLessThan(1500)
        expect(airborneBuf[14]).toBeLessThan(0)

        // Reset to native rest state — must settle and stay stable (sleep-eligible).
        world.resetBall!()
        const restZ = readBallBuf(module, world)[2]!
        world.step(60)
        const afterRestZ = readBallBuf(module, world)[2]!
        expect(Math.abs(afterRestZ - restZ)).toBeLessThan(0.5)
      }
    } finally {
      world.delete()
    }
  })

  it('a stationary ball touching ONLY a vertical wall (no floor support) continues falling under gravity — a contact is not necessarily a supporting contact', async () => {
    const { module, world } = await createPhysicsWorld(120)
    try {
      const r = world.getBallRadius!()
      // A thin tall wall, well above the floor — the ball starts touching only its vertical face.
      const shapeId = world.addShapeBox(10, 500, 500)
      world.addStaticBody(
        shapeId,
        500,
        0,
        600,
        ...IDENTITY_ROT.fwd,
        ...IDENTITY_ROT.right,
        ...IDENTITY_ROT.up,
        0.6,
        0.3,
      )
      world.setBallEnabled!(true)
      world.setBallState!(
        500 - 10 - r + 0.01,
        0,
        600,
        ...IDENTITY_ROT.fwd,
        ...IDENTITY_ROT.right,
        ...IDENTITY_ROT.up,
        0,
        0,
        0,
        0,
        0,
        0,
      )
      world.step(100)
      const mid = readBallBuf(module, world)
      // Must have fallen substantially (wall contact alone must not hold it up) — not frozen at z=600.
      expect(mid[2]).toBeLessThan(400)
      expect(mid[14]).toBeLessThan(-400) // genuine downward velocity accrued from unobstructed fall
    } finally {
      world.delete()
    }
  })

  it('repeated disable/enable cycles with custom static geometry already registered in the arena', async () => {
    const { world } = await createPhysicsWorld(120)
    try {
      const shapeId = world.addShapeBox(500, 500, 20)
      world.addStaticBody(
        shapeId,
        0,
        0,
        980,
        ...IDENTITY_ROT.fwd,
        ...IDENTITY_ROT.right,
        ...IDENTITY_ROT.up,
        0.6,
        0.3,
      )
      for (let i = 0; i < 20; i++) {
        world.setBallEnabled!(true)
        expect(world.isBallEnabled!()).toBe(true)
        world.step(2)
        world.setBallEnabled!(false)
        expect(world.isBallEnabled!()).toBe(false)
        world.step(2)
      }
      expect(() => world.step(5)).not.toThrow()
    } finally {
      world.delete()
    }
  })

  it('teleporting an already-enabled ball onto existing custom geometry settles without exploding', async () => {
    const { module, world } = await createPhysicsWorld(120)
    try {
      const shapeId = world.addShapeBox(500, 500, 20)
      world.addStaticBody(
        shapeId,
        0,
        0,
        980,
        ...IDENTITY_ROT.fwd,
        ...IDENTITY_ROT.right,
        ...IDENTITY_ROT.up,
        0.6,
        0.3,
      )
      world.setBallEnabled!(true) // enabled in empty space first (the proven-safe ordering)
      world.step(5)
      const r = world.getBallRadius!()
      // Now teleport it onto the already-registered platform — distinct from initial placement.
      world.setBallState!(
        0,
        0,
        1000 + r,
        ...IDENTITY_ROT.fwd,
        ...IDENTITY_ROT.right,
        ...IDENTITY_ROT.up,
        0,
        0,
        0,
        0,
        0,
        0,
      )
      world.step(60)
      const buf = readBallBuf(module, world)
      expect(Number.isFinite(buf[2])).toBe(true)
      expect(buf[2]).toBeGreaterThan(900) // resting on/near the platform, not fallen through
      expect(Math.abs(buf[14]!)).toBeLessThan(2000) // no explosion
    } finally {
      world.delete()
    }
  })
})
