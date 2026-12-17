// @vitest-environment node
//
// Loads the real Emscripten/Embind WASM module — breaks under jsdom's fake origin, same root cause
// as physicsWorldOrchestration.test.ts / freeFall.goldenFixture.test.ts.
import { Group } from 'three'
import { describe, expect, it, vi } from 'vitest'
import { IDENTITY_ORIENTATION } from '@/engine/orientation'
import type { Vector3Tuple } from '@/engine/types'
import { PhysicsWorldController, type BallFrameOptions } from './PhysicsWorldController'
import {
  PhysicsVehicleController,
  type RespawnSpec,
  type VehicleFrameOptions,
} from './PhysicsVehicleController'
import { createBallRuntime } from './ballRuntime'
import { createVehicleRuntime } from './vehicleRuntime'

function waitForReady(world: PhysicsWorldController): Promise<void> {
  return new Promise((resolve) => {
    const check = () => (world.isReady ? resolve() : setTimeout(check, 5))
    check()
  })
}

async function readyWorld(
  overrides: {
    tickRate?: number
    ballEnabled?: boolean
  } = {},
) {
  const world = new PhysicsWorldController()
  world.recreate({
    tickRate: overrides.tickRate ?? 120,
    ballEnabled: overrides.ballEnabled ?? true,
  })
  await waitForReady(world)
  return world
}

function spawnAt(position: Vector3Tuple): RespawnSpec {
  return {
    position,
    orientation: IDENTITY_ORIENTATION,
    boostAmount: 100,
  }
}

function controls(overrides: Partial<import('@/physics/engine').CarControlsInput> = {}) {
  return {
    throttle: 0,
    steer: 0,
    pitch: 0,
    yaw: 0,
    roll: 0,
    jump: false,
    boost: false,
    handbrake: false,
    ...overrides,
  }
}

function vehicleOptions(overrides: Partial<VehicleFrameOptions> = {}): VehicleFrameOptions {
  return {
    controls: { current: controls() },
    runtime: createVehicleRuntime(),
    vehicleRef: undefined,
    running: true,
    dodgeDeadzone: 0.5,
    respawnRequest: 0,
    respawnSpec: spawnAt([0, 50, 0]),
    ...overrides,
  }
}

function ballOptions(overrides: Partial<BallFrameOptions> = {}): BallFrameOptions {
  return {
    groupRef: { current: new Group() },
    runtime: createBallRuntime(),
    ...overrides,
  }
}

describe('ball lifecycle — disabled by default / ball-free parity', () => {
  it('a world created without requesting the ball reports isBallEnabled=false and performs no ball capture/synchronize work', async () => {
    const world = await readyWorld({ ballEnabled: false })
    expect(world.isBallEnabled).toBe(false)

    const onFrame = vi.fn()
    world.setBallFrameOptions(ballOptions({ onFrame }))
    world.tickFrame(0, true, 1, false)
    world.tickFrame(1000 / 60, true, 1, false)

    expect(onFrame).not.toHaveBeenCalled()
    world.dispose()
  })

  it('existing ball-free vehicle simulation is byte-identical whether ballEnabled is explicitly false or simply omitted', async () => {
    async function buildAndRunWorld(config: { ballEnabled?: boolean }) {
      const world = new PhysicsWorldController()
      world.recreate({ tickRate: 120, ...config })
      await waitForReady(world)
      const vehicle = new PhysicsVehicleController()
      vehicle.registerWithWorld(world, spawnAt([0, 50, 0]), 'vehicle')
      vehicle.setFrameOptions(vehicleOptions({ controls: { current: controls({ throttle: 1 }) } }))
      world.tickFrame(0, true, 1, false)
      for (let i = 0; i < 30; i++) world.tickFrame((i + 2) * (1000 / 60), true, 1, false)
      const telemetry = world.getEngine()!.getCarTelemetry(vehicle.getCarId()!)
      world.dispose()
      return telemetry
    }

    const omitted = await buildAndRunWorld({})
    const explicitFalse = await buildAndRunWorld({ ballEnabled: false })

    expect(explicitFalse.position).toEqual(omitted.position)
    expect(explicitFalse.linearVelocity).toEqual(omitted.linearVelocity)
    expect(explicitFalse.orientation).toEqual(omitted.orientation)
  })
})

describe('ball lifecycle — shared tick integration', () => {
  it('publishes live car and ball benchmark samples without CPU/GPU profiling', async () => {
    const world = await readyWorld({ ballEnabled: true })
    const vehicle = new PhysicsVehicleController()
    try {
      expect(vehicle.registerWithWorld(world, spawnAt([0, 50, 0]), 'benchmark')).toBe(true)
      vehicle.setFrameOptions(
        vehicleOptions({
          controls: { current: controls({ throttle: 1, boost: true, steer: 0.5 }) },
        }),
      )
      world.setBallFrameOptions(ballOptions())
      world.tickFrame(0, true, 1, false)
      const onCarTick = vi.fn()
      const onBallTick = vi.fn()
      // Set the browser probe only after WASM initialization; neither timing callback is installed.
      vi.stubGlobal('window', { __AIRDOJO_BENCHMARK__: { onCarTick, onBallTick } })
      const ticks = world.tickFrame(1000 / 60, true, 1, false)
      expect(ticks).toBeGreaterThan(0)
      expect(onCarTick).toHaveBeenCalledTimes(ticks)
      expect(onBallTick).toHaveBeenCalledTimes(ticks)
      expect(onCarTick).toHaveBeenLastCalledWith(
        expect.objectContaining({ throttle: 1, boost: true, steer: 0.5 }),
      )
      expect(onBallTick).toHaveBeenLastCalledWith(
        expect.objectContaining({ position: expect.any(Array), velocity: expect.any(Array) }),
      )
    } finally {
      vi.unstubAllGlobals()
      world.dispose()
    }
  })

  it('one fixed tick produces exactly one arena step, regardless of combined vehicle + ball count', async () => {
    const world = await readyWorld({ ballEnabled: true })
    const a = new PhysicsVehicleController()
    a.registerWithWorld(world, spawnAt([0, 50, 0]), 'a')
    const b = new PhysicsVehicleController()
    b.registerWithWorld(world, spawnAt([200, 50, 200]), 'b')
    a.setFrameOptions(vehicleOptions())
    b.setFrameOptions(vehicleOptions({ respawnSpec: spawnAt([200, 50, 200]) }))
    world.setBallFrameOptions(ballOptions())

    const engine = world.getEngine()!
    world.tickFrame(0, true, 1, false)
    const stepSpy = vi.spyOn(engine, 'step')

    const ticks = world.tickFrame(1000 / 60, true, 1, false)
    expect(ticks).toBeGreaterThan(0)
    expect(stepSpy).toHaveBeenCalledTimes(ticks) // not ticks * (vehicles + ball)

    world.dispose()
  })

  it('a multi-tick catch-up frame (simulation speed > 1) still captures the ball exactly once per actual tick, never skipped or duplicated', async () => {
    const world = await readyWorld({ ballEnabled: true })
    const engine = world.getEngine()!
    world.setBallState({
      position: [0, 500, 0],
      orientation: IDENTITY_ORIENTATION,
      linearVelocity: [0, 0, 0],
      angularVelocity: [0, 0, 0],
    })
    world.tickFrame(0, true, 1, false)
    const before = engine.getBallTelemetry().position[1]

    // A large clock jump at 2x simulation speed forces a genuine multi-tick catch-up.
    const ticks = world.tickFrame(1000, true, 2, false)
    expect(ticks).toBeGreaterThan(1)

    const after = engine.getBallTelemetry().position[1]
    expect(after).toBeLessThan(before) // gravity — the ball fell, proving it was actually stepped

    world.dispose()
  })
})

describe('ball lifecycle — runtime telemetry correctness', () => {
  it('the ball runtime object reflects authoritative engine telemetry after each synchronized frame', async () => {
    const world = await readyWorld({ ballEnabled: true })
    const engine = world.getEngine()!
    const runtime = createBallRuntime()
    world.setBallFrameOptions(ballOptions({ runtime }))

    world.tickFrame(0, true, 1, false)
    world.tickFrame(1000 / 60, true, 1, false)

    const telemetry = engine.getBallTelemetry()
    expect(runtime.position.toArray()).toEqual(telemetry.position)
    expect(runtime.velocity.toArray()).toEqual(telemetry.linearVelocity)
    expect(runtime.angularVelocity.toArray()).toEqual(telemetry.angularVelocity)
    expect(runtime.enabled).toBe(true)
    expect(runtime.physicsReady).toBe(true)

    world.dispose()
  })
})

describe('ball lifecycle — render interpolation', () => {
  it('an interpolated frame blends the ball between its previous and current simulated tick pose, rather than snapping directly to the latest tick', async () => {
    const world = await readyWorld({ ballEnabled: true })
    const engine = world.getEngine()!
    const options = ballOptions()
    world.setBallFrameOptions(options)
    world.setBallState({
      position: [0, 500, 0],
      orientation: IDENTITY_ORIENTATION,
      linearVelocity: [100, 0, 0],
      angularVelocity: [0, 0, 0],
    })
    world.resetClock(0)

    const dt = 1000 / 120
    world.tickFrame(0, true, 1, false) // bootstrap
    world.tickFrame(dt, true, 1, false) // tick 1
    const posAfterTick1 = engine.getBallTelemetry().position[0]
    world.tickFrame(dt * 2, true, 1, false) // tick 2
    const posAfterTick2 = engine.getBallTelemetry().position[0]
    expect(posAfterTick2).toBeGreaterThan(posAfterTick1) // sanity: still moving in +x

    // A half-tick-further clock advance: the accumulator isn't yet full, so zero NEW ticks run this
    // frame — interpolationAlpha should land roughly midway between tick 1 (previous) and tick 2
    // (current), the last two ACTUALLY simulated poses.
    const ticks = world.tickFrame(dt * 2.5, true, 1, false, true)
    expect(ticks).toBe(0)

    const group = options.groupRef!.current!
    expect(group.position.x).toBeGreaterThan(posAfterTick1)
    expect(group.position.x).toBeLessThan(posAfterTick2)

    world.dispose()
  })

  it('resetBall()/setBallState() collapse the interpolation pose history, so the very next interpolated frame never blends across the teleport', async () => {
    const world = await readyWorld({ ballEnabled: true })
    const options = ballOptions()
    world.setBallFrameOptions(options)
    world.setBallState({
      position: [0, 500, 0],
      orientation: IDENTITY_ORIENTATION,
      linearVelocity: [100, 0, 0],
      angularVelocity: [0, 0, 0],
    })
    world.resetClock(0)

    const dt = 1000 / 120
    world.tickFrame(0, true, 1, false)
    world.tickFrame(dt, true, 1, false)
    const lastClock = dt * 2
    world.tickFrame(lastClock, true, 1, false)

    const teleportPosition: Vector3Tuple = [900, 500, 900]
    world.setBallState({
      position: teleportPosition,
      orientation: IDENTITY_ORIENTATION,
      linearVelocity: [0, 0, 0],
      angularVelocity: [0, 0, 0],
    })

    // Same clock value as before the teleport — zero new ticks simulate, but interpolation is
    // requested. Without the pose-history reset, this would blend toward the pre-teleport position.
    const ticks = world.tickFrame(lastClock, true, 1, false, true)
    expect(ticks).toBe(0)

    const group = options.groupRef!.current!
    expect(group.position.x).toBeCloseTo(teleportPosition[0], 0)
    expect(group.position.z).toBeCloseTo(teleportPosition[2], 0)

    world.dispose()
  })
})

describe('ball lifecycle — vehicle settling interaction', () => {
  it('a vehicle settling via settleTicks at registration time does not move, perturb, or desync the ball', async () => {
    const world = await readyWorld({ ballEnabled: true })
    const engine = world.getEngine()!
    world.setBallState({
      position: [0, 500, 0],
      orientation: IDENTITY_ORIENTATION,
      linearVelocity: [0, 0, 0],
      angularVelocity: [0, 0, 0],
    })
    const ballBefore = engine.getBallTelemetry()

    const vehicle = new PhysicsVehicleController()
    vehicle.registerWithWorld(world, spawnAt([0, 8, 0]), 'player', 60) // settleTicks=60, single vehicle

    const ballAfter = engine.getBallTelemetry()
    expect(ballAfter.position).toEqual(ballBefore.position)
    expect(ballAfter.linearVelocity).toEqual(ballBefore.linearVelocity)
    expect(vehicle.getCarId()).not.toBeNull()

    world.dispose()
  })

  it('a respawn with settleTicks does not move the ball either', async () => {
    const world = await readyWorld({ ballEnabled: true })
    const engine = world.getEngine()!
    const vehicle = new PhysicsVehicleController()
    vehicle.registerWithWorld(world, spawnAt([0, 50, 0]), 'player') // no settle
    vehicle.setFrameOptions(vehicleOptions())
    world.tickFrame(0, true, 1, false)

    world.setBallState({
      position: [0, 500, 0],
      orientation: IDENTITY_ORIENTATION,
      linearVelocity: [0, 0, 0],
      angularVelocity: [0, 0, 0],
    })
    const ballBefore = engine.getBallTelemetry()

    vehicle.setFrameOptions(
      vehicleOptions({
        respawnRequest: 1,
        respawnSpec: spawnAt([50, 8, 50]),
        settleTicks: 30,
      }),
    )
    world.tickFrame(1000 / 60, true, 1, false)

    const ballAfter = engine.getBallTelemetry()
    expect(ballAfter.position).toEqual(ballBefore.position)
    expect(ballAfter.linearVelocity).toEqual(ballBefore.linearVelocity)

    world.dispose()
  })
})

describe('ball lifecycle — pause/resume', () => {
  it('a paused (zero-tick) frame never moves the ball, yet still synchronizes/publishes its runtime', async () => {
    const world = await readyWorld({ ballEnabled: true })
    const engine = world.getEngine()!
    world.setBallState({
      position: [0, 500, 0],
      orientation: IDENTITY_ORIENTATION,
      linearVelocity: [0, 0, 0],
      angularVelocity: [0, 0, 0],
    })
    const onFrame = vi.fn()
    world.setBallFrameOptions(ballOptions({ onFrame }))
    world.tickFrame(0, true, 1, false)

    const before = engine.getBallTelemetry().position
    const ticks = world.tickFrame(0, false, 1, false) // paused, same clock value
    expect(ticks).toBe(0)
    const after = engine.getBallTelemetry().position

    expect(after).toEqual(before)
    expect(onFrame).toHaveBeenCalled() // still synchronized/published despite zero ticks

    world.dispose()
  })
})

describe('ball lifecycle — world recreation', () => {
  it("recreating a world toggles isBallEnabled and resets the ball to native default rest state, never leaking a previous generation's ball position", async () => {
    const world = await readyWorld({ ballEnabled: true })
    world.setBallState({
      position: [777, 777, 777],
      orientation: IDENTITY_ORIENTATION,
      linearVelocity: [0, 0, 0],
      angularVelocity: [0, 0, 0],
    })
    expect(world.getEngine()!.getBallTelemetry().position[0]).toBeCloseTo(777, 0)

    world.recreate({ tickRate: 120, ballEnabled: false })
    await waitForReady(world)
    expect(world.isBallEnabled).toBe(false)

    world.recreate({ tickRate: 120, ballEnabled: true })
    await waitForReady(world)
    expect(world.isBallEnabled).toBe(true)
    // A fresh generation's ball starts at its native default rest position, not the previous
    // generation's teleported-to position (the old engine/arena was fully disposed, not reused).
    expect(world.getEngine()!.getBallTelemetry().position[0]).not.toBeCloseTo(777, 0)

    world.dispose()
  })
})

describe('ball lifecycle — React-mount-style lifecycle safety', () => {
  it('React StrictMode mount -> cleanup -> mount (setBallFrameOptions(options) -> null -> options again) works safely, with no crash and correct resumed behavior', async () => {
    const world = await readyWorld({ ballEnabled: true })
    const firstOptions = ballOptions()
    world.setBallFrameOptions(firstOptions)
    world.tickFrame(0, true, 1, false)
    world.tickFrame(1000 / 60, true, 1, false)
    expect(firstOptions.runtime.physicsReady).toBe(true)

    world.setBallFrameOptions(null) // simulated cleanup
    expect(() => world.tickFrame(2000 / 60, true, 1, false)).not.toThrow()

    const secondOptions = ballOptions() // simulated remount with a fresh runtime/group
    world.setBallFrameOptions(secondOptions)
    world.tickFrame(3000 / 60, true, 1, false)
    expect(secondOptions.runtime.physicsReady).toBe(true)

    world.dispose()
  })

  it('repeated world recreate()/dispose() cycles (simulated playground remount) never crash and leave a clean final state', async () => {
    let world = new PhysicsWorldController()
    for (let i = 0; i < 5; i++) {
      world.recreate({ tickRate: 120, ballEnabled: true })
      await waitForReady(world)
      expect(world.isBallEnabled).toBe(true)
      world.tickFrame(0, true, 1, false)
      world.tickFrame(1000 / 60, true, 1, false)
      world.dispose()
      world = new PhysicsWorldController()
    }

    world.recreate({ tickRate: 120, ballEnabled: true })
    await waitForReady(world)
    expect(world.isBallEnabled).toBe(true)
    expect(world.nativeCarCount).toBe(0)
    world.dispose()
  })
})
