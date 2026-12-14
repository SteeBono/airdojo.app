// @vitest-environment node
//
// Loads the real Emscripten/Embind WASM module — breaks under jsdom's fake origin.
import { describe, expect, it, vi } from 'vitest'
import { IDENTITY_ORIENTATION } from '@/engine/orientation'
import type { CarControlsInput } from '@/physics/engine'
import { PhysicsWorldController, type WorldVehicleParticipant } from './PhysicsWorldController'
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

describe('vehicle removal — basic lifecycle (scenarios 1, 6, 7, 8)', () => {
  it('1. create and remove one vehicle', async () => {
    const world = await readyWorld()
    const a = new PhysicsVehicleController()
    a.registerWithWorld(world, spawnAt([0, 50, 0]), 'a')
    expect(a.getCarId()).not.toBeNull()

    expect(world.removeVehicle('a')).toBe(true)

    expect(a.getCarId()).toBeNull()
    expect(world.nativeCarCount).toBe(0)
    expect(world.getEngine()!.getActiveCarCount()).toBe(0)

    world.dispose()
  })

  it('6. removing the same vehicle twice is a safe no-op the second time', async () => {
    const world = await readyWorld()
    const a = new PhysicsVehicleController()
    a.registerWithWorld(world, spawnAt([0, 50, 0]), 'a')

    expect(world.removeVehicle('a')).toBe(true)
    expect(world.removeVehicle('a')).toBe(false)

    world.dispose()
  })

  it('7. accessing a removed vehicle: getCarId() is null; the native engine throws for the stale id directly', async () => {
    const world = await readyWorld()
    const a = new PhysicsVehicleController()
    a.registerWithWorld(world, spawnAt([0, 50, 0]), 'a')
    const oldCarId = a.getCarId()!

    world.removeVehicle('a')

    expect(a.getCarId()).toBeNull()
    expect(() => world.getEngine()!.getCarTelemetry(oldCarId)).toThrow(/no active car/i)
  })

  it('8. removing an unknown vehicleId returns false', async () => {
    const world = await readyWorld()
    expect(world.removeVehicle('nonexistent')).toBe(false)
    world.dispose()
  })
})

describe('vehicle removal — multi-vehicle isolation (scenario 2)', () => {
  it('2. three vehicles, remove the middle one — remaining ids/telemetry/controls unaffected', async () => {
    const world = await readyWorld()
    const a = new PhysicsVehicleController()
    const b = new PhysicsVehicleController()
    const c = new PhysicsVehicleController()
    a.registerWithWorld(world, spawnAt([0, 50, 0]), 'a')
    b.registerWithWorld(world, spawnAt([200, 50, 0]), 'b')
    c.registerWithWorld(world, spawnAt([-200, 50, 0]), 'c')

    const engine = world.getEngine()!
    const aIdBefore = a.getCarId()!
    const cIdBefore = c.getCarId()!
    const aTelemetryBefore = engine.getCarTelemetry(aIdBefore)

    expect(world.removeVehicle('b')).toBe(true)

    expect(a.getCarId()).toBe(aIdBefore)
    expect(c.getCarId()).toBe(cIdBefore)
    expect(engine.getActiveCarCount()).toBe(2)
    expect(engine.getCarTelemetry(aIdBefore).position).toEqual(aTelemetryBefore.position)

    // a and c keep receiving controls/telemetry via the normal orchestration loop.
    a.setFrameOptions(baseOptions({ controls: { current: controls({ throttle: 1 }) } }))
    c.setFrameOptions(baseOptions({ controls: { current: controls({ throttle: 1 }) } }))
    world.tickFrame(0, true, 1, false)
    world.tickFrame(200, true, 1, false)

    expect(engine.getCarTelemetry(a.getCarId()!).position[0]).not.toBe(0)
    expect(world.getRegisteredVehicles()).toEqual([a, c])

    world.dispose()
  })
})

describe('vehicle removal — fresh native instance on re-add (scenario 5)', () => {
  it('5. remove and re-add under the same logical vehicleId produces a fresh native instance', async () => {
    const world = await readyWorld()
    const first = new PhysicsVehicleController()
    first.registerWithWorld(world, spawnAt([0, 50, 0]), 'a')
    const oldCarId = first.getCarId()!

    world.removeVehicle('a')

    const second = new PhysicsVehicleController()
    const registered = second.registerWithWorld(world, spawnAt([0, 50, 0]), 'a')

    expect(registered).toBe(true)
    expect(second.getCarId()).not.toBeNull()
    expect(second.getCarId()).not.toBe(oldCarId)
    expect(world.nativeCarCount).toBe(1)

    // Fresh spawn state — full boost, exactly as any first-time registration.
    const telemetry = world.getEngine()!.getCarTelemetry(second.getCarId()!)
    expect(telemetry.boost).toBe(100)

    world.dispose()
  })
})

describe('vehicle removal — bulk operations (scenarios 10, 11)', () => {
  it('10. remove all vehicles, then add new ones', async () => {
    const world = await readyWorld()
    const a = new PhysicsVehicleController()
    const b = new PhysicsVehicleController()
    a.registerWithWorld(world, spawnAt([0, 50, 0]), 'a')
    b.registerWithWorld(world, spawnAt([200, 50, 0]), 'b')

    world.removeVehicle('a')
    world.removeVehicle('b')
    expect(world.nativeCarCount).toBe(0)
    expect(world.getEngine()!.getActiveCarCount()).toBe(0)

    const c = new PhysicsVehicleController()
    expect(c.registerWithWorld(world, spawnAt([0, 50, 0]), 'c')).toBe(true)
    expect(world.nativeCarCount).toBe(1)

    world.dispose()
  })

  it('11. repeatedly adding and removing vehicles in the same arena stays stable', async () => {
    const world = await readyWorld()
    const engine = world.getEngine()!
    let lastCarId = -1

    for (let i = 0; i < 25; i++) {
      const controller = new PhysicsVehicleController()
      controller.registerWithWorld(world, spawnAt([0, 50, 0]), `v${i}`)
      const carId = controller.getCarId()!
      expect(carId).toBeGreaterThan(lastCarId)
      lastCarId = carId
      expect(world.removeVehicle(`v${i}`)).toBe(true)
      expect(controller.getCarId()).toBeNull()
    }

    expect(world.nativeCarCount).toBe(0)
    expect(engine.getCarSlotCount()).toBe(25)
    expect(engine.getActiveCarCount()).toBe(0)

    world.dispose()
  })
})

describe('vehicle removal — disposal interaction (scenarios 12, 13)', () => {
  it('12. disposing the world after partial removal does not throw', async () => {
    const world = await readyWorld()
    const a = new PhysicsVehicleController()
    const b = new PhysicsVehicleController()
    a.registerWithWorld(world, spawnAt([0, 50, 0]), 'a')
    b.registerWithWorld(world, spawnAt([200, 50, 0]), 'b')

    world.removeVehicle('a')
    expect(() => world.dispose()).not.toThrow()
  })

  it('13. disposing the world after removing every vehicle does not throw', async () => {
    const world = await readyWorld()
    const a = new PhysicsVehicleController()
    a.registerWithWorld(world, spawnAt([0, 50, 0]), 'a')
    world.removeVehicle('a')
    expect(() => world.dispose()).not.toThrow()
  })
})

describe('vehicle removal — tick isolation and in-callback requests (scenarios 14, 16)', () => {
  it("14. a same-tick removal of another vehicle does not perturb this vehicle's telemetry", async () => {
    const world = await readyWorld()
    const a = new PhysicsVehicleController()
    const b = new PhysicsVehicleController()
    a.registerWithWorld(world, spawnAt([0, 50, 0]), 'a')
    b.registerWithWorld(world, spawnAt([200, 50, 0]), 'b')
    a.setFrameOptions(baseOptions())
    b.setFrameOptions(baseOptions())
    world.tickFrame(0, true, 1, false) // bootstrap the clock

    const engine = world.getEngine()!
    const before = engine.getCarTelemetry(a.getCarId()!)
    expect(world.removeVehicle('b')).toBe(true) // zero ticks elapse between this and the read below
    const after = engine.getCarTelemetry(a.getCarId()!)

    expect(after.position).toEqual(before.position)
    expect(after.linearVelocity).toEqual(before.linearVelocity)

    world.dispose()
  })

  it("16. a removal requested from inside onPhysicsTick is deferred, applied without corrupting that tick's other reads", async () => {
    const world = await readyWorld()
    const a = new PhysicsVehicleController()
    const b = new PhysicsVehicleController()
    a.registerWithWorld(world, spawnAt([0, 50, 0]), 'a')
    b.registerWithWorld(world, spawnAt([200, 50, 0]), 'b')

    let bTelemetrySeenDuringACallback: number | null = null
    a.setFrameOptions(
      baseOptions({
        onPhysicsTick: () => {
          if (bTelemetrySeenDuringACallback === null) {
            // b must still be fully valid from INSIDE a's own callback this tick — removal must not
            // have spliced it out mid-iteration.
            bTelemetrySeenDuringACallback = world.getEngine()!.getCarTelemetry(b.getCarId()!).boost
            world.removeVehicle('b')
          }
          return undefined
        },
      }),
    )
    b.setFrameOptions(baseOptions())

    world.tickFrame(0, true, 1, false) // bootstrap
    world.tickFrame(1000 / 60, true, 1, false) // this is the frame that actually ticks and removes b

    expect(bTelemetrySeenDuringACallback).toBe(100)
    expect(world.nativeCarCount).toBe(1)
    expect(b.getCarId()).toBeNull()
    expect(world.getRegisteredVehicles()).toEqual([a])

    world.dispose()
  })
})

describe('vehicle removal — contact scenario (scenario 17)', () => {
  it("17. removing a vehicle in contact with another leaves the other's telemetry sane", async () => {
    const world = await readyWorld()
    const a = new PhysicsVehicleController()
    const b = new PhysicsVehicleController()
    // Spawned overlapping/adjacent and settled so they're genuinely touching.
    a.registerWithWorld(world, spawnAt([0, 20, 0]), 'a')
    b.registerWithWorld(world, spawnAt([90, 20, 0]), 'b')
    world.stepImmediate(30)

    expect(world.removeVehicle('b')).toBe(true)

    const telemetry = world.getEngine()!.getCarTelemetry(a.getCarId()!)
    expect(Number.isFinite(telemetry.position[0])).toBe(true)
    expect(Number.isFinite(telemetry.position[1])).toBe(true)
    expect(Number.isFinite(telemetry.position[2])).toBe(true)
    expect(Math.abs(telemetry.linearVelocity[0])).toBeLessThan(10000) // no explosion

    world.dispose()
  })
})

describe('vehicle removal — ownership contract regressions (scenario 18 + StrictMode)', () => {
  it('StrictMode-style rapid mount -> cleanup -> mount does NOT call native removal or change nativeCarCount', async () => {
    const world = await readyWorld()
    const a = new PhysicsVehicleController()
    a.registerWithWorld(world, spawnAt([0, 50, 0]), 'a')
    const carId = a.getCarId()!

    a.dispose() // StrictMode's simulated cleanup — logical unregister ONLY
    expect(world.nativeCarCount).toBe(1) // native car still allocated
    expect(world.getOrphanedVehicles()).toEqual([{ vehicleId: 'a', carId }]) // detectable, not silently fine

    a.registerWithWorld(world, spawnAt([0, 50, 0]), 'a') // StrictMode's second mount, same instance
    expect(a.getCarId()).toBe(carId) // re-affirmed, no second native car
    expect(world.nativeCarCount).toBe(1)
    expect(world.getOrphanedVehicles()).toEqual([])

    world.dispose()
  })

  it('18. a stale cleanup callback from an old, already-removed controller cannot remove a replacement under the same vehicleId', async () => {
    const world = await readyWorld()
    const oldController = new PhysicsVehicleController()
    oldController.registerWithWorld(world, spawnAt([0, 50, 0]), 'a')

    world.removeVehicle('a') // the real, explicit removal
    expect(oldController.getCarId()).toBeNull()

    const replacement = new PhysicsVehicleController()
    replacement.registerWithWorld(world, spawnAt([0, 50, 0]), 'a')
    const replacementCarId = replacement.getCarId()!
    expect(world.nativeCarCount).toBe(1)

    // A late/stale unmount cleanup firing on the OLD instance, well after the replacement exists.
    expect(() => oldController.dispose()).not.toThrow()

    expect(replacement.getCarId()).toBe(replacementCarId) // completely unaffected
    expect(world.nativeCarCount).toBe(1)
    expect(world.getRegisteredVehicles()).toEqual([replacement])

    world.dispose()
  })
})

describe('vehicle removal — failure handling (native removeCar returns false)', () => {
  it('a failed native removal never releases the registry allocation, unregisters the participant, or calls notifyRemoved', async () => {
    const world = await readyWorld()
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const notifyRemoved = vi.fn()
    const a: WorldVehicleParticipant = {
      prepareFrame: () => {},
      beforePhysicsTick: () => {},
      captureTickTelemetry: () => {},
      runGameplayCallback: () => undefined,
      applyRespawnDirective: () => {},
      synchronizeFrame: () => {},
      notifyRemoved,
    }
    world.registerVehicle(a)
    world.recordNativeCarAllocation('a', 99999, a) // never actually spawned on this engine

    expect(world.removeVehicle('a')).toBe(true) // request accepted...
    expect(world.hasNativeCarForVehicleId('a')).toBe(true) // ...but native removal failed, so intact
    expect(world.getRegisteredVehicles()).toEqual([a])
    expect(notifyRemoved).not.toHaveBeenCalled()
    expect(errorSpy).toHaveBeenCalled()

    errorSpy.mockRestore()
    world.dispose()
  })
})

describe('vehicle removal — settling self-correction (scenario 15 + explicit respawn-path regression)', () => {
  it('15. settle-on-registration is rejected while an unrelated vehicle is live, and succeeds again once it is removed', async () => {
    const world = await readyWorld()
    const a = new PhysicsVehicleController()
    expect(a.registerWithWorld(world, spawnAt([0, 50, 0]), 'a', 10)).toBe(true) // 0 live before -> allowed

    const b = new PhysicsVehicleController()
    expect(() => b.registerWithWorld(world, spawnAt([200, 50, 0]), 'b', 10)).toThrow() // 1 live before -> rejected

    // b without settling still registers fine as a genuinely additional vehicle.
    expect(b.registerWithWorld(world, spawnAt([200, 50, 0]), 'b')).toBe(true)

    world.removeVehicle('a')
    expect(world.nativeCarCount).toBe(1) // only b now

    const c = new PhysicsVehicleController()
    expect(() => c.registerWithWorld(world, spawnAt([-200, 50, 0]), 'c', 10)).toThrow() // b still live -> rejected

    world.removeVehicle('b')
    expect(world.nativeCarCount).toBe(0)

    const d = new PhysicsVehicleController()
    expect(d.registerWithWorld(world, spawnAt([0, 50, 0]), 'd', 10)).toBe(true) // 0 live -> allowed again

    world.dispose()
  })

  it('respawning the sole remaining vehicle with settleTicks succeeds after every other vehicle has been removed (distinct from fresh registration)', async () => {
    const world = await readyWorld()
    const a = new PhysicsVehicleController()
    const b = new PhysicsVehicleController()
    a.registerWithWorld(world, spawnAt([0, 50, 0]), 'a')
    b.registerWithWorld(world, spawnAt([200, 50, 0]), 'b')
    expect(world.nativeCarCount).toBe(2)

    world.removeVehicle('b')
    expect(world.nativeCarCount).toBe(1)

    const stepImmediateSpy = vi.spyOn(world, 'stepImmediate')
    a.setFrameOptions(baseOptions({ settleTicks: 5, respawnRequest: 1 }))
    a.prepareFrame({ boostJustEnabled: false, clockElapsedMs: 0 })

    expect(stepImmediateSpy).toHaveBeenCalledWith(5) // settled, not just teleported — b is gone, so safe

    stepImmediateSpy.mockRestore()
    world.dispose()
  })
})
