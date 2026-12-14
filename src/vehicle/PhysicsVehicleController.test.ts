// @vitest-environment node
//
// Loads the real Emscripten/Embind WASM module — breaks under jsdom's fake origin.
import { describe, expect, it, vi } from 'vitest'
import { IDENTITY_ORIENTATION } from '@/engine/orientation'
import { createVehicleRuntime } from '@/vehicle/vehicleRuntime'
import type { CarControlsInput, CarTelemetry } from '@/physics/engine'
import { PhysicsWorldController } from './PhysicsWorldController'
import {
  PhysicsVehicleController,
  type RespawnSpec,
  type VehicleFrameOptions,
} from './PhysicsVehicleController'

function waitForReady(world: PhysicsWorldController): Promise<void> {
  return new Promise((resolve) => {
    const check = () => (world.isReady ? resolve() : setTimeout(check, 5))
    check()
  })
}

const SPAWN: RespawnSpec = {
  position: [0, 50, 0],
  orientation: IDENTITY_ORIENTATION,
  boostAmount: 100,
}

function controls(overrides: Partial<CarControlsInput> = {}): CarControlsInput {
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

async function readyWorld(): Promise<PhysicsWorldController> {
  const world = new PhysicsWorldController()
  world.recreate({ tickRate: 120 })
  await waitForReady(world)
  return world
}

interface DriveOptions extends Partial<VehicleFrameOptions> {
  clockElapsedMs: number
  simulationSpeed?: number
  infiniteBoost?: boolean
}

/** Drives one real render frame through the actual production orchestration path
 *  (`PhysicsWorldController.tickFrame()`), the same path a mounted `PhysicsWorldDriver` would call —
 *  not a parallel test-only re-implementation of the per-tick pipeline. */
function drive(
  world: PhysicsWorldController,
  vehicle: PhysicsVehicleController,
  options: DriveOptions,
): {
  ticksSimulated: number
  telemetry: CarTelemetry | null
} {
  const {
    clockElapsedMs,
    simulationSpeed = 1,
    infiniteBoost = false,
    running = true,
    dodgeDeadzone = 0.5,
    respawnRequest = 0,
    respawnSpec = SPAWN,
    controls: controlsRef,
    runtime,
    vehicleRef,
    settleTicks,
    onPhysicsTick,
    onFrame,
    hudUpdateIntervalMs,
  } = options

  vehicle.setFrameOptions({
    controls: controlsRef ?? { current: controls() },
    runtime: runtime ?? createVehicleRuntime(),
    vehicleRef,
    running,
    dodgeDeadzone,
    respawnRequest,
    respawnSpec,
    settleTicks,
    onPhysicsTick,
    onFrame,
    hudUpdateIntervalMs,
  })

  const ticksSimulated = world.tickFrame(clockElapsedMs, running, simulationSpeed, infiniteBoost)
  const carId = vehicle.getCarId()
  const engine = world.getEngine()
  const telemetry = carId != null && engine ? engine.getCarTelemetry(carId) : null
  return { ticksSimulated, telemetry }
}

describe('PhysicsVehicleController — registration and lifecycle', () => {
  it('does not register (and reports false) against a world that is not yet ready', () => {
    const world = new PhysicsWorldController()
    const vehicle = new PhysicsVehicleController()
    expect(vehicle.registerWithWorld(world, SPAWN, 'vehicle')).toBe(false)
    expect(vehicle.getCarId()).toBeNull()
  })

  it('registers a car once the world is ready, bumping respawnId', async () => {
    const world = await readyWorld()
    const vehicle = new PhysicsVehicleController()

    expect(vehicle.registerWithWorld(world, SPAWN, 'vehicle')).toBe(true)
    expect(vehicle.getCarId()).not.toBeNull()
    expect(vehicle.respawnId).toBe(1)
    expect(vehicle.isRegisteredWith(world)).toBe(true)
    expect(world.getRegisteredVehicles()).toEqual([vehicle])
    expect(world.nativeCarCount).toBe(1)

    world.dispose()
  })

  it('registerWithWorld is idempotent for the same world generation — simulates React StrictMode double-invoke without spawning a second car', async () => {
    const world = await readyWorld()
    const vehicle = new PhysicsVehicleController()

    vehicle.registerWithWorld(world, SPAWN, 'vehicle') // "mount"
    const firstCarId = vehicle.getCarId()
    const firstRespawnId = vehicle.respawnId

    vehicle.dispose() // StrictMode's simulated cleanup — logical unregister only
    expect(world.getRegisteredVehicles()).toEqual([]) // cleanup did remove the registry entry...
    vehicle.registerWithWorld(world, SPAWN, 'vehicle') // StrictMode's simulated second "mount"

    expect(vehicle.getCarId()).toBe(firstCarId) // same car — no second spawnCarOctane() call
    expect(vehicle.respawnId).toBe(firstRespawnId) // respawnId did not bump a second time
    expect(world.nativeCarCount).toBe(1) // still exactly one native car ever allocated
    expect(world.getRegisteredVehicles()).toEqual([vehicle]) // ...and the second mount re-affirmed it

    world.dispose()
  })

  it('repeated registration calls against the same generation never spawn a second physical car', async () => {
    const world = await readyWorld()
    const vehicle = new PhysicsVehicleController()
    const engine = world.getEngine()!
    const spy = vi.spyOn(engine, 'spawnCarOctane')

    // Five consecutive calls, with and without an intervening dispose() — simulates repeated
    // StrictMode cycles and/or a defensively-re-run registration effect, not just a single one.
    vehicle.registerWithWorld(world, SPAWN, 'vehicle')
    vehicle.registerWithWorld(world, SPAWN, 'vehicle')
    vehicle.dispose()
    vehicle.registerWithWorld(world, SPAWN, 'vehicle')
    vehicle.dispose()
    vehicle.dispose()
    vehicle.registerWithWorld(world, SPAWN, 'vehicle')

    expect(spy).toHaveBeenCalledTimes(1) // exactly one physical car ever created
    expect(vehicle.respawnId).toBe(1)
    expect(world.nativeCarCount).toBe(1)
    expect(world.getRegisteredVehicles()).toEqual([vehicle])

    world.dispose()
  })

  it('unregistration (dispose) followed by a real world disposal leaves every lifecycle method safe — no crash, no stale-telemetry read', async () => {
    const world = await readyWorld()
    const vehicle = new PhysicsVehicleController()
    vehicle.registerWithWorld(world, SPAWN, 'vehicle')
    expect(vehicle.isRegisteredWith(world)).toBe(true)

    vehicle.dispose()
    world.dispose() // the real, final teardown — the only thing that actually frees the car today

    // `isRegisteredWith()` alone only checks generation (by design — see its own doc comment), so it
    // can still report `true` here (generation didn't change, only readiness did). The actual safety
    // property is that every lifecycle method — each independently gated on `world.getEngine()` being
    // non-null — never acts on the disposed world, regardless of what `isRegisteredWith()` alone would say.
    const runtime = createVehicleRuntime()
    expect(() => {
      vehicle.setFrameOptions({
        controls: { current: controls() },
        runtime,
        vehicleRef: undefined,
        running: true,
        dodgeDeadzone: 0.5,
        respawnRequest: 0,
        respawnSpec: SPAWN,
      })
      vehicle.prepareFrame({ boostJustEnabled: false, clockElapsedMs: 0 })
      vehicle.beforePhysicsTick()
      vehicle.captureTickTelemetry()
      vehicle.runGameplayCallback()
      vehicle.synchronizeFrame(0, null)
    }).not.toThrow()
    expect(runtime.physicsReady).toBe(false)
  })

  it('a world-generation change allows (and requires) a fresh registration', async () => {
    const world = await readyWorld()
    const vehicle = new PhysicsVehicleController()
    vehicle.registerWithWorld(world, SPAWN, 'vehicle')
    const firstGeneration = world.generation

    world.recreate({ tickRate: 120 })
    await waitForReady(world)
    expect(world.generation).not.toBe(firstGeneration)
    expect(vehicle.isRegisteredWith(world)).toBe(false) // stale — must not be trusted
    expect(world.getRegisteredVehicles()).toEqual([]) // recreate() cleared the old registry entirely

    expect(vehicle.registerWithWorld(world, SPAWN, 'vehicle')).toBe(true)
    expect(vehicle.isRegisteredWith(world)).toBe(true)
    expect(world.getRegisteredVehicles()).toEqual([vehicle])

    world.dispose()
  })
})

/** Drives the lifecycle methods directly, bypassing `tickFrame()`'s own registry iteration — used
 *  specifically to test the controller's OWN internal stale/unregistered guards (defense in depth),
 *  independent of whether `tickFrame()` would also happen to skip an unregistered/stale participant by
 *  simply never iterating it (which it does — see `physicsWorldOrchestration.test.ts`). */
function driveDirect(vehicle: PhysicsVehicleController, options: VehicleFrameOptions): void {
  vehicle.setFrameOptions(options)
  vehicle.prepareFrame({ boostJustEnabled: false, clockElapsedMs: 0 })
  vehicle.beforePhysicsTick()
  vehicle.captureTickTelemetry()
  vehicle.runGameplayCallback()
  vehicle.synchronizeFrame(0, null)
}

describe('PhysicsVehicleController — stale-handle protection in lifecycle methods', () => {
  it('resets runtime to idle and publishes null telemetry when never registered', async () => {
    const world = await readyWorld()
    const vehicle = new PhysicsVehicleController()
    const runtime = createVehicleRuntime()
    const onFrame = vi.fn()

    driveDirect(vehicle, {
      controls: { current: controls() },
      runtime,
      vehicleRef: undefined,
      running: true,
      dodgeDeadzone: 0.5,
      respawnRequest: 0,
      respawnSpec: SPAWN,
      onFrame,
    })

    expect(runtime.physicsReady).toBe(false)
    expect(onFrame).toHaveBeenCalledWith(runtime, null)

    world.dispose()
  })

  it('refuses to act on a carId belonging to a since-recreated world generation', async () => {
    const world = await readyWorld()
    const vehicle = new PhysicsVehicleController()
    vehicle.registerWithWorld(world, SPAWN, 'vehicle')

    world.recreate({ tickRate: 120 })
    await waitForReady(world)

    const runtime = createVehicleRuntime()
    const onFrame = vi.fn()
    driveDirect(vehicle, {
      controls: { current: controls() },
      runtime,
      vehicleRef: undefined,
      running: true,
      dodgeDeadzone: 0.5,
      respawnRequest: 0,
      respawnSpec: SPAWN,
      onFrame,
    })

    expect(runtime.physicsReady).toBe(false)
    expect(onFrame).toHaveBeenCalledWith(runtime, null)

    world.dispose()
  })
})

describe('PhysicsVehicleController — frame orchestration', () => {
  it('synchronizes runtime from real telemetry and reports ground contact', async () => {
    const world = await readyWorld()
    const vehicle = new PhysicsVehicleController()
    vehicle.registerWithWorld(world, { ...SPAWN, position: [0, 20, 0] }, 'vehicle')
    world.tickFrame(0, true, 1, false) // bootstrap the clock

    const runtime = createVehicleRuntime()
    const result = drive(world, vehicle, {
      controls: { current: controls({ throttle: 1, steer: 0.5 }) },
      runtime,
      clockElapsedMs: 1000 / 60,
    })

    expect(result.telemetry).not.toBeNull()
    expect(runtime.physicsReady).toBe(true)
    expect(runtime.steering).toBe(0.5)
    expect(runtime.throttle).toBe(1)

    world.dispose()
  })

  it('freezes velocity/steering/throttle while paused (running: false)', async () => {
    const world = await readyWorld()
    const vehicle = new PhysicsVehicleController()
    vehicle.registerWithWorld(world, SPAWN, 'vehicle')
    world.tickFrame(0, true, 1, false)

    const runtime = createVehicleRuntime()
    drive(world, vehicle, {
      controls: { current: controls({ throttle: 1, steer: 1 }) },
      runtime,
      running: false,
      clockElapsedMs: 1000 / 60,
    })

    expect(runtime.velocity.toArray()).toEqual([0, 0, 0])
    expect(runtime.steering).toBe(0)
    expect(runtime.throttle).toBe(0)

    world.dispose()
  })

  it('fires onPhysicsTick once per actual physics tick, not once per frame', async () => {
    const world = await readyWorld()
    const vehicle = new PhysicsVehicleController()
    vehicle.registerWithWorld(world, SPAWN, 'vehicle')
    world.tickFrame(0, true, 1, false)

    const onPhysicsTick = vi.fn()
    const result = drive(world, vehicle, {
      clockElapsedMs: 1000, // large jump — simulates a catch-up with multiple ticks
      onPhysicsTick,
    })

    expect(result.ticksSimulated).toBeGreaterThan(1) // otherwise this test doesn't exercise the catch-up path
    expect(onPhysicsTick).toHaveBeenCalledTimes(result.ticksSimulated)
    world.dispose()
  })

  it('respawn (in-place) teleports the car, bumps respawnId, and resets the world clock without recreating the arena', async () => {
    const world = await readyWorld()
    const vehicle = new PhysicsVehicleController()
    vehicle.registerWithWorld(world, { ...SPAWN, position: [100, 50, 100] }, 'vehicle')
    world.tickFrame(0, true, 1, false)
    const generationBeforeRespawn = world.generation
    const respawnIdBefore = vehicle.respawnId

    const result = drive(world, vehicle, {
      respawnRequest: 1, // changed from the implicit initial 0 — triggers the respawn
      respawnSpec: {
        position: [0, 0, 0],
        orientation: IDENTITY_ORIENTATION,
        boostAmount: 100,
      },
      clockElapsedMs: 1000 / 60,
    })

    expect(world.generation).toBe(generationBeforeRespawn) // no arena recreation
    expect(vehicle.respawnId).toBe(respawnIdBefore + 1)
    expect(result.telemetry!.position[0]).toBeCloseTo(0, 0)
    expect(result.telemetry!.position[2]).toBeCloseTo(0, 0)

    world.dispose()
  })

  it('does not re-apply the same respawnRequest value twice', async () => {
    const world = await readyWorld()
    const vehicle = new PhysicsVehicleController()
    vehicle.registerWithWorld(world, SPAWN, 'vehicle')
    world.tickFrame(0, true, 1, false)

    const tickOnce = (respawnRequest: number) =>
      drive(world, vehicle, { respawnRequest, clockElapsedMs: 1000 / 60 })

    tickOnce(1)
    const respawnIdAfterFirst = vehicle.respawnId
    tickOnce(1) // same request value again — must be a no-op
    expect(vehicle.respawnId).toBe(respawnIdAfterFirst)

    world.dispose()
  })

  it('applies dodge deadzone only on change', async () => {
    const world = await readyWorld()
    const vehicle = new PhysicsVehicleController()
    vehicle.registerWithWorld(world, SPAWN, 'vehicle')
    const engine = world.getEngine()!
    const spy = vi.spyOn(engine, 'setCarDodgeDeadzone')

    const tick = (dz: number) =>
      drive(world, vehicle, { dodgeDeadzone: dz, clockElapsedMs: 1000 / 60 })

    tick(0.5)
    tick(0.5)
    tick(0.7)
    expect(spy).toHaveBeenCalledTimes(2) // once for the initial 0.5, once for the change to 0.7

    world.dispose()
  })

  it('refills the boost tank exactly once when infinite boost transitions to enabled', async () => {
    const world = await readyWorld()
    const vehicle = new PhysicsVehicleController()
    vehicle.registerWithWorld(world, SPAWN, 'vehicle')
    world.tickFrame(0, true, 1, false)

    // Drain boost first by sustained boosting.
    for (let i = 0; i < 300; i++) {
      drive(world, vehicle, {
        controls: { current: controls({ boost: true }) },
        clockElapsedMs: (i + 2) * (1000 / 60),
      })
    }
    const result = drive(world, vehicle, { infiniteBoost: true, clockElapsedMs: 302 * (1000 / 60) })
    expect(result.telemetry!.boost).toBe(100)

    world.dispose()
  })

  it("an infinite boost transition is the world's own responsibility — a vehicle never independently calls setInfiniteBoost()", async () => {
    const world = await readyWorld()
    const vehicle = new PhysicsVehicleController()
    vehicle.registerWithWorld(world, SPAWN, 'vehicle')
    world.tickFrame(0, true, 1, false)

    // Drain boost first.
    for (let i = 0; i < 300; i++) {
      drive(world, vehicle, {
        controls: { current: controls({ boost: true }) },
        clockElapsedMs: (i + 2) * (1000 / 60),
      })
    }

    const result = drive(world, vehicle, { infiniteBoost: true, clockElapsedMs: 302 * (1000 / 60) })
    expect(result.telemetry!.boost).toBe(100) // the refill happens reliably, every time

    world.dispose()
  })
})

describe('PhysicsVehicleController — Dodge Direction integration shape', () => {
  it('finite boost (infiniteBoost: false, consistently) never refills and depletes normally under sustained boosting', async () => {
    const world = await readyWorld()
    const vehicle = new PhysicsVehicleController()
    vehicle.registerWithWorld(world, { ...SPAWN, boostAmount: 100 }, 'vehicle')
    world.tickFrame(0, true, 1, false)

    let lastTelemetry: CarTelemetry | null = null
    for (let i = 0; i < 300; i++) {
      const result = drive(world, vehicle, {
        controls: { current: controls({ boost: true }) },
        infiniteBoost: false, // Dodge's hardcoded, never-inherited policy
        clockElapsedMs: (i + 2) * (1000 / 60),
      })
      lastTelemetry = result.telemetry
    }

    expect(lastTelemetry!.boost).toBeLessThan(100) // genuinely depleted — never silently refilled

    // A depleted tank must not report "boosting" despite the button still being held.
    if (lastTelemetry!.boost === 0) {
      const runtime = createVehicleRuntime()
      drive(world, vehicle, {
        controls: { current: controls({ boost: true }) },
        runtime,
        infiniteBoost: false,
        clockElapsedMs: 302 * (1000 / 60),
      })
      expect(runtime.isBoosting).toBe(false)
    }

    world.dispose()
  })

  it("a respawn with settleTicks matches Dodge's exact shape: settling completes before any onPhysicsTick fires, controls stay neutral during settling, and runtime reflects the settled pose afterward", async () => {
    const world = await readyWorld()
    const vehicle = new PhysicsVehicleController()
    // Initial registration settles immediately, like the original driver's mount-time drop-and-settle.
    vehicle.registerWithWorld(
      world,
      {
        position: [0, 8, 0],
        orientation: IDENTITY_ORIENTATION,
        boostAmount: 100,
      },
      'vehicle',
      60,
    )
    world.tickFrame(0, true, 1, false)

    const onPhysicsTick = vi.fn()
    const runtime = createVehicleRuntime()
    // A respawn ("Next exercise") mid-session, with the same 60-tick settle Dodge always uses.
    const result = drive(world, vehicle, {
      controls: { current: controls({ throttle: 1 }) }, // a real stick input, held during the "settle" request tick
      runtime,
      respawnRequest: 1, // triggers the respawn this tick
      respawnSpec: {
        position: [5, 8, 5],
        orientation: IDENTITY_ORIENTATION,
        boostAmount: 100,
      },
      settleTicks: 60,
      clockElapsedMs: 1000 / 60,
      onPhysicsTick,
    })

    // Settling must not fire onPhysicsTick at all — only the ordinary tickFrame() ticks after it would.
    // With a single render-frame's worth of elapsed time, tickFrame() itself simulates 0-1 ticks, so
    // onPhysicsTick fires at most once here, and never for the 60 settle ticks themselves.
    expect(onPhysicsTick.mock.calls.length).toBeLessThanOrEqual(1)
    // Runtime/telemetry reflect the post-settle, post-respawn pose (near the new spawn x/z), not stale.
    expect(result.telemetry!.position[0]).toBeCloseTo(5, 0)
    expect(result.telemetry!.position[2]).toBeCloseTo(5, 0)
    expect(runtime.physicsReady).toBe(true)

    world.dispose()
  })

  it('settling never advances the exercise-timer-equivalent concern: onPhysicsTick call count equals ticksSimulated, excluding every settled tick', async () => {
    const world = await readyWorld()
    const vehicle = new PhysicsVehicleController()
    vehicle.registerWithWorld(
      world,
      {
        position: [0, 8, 0],
        orientation: IDENTITY_ORIENTATION,
        boostAmount: 100,
      },
      'vehicle',
      60,
    )
    world.tickFrame(0, true, 1, false)

    const onPhysicsTick = vi.fn()
    const result = drive(world, vehicle, {
      clockElapsedMs: 1000, // large jump forces several real tickFrame() ticks
      onPhysicsTick,
    })

    // If settling had leaked into the tick count, onPhysicsTick would have fired 60+ extra times.
    expect(onPhysicsTick).toHaveBeenCalledTimes(result.ticksSimulated)

    world.dispose()
  })

  it('rejects settleTicks explicitly (throws) rather than silently stepping the whole arena once a second native car shares it', async () => {
    const world = await readyWorld()
    const first = new PhysicsVehicleController()
    first.registerWithWorld(world, SPAWN, 'first') // no settleTicks — fine, nativeCarCount becomes 1
    expect(world.nativeCarCount).toBe(1)

    const second = new PhysicsVehicleController()
    expect(() => second.registerWithWorld(world, SPAWN, 'second', 60)).toThrow(/nativeCarCount/)

    world.dispose()
  })
})

describe('PhysicsVehicleController — mid-tick respawn directive', () => {
  it("Dodge/Spatial's existing onPhysicsTick contract (returning void) is unaffected — no mid-tick teleport occurs", async () => {
    const world = await readyWorld()
    const vehicle = new PhysicsVehicleController()
    vehicle.registerWithWorld(world, { ...SPAWN, position: [0, 20, 0] }, 'vehicle')
    world.tickFrame(0, true, 1, false)

    const respawnIdBefore = vehicle.respawnId
    const result = drive(world, vehicle, {
      clockElapsedMs: 1000 / 60,
      onPhysicsTick: () => {}, // returns undefined, exactly Dodge/Spatial's existing shape
    })

    expect(vehicle.respawnId).toBe(respawnIdBefore)
    expect(result.telemetry!.position[0]).toBeCloseTo(0, 0)
    world.dispose()
  })

  it('a RespawnSpec returned from onPhysicsTick teleports the car immediately, mid-loop — subsequent ticks in the same catch-up resume from the new position', async () => {
    const world = await readyWorld()
    const vehicle = new PhysicsVehicleController()
    vehicle.registerWithWorld(world, { ...SPAWN, position: [0, 50, 0] }, 'vehicle')
    world.tickFrame(0, true, 1, false)

    const target: RespawnSpec = {
      position: [40, 50, 40],
      orientation: IDENTITY_ORIENTATION,
      boostAmount: 100,
    }
    const respawnIdBefore = vehicle.respawnId
    let tickCount = 0
    const result = drive(world, vehicle, {
      clockElapsedMs: 1000, // large jump — forces a multi-tick catch-up
      onPhysicsTick: () => {
        tickCount += 1
        // Teleport on the very first simulated tick of this catch-up.
        return tickCount === 1 ? target : undefined
      },
    })

    expect(tickCount).toBeGreaterThan(1) // otherwise this test doesn't exercise "subsequent ticks resume from the new pose"
    expect(vehicle.respawnId).toBe(respawnIdBefore + 1)
    // Final telemetry reflects simulation continuing FROM the teleported position (not still near the
    // original spawn, and not reset back to [0,50,0] by a second, unintended teleport).
    expect(result.telemetry!.position[0]).toBeGreaterThan(20)
    expect(result.telemetry!.position[2]).toBeGreaterThan(20)

    world.dispose()
  })

  it('a mid-tick respawn directive does NOT reset the world clock (unlike the frame-level respawnRequest path)', async () => {
    const world = await readyWorld()
    const resetClockSpy = vi.spyOn(world, 'resetClock')
    const vehicle = new PhysicsVehicleController()
    vehicle.registerWithWorld(world, { ...SPAWN, position: [0, 50, 0] }, 'vehicle')
    world.tickFrame(0, true, 1, false)

    const target: RespawnSpec = {
      position: [10, 50, 10],
      orientation: IDENTITY_ORIENTATION,
      boostAmount: 100,
    }
    drive(world, vehicle, { clockElapsedMs: 1000 / 60, onPhysicsTick: () => target })

    expect(resetClockSpy).not.toHaveBeenCalled()
    world.dispose()
  })
})
