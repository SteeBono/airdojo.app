// @vitest-environment node
//
// Loads the real Emscripten/Embind WASM module — breaks under jsdom's fake origin.
import { describe, expect, it, vi } from 'vitest'
import { IDENTITY_ORIENTATION } from '@/engine/orientation'
import type { CarControlsInput } from '@/physics/engine'
import { PhysicsWorldController } from './PhysicsWorldController'
import {
  PhysicsVehicleController,
  type RespawnSpec,
  type VehicleFrameOptions,
} from './PhysicsVehicleController'
import { createVehicleRuntime } from './vehicleRuntime'

function waitForReady(world: PhysicsWorldController): Promise<void> {
  return new Promise((resolve) => {
    const check = () => (world.isReady ? resolve() : setTimeout(check, 5))
    check()
  })
}

async function readyWorld(tickRate = 120): Promise<PhysicsWorldController> {
  const world = new PhysicsWorldController()
  world.recreate({ tickRate })
  await waitForReady(world)
  return world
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

function spawnAt(position: [number, number, number]): RespawnSpec {
  return {
    position,
    orientation: IDENTITY_ORIENTATION,
    boostAmount: 100,
  }
}

function baseOptions(overrides: Partial<VehicleFrameOptions> = {}): VehicleFrameOptions {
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

async function registerTwoVehicles(
  world: PhysicsWorldController,
): Promise<[PhysicsVehicleController, PhysicsVehicleController]> {
  const a = new PhysicsVehicleController()
  a.registerWithWorld(world, spawnAt([0, 50, 0]), 'a')
  const b = new PhysicsVehicleController()
  b.registerWithWorld(world, spawnAt([200, 50, 200]), 'b')
  return [a, b]
}

describe('multi-vehicle orchestration — registration and identity', () => {
  it('two vehicles registered in one world have distinct native car identities and independent telemetry', async () => {
    const world = await readyWorld()
    const [a, b] = await registerTwoVehicles(world)

    expect(a.getCarId()).not.toBeNull()
    expect(b.getCarId()).not.toBeNull()
    expect(a.getCarId()).not.toBe(b.getCarId())
    expect(world.getRegisteredVehicles()).toEqual([a, b])
    expect(world.nativeCarCount).toBe(2)

    const engine = world.getEngine()!
    const telemetryA = engine.getCarTelemetry(a.getCarId()!)
    const telemetryB = engine.getCarTelemetry(b.getCarId()!)
    expect(telemetryA.position[0]).toBeCloseTo(0, 0)
    expect(telemetryB.position[0]).toBeCloseTo(200, 0)

    world.dispose()
  })
})

describe('multi-vehicle orchestration — deterministic tick ordering', () => {
  it('one fixed tick produces exactly one arena step, regardless of vehicle count', async () => {
    const world = await readyWorld()
    const [a, b] = await registerTwoVehicles(world)
    a.setFrameOptions(baseOptions())
    b.setFrameOptions(baseOptions())

    const engine = world.getEngine()!
    world.tickFrame(0, true, 1, false) // bootstrap the clock
    const stepSpy = vi.spyOn(engine, 'step')

    const ticks = world.tickFrame(1000 / 60, true, 1, false)
    expect(ticks).toBeGreaterThan(0)
    expect(stepSpy).toHaveBeenCalledTimes(ticks) // not ticks * vehicleCount

    world.dispose()
  })

  it("applies every registered vehicle's controls before the arena steps, for every actual physics tick", async () => {
    const world = await readyWorld()
    const [a, b] = await registerTwoVehicles(world)
    a.setFrameOptions(baseOptions())
    b.setFrameOptions(baseOptions())

    const engine = world.getEngine()!
    world.tickFrame(0, true, 1, false)
    const setControlsSpy = vi.spyOn(engine, 'setCarControls')
    const stepSpy = vi.spyOn(engine, 'step')

    world.tickFrame(1000 / 60, true, 1, false)

    const firstStepOrder = stepSpy.mock.invocationCallOrder[0]!
    const controlsBeforeFirstStep = setControlsSpy.mock.invocationCallOrder.filter(
      (order) => order < firstStepOrder,
    ).length
    expect(controlsBeforeFirstStep).toBeGreaterThanOrEqual(2) // both A and B, before ANY step

    world.dispose()
  })

  it('every registered vehicle receives its own physics-tick callback for every applicable tick, in registration order, per tick', async () => {
    const world = await readyWorld()
    const [a, b] = await registerTwoVehicles(world)
    const log: string[] = []
    a.setFrameOptions(
      baseOptions({
        onPhysicsTick: () => {
          log.push('A')
        },
      }),
    )
    b.setFrameOptions(
      baseOptions({
        onPhysicsTick: () => {
          log.push('B')
        },
      }),
    )

    world.tickFrame(0, true, 1, false)
    const ticks = world.tickFrame(1000, true, 1, false) // large jump — forces multiple catch-up ticks

    expect(ticks).toBeGreaterThan(1)
    expect(log.length).toBe(ticks * 2)
    // Interleaved per tick (A,B,A,B,...) — NOT batched by vehicle (A,A,...,B,B,...). This is what
    // "deterministic tick ordering" means: every vehicle finishes a tick before any vehicle starts the
    // next one.
    const expected = Array.from({ length: ticks }, () => ['A', 'B']).flat()
    expect(log).toEqual(expected)

    world.dispose()
  })

  it('registration order does not cause a vehicle to use stale controls', async () => {
    const world = await readyWorld()
    const [a, b] = await registerTwoVehicles(world)
    a.setFrameOptions(baseOptions())
    b.setFrameOptions(baseOptions({ controls: { current: controls({ throttle: 1 }) } }))
    world.tickFrame(0, true, 1, false)

    // Change B's controls AFTER A was already registered first — registration order must not pin B to
    // whatever controls existed at registration time.
    const updatedControlsRef = { current: controls({ throttle: 1, steer: 1 }) }
    b.setFrameOptions(baseOptions({ controls: updatedControlsRef }))

    const engine = world.getEngine()!
    const setControlsSpy = vi.spyOn(engine, 'setCarControls')
    world.tickFrame(1000 / 60, true, 1, false)

    const bCarId = b.getCarId()!
    const sawUpdatedControlsForB = setControlsSpy.mock.calls.some(
      ([carId, c]) => carId === bCarId && c.steer === 1,
    )
    expect(sawUpdatedControlsForB).toBe(true)

    world.dispose()
  })

  it('zero-tick render frames synchronize correctly for every registered vehicle', async () => {
    const world = await readyWorld()
    const [a, b] = await registerTwoVehicles(world)
    const onFrameA = vi.fn()
    const onFrameB = vi.fn()
    const onPhysicsTickA = vi.fn()
    a.setFrameOptions(baseOptions({ onFrame: onFrameA, onPhysicsTick: onPhysicsTickA }))
    b.setFrameOptions(baseOptions({ onFrame: onFrameB }))

    world.tickFrame(0, true, 1, false) // bootstraps the clock, 0 ticks by definition
    const ticks = world.tickFrame(0, true, 1, false) // same clock value again — genuinely zero ticks

    expect(ticks).toBe(0)
    expect(onPhysicsTickA).not.toHaveBeenCalled()
    // prepareFrame/synchronizeFrame still ran for both vehicles despite zero ticks — no crash, HUD
    // still publishes (forced on the very first call for each, since lastPublishedRespawnId starts
    // unset relative to each controller's own respawnId).
    expect(onFrameA).toHaveBeenCalled()
    expect(onFrameB).toHaveBeenCalled()

    world.dispose()
  })
})

describe('multi-vehicle orchestration — respawn isolation', () => {
  it("respawning vehicle A affects only A's own simulation: B's telemetry and the frame's simulated tick count are identical to an untouched reference world", async () => {
    async function buildWorld() {
      const world = await readyWorld()
      const a = new PhysicsVehicleController()
      a.registerWithWorld(world, spawnAt([0, 50, 0]), 'a')
      const b = new PhysicsVehicleController()
      // Far enough apart that no broadphase/collision interaction between A and B is possible —
      // isolation here means "never affected by A's simulation", not merely "never collided with A".
      b.registerWithWorld(world, spawnAt([3000, 50, 3000]), 'b')
      return { world, a, b }
    }

    const reference = await buildWorld() // A never respawns
    const treatment = await buildWorld() // A respawns in this world only

    const bControls = (): VehicleFrameOptions['controls'] => ({
      current: controls({ throttle: 1 }),
    })
    const bSpawn = spawnAt([3000, 50, 3000])
    const bRuntimeReference = createVehicleRuntime()
    const bRuntimeTreatment = createVehicleRuntime()

    reference.a.setFrameOptions(baseOptions({ controls: { current: controls() } }))
    reference.b.setFrameOptions(
      baseOptions({
        controls: bControls(),
        runtime: bRuntimeReference,
        respawnSpec: bSpawn,
      }),
    )
    treatment.a.setFrameOptions(baseOptions({ controls: { current: controls() } }))
    treatment.b.setFrameOptions(
      baseOptions({
        controls: bControls(),
        runtime: bRuntimeTreatment,
        respawnSpec: bSpawn,
      }),
    )
    reference.world.tickFrame(0, true, 1, false) // bootstrap both clocks identically
    treatment.world.tickFrame(0, true, 1, false)

    // The only difference between the two worlds this frame: A's respawnRequest/respawnSpec in
    // `treatment`. B's options are byte-identical in both.
    reference.a.setFrameOptions(baseOptions({ controls: { current: controls() } }))
    reference.b.setFrameOptions(
      baseOptions({
        controls: bControls(),
        runtime: bRuntimeReference,
        respawnSpec: bSpawn,
      }),
    )
    treatment.a.setFrameOptions(
      baseOptions({
        controls: { current: controls() },
        respawnRequest: 1,
        respawnSpec: spawnAt([-700, 50, -700]),
      }),
    )
    treatment.b.setFrameOptions(
      baseOptions({
        controls: bControls(),
        runtime: bRuntimeTreatment,
        respawnSpec: bSpawn,
      }),
    )

    const referenceTicks = reference.world.tickFrame(1000, true, 1, false) // large jump: multi-tick catch-up
    const treatmentTicks = treatment.world.tickFrame(1000, true, 1, false)

    // Not a tolerance — exact equality. A's respawn must introduce no extra (or fewer) simulated ticks.
    expect(treatmentTicks).toBe(referenceTicks)
    expect(treatmentTicks).toBeGreaterThan(1) // otherwise this test doesn't exercise a real catch-up

    const bTelemetryReference = reference.world
      .getEngine()!
      .getCarTelemetry(reference.b.getCarId()!)
    const bTelemetryTreatment = treatment.world
      .getEngine()!
      .getCarTelemetry(treatment.b.getCarId()!)

    // Exact equality, not a loose bound — B's simulation must be byte-identical whether or not A
    // respawned in its own (shared) arena this same frame.
    expect(bTelemetryTreatment.position).toEqual(bTelemetryReference.position)
    expect(bTelemetryTreatment.linearVelocity).toEqual(bTelemetryReference.linearVelocity)
    expect(bTelemetryTreatment.orientation).toEqual(bTelemetryReference.orientation)
    expect(treatment.b.respawnId).toBe(reference.b.respawnId) // B's own respawnId never bumped

    reference.world.dispose()
    treatment.world.dispose()
  })

  it('respawning one vehicle does not reset the shared world clock in a multi-vehicle world (nativeCarCount > 1)', async () => {
    const world = await readyWorld()
    const [a, b] = await registerTwoVehicles(world)
    a.setFrameOptions(baseOptions())
    b.setFrameOptions(baseOptions({ respawnSpec: spawnAt([200, 50, 200]) }))
    world.tickFrame(0, true, 1, false)

    const resetClockSpy = vi.spyOn(world, 'resetClock')
    a.setFrameOptions(baseOptions({ respawnRequest: 1, respawnSpec: spawnAt([-150, 50, 50]) }))
    b.setFrameOptions(baseOptions({ respawnSpec: spawnAt([200, 50, 200]) }))
    world.tickFrame(1000 / 60, true, 1, false)

    expect(resetClockSpy).not.toHaveBeenCalled()

    world.dispose()
  })

  it('rejects a settleTicks respawn explicitly (throws) in a multi-vehicle world instead of silently advancing every other vehicle', async () => {
    const world = await readyWorld()
    const [a, b] = await registerTwoVehicles(world)
    a.setFrameOptions(baseOptions())
    b.setFrameOptions(baseOptions({ respawnSpec: spawnAt([200, 50, 200]) }))
    world.tickFrame(0, true, 1, false)

    a.setFrameOptions(
      baseOptions({
        respawnRequest: 1,
        respawnSpec: spawnAt([-150, 50, 50]),
        settleTicks: 60,
      }),
    )
    b.setFrameOptions(baseOptions({ respawnSpec: spawnAt([200, 50, 200]) }))
    expect(() => world.tickFrame(1000 / 60, true, 1, false)).toThrow(/nativeCarCount/)

    world.dispose()
  })
})

describe('multi-vehicle orchestration — native vehicle lifecycle safety', () => {
  it('initial registration of multiple genuinely distinct vehicles (distinct vehicleId) succeeds', async () => {
    const world = await readyWorld()
    const a = new PhysicsVehicleController()
    const b = new PhysicsVehicleController()

    expect(a.registerWithWorld(world, spawnAt([0, 50, 0]), 'vehicle-a')).toBe(true)
    expect(b.registerWithWorld(world, spawnAt([200, 50, 200]), 'vehicle-b')).toBe(true)
    expect(a.getCarId()).not.toBe(b.getCarId())
    expect(world.nativeCarCount).toBe(2)

    world.dispose()
  })

  it('React StrictMode mount -> cleanup -> mount of the SAME controller instance re-registers safely even though vehicleId is now required', async () => {
    const world = await readyWorld()
    const vehicle = new PhysicsVehicleController()

    vehicle.registerWithWorld(world, spawnAt([0, 50, 0]), 'player') // mount
    const carIdAfterMount = vehicle.getCarId()
    vehicle.dispose() // StrictMode's simulated cleanup
    expect(vehicle.registerWithWorld(world, spawnAt([0, 50, 0]), 'player')).toBe(true) // second mount

    expect(vehicle.getCarId()).toBe(carIdAfterMount) // same car — no second spawn, no throw
    expect(world.nativeCarCount).toBe(1)

    world.dispose()
  })

  it('a world recreation (new generation) clears every claimed vehicleId, so the same id can be safely reused', async () => {
    const world = await readyWorld()
    const first = new PhysicsVehicleController()
    first.registerWithWorld(world, spawnAt([0, 50, 0]), 'player')
    expect(world.nativeCarCount).toBe(1)

    world.recreate({ tickRate: 120 })
    await waitForReady(world)
    expect(world.nativeCarCount).toBe(0) // the old generation's claims are gone

    // A brand new controller, same vehicleId, new generation — not a remount of anything, since the
    // entire arena (and every native car in it) was torn down and rebuilt.
    const second = new PhysicsVehicleController()
    expect(second.registerWithWorld(world, spawnAt([0, 50, 0]), 'player')).toBe(true)
    expect(world.nativeCarCount).toBe(1)

    world.dispose()
  })

  it('an unsupported dynamic remount (a new controller instance reusing the same vehicleId) is rejected explicitly, instead of silently orphaning the previous native car', async () => {
    const world = await readyWorld()

    const first = new PhysicsVehicleController()
    first.registerWithWorld(world, spawnAt([0, 500, 0]), 'player')
    first.setFrameOptions(baseOptions())
    world.tickFrame(0, true, 1, false)

    // A genuine unmount: logical unregistration only, same as `PhysicsVehicle.tsx`'s cleanup. The old
    // car is NOT freed (no removeCar exists) — it remains allocated and simulated, and its vehicleId
    // claim is NOT released.
    first.dispose()
    expect(world.getRegisteredVehicles()).toEqual([])
    expect(world.nativeCarCount).toBe(1) // the orphaned car still counts

    // A genuine remount: a BRAND NEW controller instance (not the same `first` reused, unlike
    // StrictMode's double-invoke), attempting to claim the SAME vehicleId in the SAME still-active,
    // still-ready arena — this is exactly the unsupported case: it must not succeed.
    const second = new PhysicsVehicleController()
    expect(() => second.registerWithWorld(world, spawnAt([500, 500, 500]), 'player')).toThrow(
      /vehicle id "player"/,
    )
    expect(second.getCarId()).toBeNull() // rejected before any spawn — no second native car was created
    expect(world.nativeCarCount).toBe(1) // still exactly one native car — the original orphan

    // The orphan itself is completely unaffected by the rejected attempt — still simulating normally.
    const engine = world.getEngine()!
    expect(() => world.tickFrame(1000, true, 1, false)).not.toThrow()
    expect(engine.getCarTelemetry(first.getCarId()!).position[1]).toBeLessThan(500)

    world.dispose()
  })

  it('a genuinely new, additional vehicle (distinct vehicleId) still registers fine alongside an existing orphan, without settling', async () => {
    const world = await readyWorld()
    const first = new PhysicsVehicleController()
    first.registerWithWorld(world, spawnAt([0, 50, 0]), 'player') // no settling
    first.dispose() // orphaned — logical registration gone, native car still allocated
    expect(world.nativeCarCount).toBe(1)

    const second = new PhysicsVehicleController()
    expect(second.registerWithWorld(world, spawnAt([300, 50, 300]), 'scripted')).toBe(true)
    expect(second.getCarId()).not.toBeNull()
    expect(second.getCarId()).not.toBe(first.getCarId())
    expect(world.nativeCarCount).toBe(2)
    expect(world.getRegisteredVehicles()).toEqual([second])

    world.dispose()
  })

  it('once any native car has ever been allocated in a world generation (including an orphaned one), settling is rejected for every subsequent registration under a DIFFERENT vehicleId too — not just while the original vehicle is still logically registered', async () => {
    const world = await readyWorld()

    const first = new PhysicsVehicleController()
    first.registerWithWorld(world, spawnAt([0, 8, 0]), 'first', 60) // alone — settling succeeds
    expect(world.nativeCarCount).toBe(1)

    // Logical unregistration only — the WASM bridge cannot free the native car, so it remains
    // allocated. From the registry's point of view, no vehicle is registered at all right now.
    first.dispose()
    expect(world.getRegisteredVehicles()).toEqual([])

    // A genuinely different vehicle (distinct vehicleId — not a remount of "first"'s slot) attempting
    // to settle now must still be rejected: `nativeCarCount` reflects the orphaned car's continued
    // physical existence, not the (now empty) logical registry size. This is the documented policy:
    // settling is permitted only for the very first native car ever allocated in a world generation —
    // never based on how many vehicles currently LOOK registered, and never bypassed just because the
    // new registration uses a fresh vehicleId.
    const second = new PhysicsVehicleController()
    expect(() => second.registerWithWorld(world, spawnAt([100, 8, 100]), 'second', 60)).toThrow(
      /nativeCarCount/,
    )
    expect(second.getCarId()).toBeNull() // rejected before any spawn — no half-registered car left behind

    world.dispose()
  })
})

describe('multi-vehicle orchestration — zero-tick and paused frames', () => {
  it('a pending respawn request is still applied, and synchronized/published, during a frame that simulates zero physics ticks (paused)', async () => {
    const world = await readyWorld()
    const vehicle = new PhysicsVehicleController()
    vehicle.registerWithWorld(world, spawnAt([0, 50, 0]), 'vehicle')
    vehicle.setFrameOptions(baseOptions())
    world.tickFrame(0, true, 1, false)

    const runtime = createVehicleRuntime()
    const onFrame = vi.fn()
    const respawnIdBefore = vehicle.respawnId
    vehicle.setFrameOptions(
      baseOptions({
        runtime,
        running: false, // paused
        respawnRequest: 1,
        respawnSpec: spawnAt([70, 50, 70]),
        onFrame,
      }),
    )

    const ticks = world.tickFrame(0, false, 1, false) // same clock value, paused — genuinely zero ticks
    expect(ticks).toBe(0)

    const engine = world.getEngine()!
    const telemetry = engine.getCarTelemetry(vehicle.getCarId()!)
    expect(telemetry.position[0]).toBeCloseTo(70, 0) // the teleport still applied despite zero ticks
    expect(telemetry.position[2]).toBeCloseTo(70, 0)
    expect(vehicle.respawnId).toBe(respawnIdBefore + 1)
    expect(runtime.respawnId).toBe(vehicle.respawnId) // synchronizeFrame still ran and published it
    expect(onFrame).toHaveBeenCalledWith(runtime, telemetry)

    world.dispose()
  })

  it('a live infinite-boost transition still refills the tank during a zero-tick (paused) frame', async () => {
    const world = await readyWorld()
    const vehicle = new PhysicsVehicleController()
    vehicle.registerWithWorld(world, spawnAt([0, 50, 0]), 'vehicle')
    world.tickFrame(0, true, 1, false)

    // Drain the tank first via sustained boosting (requires real ticks, so running: true here).
    for (let i = 0; i < 300; i++) {
      vehicle.setFrameOptions(baseOptions({ controls: { current: controls({ boost: true }) } }))
      world.tickFrame((i + 2) * (1000 / 60), true, 1, false)
    }
    const engine = world.getEngine()!
    expect(engine.getCarTelemetry(vehicle.getCarId()!).boost).toBeLessThan(100)

    // Now toggle infinite boost on while genuinely paused — same clock value, so zero ticks simulate.
    vehicle.setFrameOptions(baseOptions())
    const ticks = world.tickFrame(302 * (1000 / 60), false, 1, true)
    expect(ticks).toBe(0)
    expect(engine.getCarTelemetry(vehicle.getCarId()!).boost).toBe(100)

    world.dispose()
  })
})

describe('multi-vehicle orchestration — world-wide infinite boost', () => {
  it('an infinite boost transition refills every registered vehicle, not just the first', async () => {
    const world = await readyWorld()
    const [a, b] = await registerTwoVehicles(world)
    a.setFrameOptions(baseOptions({ controls: { current: controls({ boost: true }) } }))
    b.setFrameOptions(baseOptions({ controls: { current: controls({ boost: true }) } }))
    world.tickFrame(0, true, 1, false)

    // Drain both tanks via sustained boosting with infinite boost off.
    for (let i = 0; i < 300; i++) {
      world.tickFrame((i + 2) * (1000 / 60), true, 1, false)
    }

    const engine = world.getEngine()!
    expect(engine.getCarTelemetry(a.getCarId()!).boost).toBeLessThan(100)
    expect(engine.getCarTelemetry(b.getCarId()!).boost).toBeLessThan(100)

    // The transition — applied once, world-wide — must refill BOTH, not just whichever vehicle's own
    // code happened to observe it first (there is no such vehicle-level observation anymore).
    world.tickFrame(302 * (1000 / 60), true, 1, true)

    expect(engine.getCarTelemetry(a.getCarId()!).boost).toBe(100)
    expect(engine.getCarTelemetry(b.getCarId()!).boost).toBe(100)

    world.dispose()
  })
})

describe('multi-vehicle orchestration — independent worlds', () => {
  it('two independent PhysicsWorldController instances do not share clocks, registries, or physics state', async () => {
    const worldOne = await readyWorld()
    const worldTwo = await readyWorld()

    const vehicleOne = new PhysicsVehicleController()
    vehicleOne.registerWithWorld(worldOne, spawnAt([0, 50, 0]), 'vehicle')
    const vehicleTwo = new PhysicsVehicleController()
    vehicleTwo.registerWithWorld(worldTwo, spawnAt([0, 50, 0]), 'vehicle')

    expect(worldOne.getRegisteredVehicles()).toEqual([vehicleOne])
    expect(worldTwo.getRegisteredVehicles()).toEqual([vehicleTwo])
    expect(worldOne.nativeCarCount).toBe(1)
    expect(worldTwo.nativeCarCount).toBe(1)

    vehicleOne.setFrameOptions(baseOptions())
    worldOne.tickFrame(0, true, 1, false)
    worldOne.tickFrame(5000, true, 1, false) // a large jump on world ONE only

    // world TWO's own clock was never bootstrapped by world ONE's activity — its very first tickFrame()
    // call with the SAME large clock value must still simulate zero ticks (no shared accumulator/clock).
    const ticksOnWorldTwo = worldTwo.tickFrame(5000, true, 1, false)
    expect(ticksOnWorldTwo).toBe(0)

    worldOne.dispose()
    worldTwo.dispose()
  })
})

describe('multi-vehicle orchestration — car-to-car collision', () => {
  it('two vehicles spawned overlapping are physically pushed apart by real collision resolution, not independent/decoupled simulation', async () => {
    const world = await readyWorld()
    const a = new PhysicsVehicleController()
    a.registerWithWorld(world, spawnAt([0, 50, 0]), 'a')
    const b = new PhysicsVehicleController()
    // Deliberately overlapping — close enough that only a real physical collision response (not two
    // cars independently free-falling in parallel) would separate them.
    b.registerWithWorld(world, spawnAt([10, 50, 0]), 'b')
    a.setFrameOptions(baseOptions())
    b.setFrameOptions(baseOptions({ respawnSpec: spawnAt([10, 50, 0]) }))

    const engine = world.getEngine()!
    world.tickFrame(0, true, 1, false)
    const distanceBefore = Math.abs(
      engine.getCarTelemetry(a.getCarId()!).position[0] -
        engine.getCarTelemetry(b.getCarId()!).position[0],
    )

    for (let i = 0; i < 30; i++) {
      world.tickFrame((i + 2) * (1000 / 60), true, 1, false)
    }

    const distanceAfter = Math.abs(
      engine.getCarTelemetry(a.getCarId()!).position[0] -
        engine.getCarTelemetry(b.getCarId()!).position[0],
    )

    // If the two cars were simulated independently (no real collision coupling through the shared
    // orchestration path), their horizontal separation would stay ~unchanged (both just fall straight
    // down). A genuine collision response pushes them apart.
    expect(distanceAfter).toBeGreaterThan(distanceBefore)

    world.dispose()
  })
})
