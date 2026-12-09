// @vitest-environment node
//
// Loads the real Emscripten/Embind WASM module — breaks under jsdom's fake origin, same root cause
// documented in src/physics/freeFall.goldenFixture.test.ts and physicsLabResetInPlace's predecessor.
import { describe, expect, it, vi } from 'vitest'
import { PhysicsWorldController, type WorldVehicleParticipant } from './PhysicsWorldController'

/** Minimal no-op stand-in for a registered vehicle — these registry tests only care about identity
 *  and membership, never about orchestration behavior (covered separately, with the real
 *  `PhysicsVehicleController`, in the orchestration test suite). */
function fakeParticipant(): WorldVehicleParticipant {
  return {
    prepareFrame: () => {},
    beforePhysicsTick: () => {},
    captureTickTelemetry: () => {},
    runGameplayCallback: () => undefined,
    applyRespawnDirective: () => {},
    synchronizeFrame: () => {},
    notifyRemoved: () => {},
  }
}

function waitForReady(controller: PhysicsWorldController): Promise<void> {
  return new Promise((resolve) => {
    const check = () => {
      if (controller.isReady) resolve()
      else setTimeout(check, 5)
    }
    check()
  })
}

describe('PhysicsWorldController — initialization and disposal', () => {
  it('is not ready until recreate() resolves, then exposes a usable engine', async () => {
    const controller = new PhysicsWorldController()
    expect(controller.isReady).toBe(false)
    expect(controller.getEngine()).toBeNull()

    controller.recreate({ tickRate: 120 })
    expect(controller.isReady).toBe(false) // synchronously still not ready — creation is async

    await waitForReady(controller)
    expect(controller.isReady).toBe(true)
    expect(controller.getEngine()).not.toBeNull()

    controller.dispose()
  })

  it('disposing releases the engine and marks the controller not ready', async () => {
    const controller = new PhysicsWorldController()
    controller.recreate({ tickRate: 120 })
    await waitForReady(controller)

    controller.dispose()
    expect(controller.isReady).toBe(false)
    expect(controller.getEngine()).toBeNull()
  })

  it('notifies the ready-change listener with false immediately, then true once loaded', async () => {
    const events: Array<[boolean, number]> = []
    const controller = new PhysicsWorldController((ready, generation) =>
      events.push([ready, generation]),
    )

    controller.recreate({ tickRate: 120 })
    expect(events).toEqual([[false, 1]])

    await waitForReady(controller)
    expect(events).toEqual([
      [false, 1],
      [true, 1],
    ])

    controller.dispose()
  })
})

describe('PhysicsWorldController — single authoritative stepping', () => {
  it('advance() steps the car forward and returns the number of ticks simulated', async () => {
    const controller = new PhysicsWorldController()
    controller.recreate({ tickRate: 120 })
    await waitForReady(controller)

    const engine = controller.getEngine()!
    const carId = engine.spawnCarOctane()
    engine.setCarState(carId, {
      position: [0, 500, 0],
      orientation: { quaternion: [0, 0, 0, 1] },
      linearVelocity: [0, 0, 0],
      angularVelocity: [0, 0, 0],
    })

    const before = engine.getCarTelemetry(carId).position[1]
    // One render frame's worth of elapsed time at 120Hz: two calls bootstrap the clock, then advance.
    // `onTick` deliberately does NOT call engine.step() itself — PhysicsWorldController.advance() is
    // the sole owner of stepping (see the dedicated ownership test below); the caller's callback is
    // only for telemetry-dependent per-tick hooks.
    controller.advance(0, true, () => {})
    const ticks = controller.advance(1000 / 60, true, () => {})
    const after = engine.getCarTelemetry(carId).position[1]

    expect(ticks).toBeGreaterThan(0)
    expect(after).toBeLessThan(before) // gravity pulled it down

    controller.dispose()
  })

  it('advance() is a no-op before the world is ready', () => {
    const controller = new PhysicsWorldController()
    const onTick = vi.fn()
    expect(controller.advance(1000, true, onTick)).toBe(0)
    expect(onTick).not.toHaveBeenCalled()
  })

  it('REGRESSION: advance() steps the engine itself even when the caller supplies no onTick at all — stepping ownership belongs to PhysicsWorld, not the caller', async () => {
    const controller = new PhysicsWorldController()
    controller.recreate({ tickRate: 120 })
    await waitForReady(controller)

    const engine = controller.getEngine()!
    const carId = engine.spawnCarOctane()
    engine.setCarState(carId, {
      position: [0, 500, 0],
      orientation: { quaternion: [0, 0, 0, 1] },
      linearVelocity: [0, 0, 0],
      angularVelocity: [0, 0, 0],
    })

    const before = engine.getCarTelemetry(carId).position[1]
    controller.advance(0, true) // no onTick argument at all
    const ticks = controller.advance(1000 / 60, true) // still no onTick
    const after = engine.getCarTelemetry(carId).position[1]

    expect(ticks).toBeGreaterThan(0)
    expect(after).toBeLessThan(before) // physics advanced purely from PhysicsWorldController's own stepping

    controller.dispose()
  })

  it("REGRESSION: onTick fires exactly once per actual tick simulated, strictly after that tick's step", async () => {
    const controller = new PhysicsWorldController()
    controller.recreate({ tickRate: 120 })
    await waitForReady(controller)

    const engine = controller.getEngine()!
    const carId = engine.spawnCarOctane()
    engine.setCarState(carId, {
      position: [0, 500, 0],
      orientation: { quaternion: [0, 0, 0, 1] },
      linearVelocity: [0, 0, 0],
      angularVelocity: [0, 0, 0],
    })

    controller.advance(0, true)
    const observedHeights: number[] = []
    const ticks = controller.advance(1000, true, () => {
      observedHeights.push(engine.getCarTelemetry(carId).position[1])
    })

    expect(observedHeights).toHaveLength(ticks)
    // Each observed height reflects a tick that has already been stepped (strictly decreasing under
    // gravity) — proves onTick observes post-step state, not pre-step state.
    for (let i = 1; i < observedHeights.length; i++) {
      expect(observedHeights[i]!).toBeLessThan(observedHeights[i - 1]!)
    }

    controller.dispose()
  })
})

describe('PhysicsWorldController — world-owned settling', () => {
  it('stepImmediate advances the engine directly without invoking any onPhysicsTick-style callback', async () => {
    const controller = new PhysicsWorldController()
    controller.recreate({ tickRate: 120 })
    await waitForReady(controller)

    const engine = controller.getEngine()!
    const carId = engine.spawnCarOctane()
    engine.setCarState(carId, {
      position: [0, 50, 0],
      orientation: { quaternion: [0, 0, 0, 1] },
      linearVelocity: [0, 0, 0],
      angularVelocity: [0, 0, 0],
    })

    const before = engine.getCarTelemetry(carId).position[1]
    controller.stepImmediate(30)
    const after = engine.getCarTelemetry(carId).position[1]

    expect(after).toBeLessThan(before) // the car genuinely moved — settling really steps physics
    // stepImmediate's own signature takes no callback parameter at all — this is enforced by the
    // type system, not just by this test, but confirming it here documents the contract explicitly.

    controller.dispose()
  })

  it('resetClock prevents stepImmediate-elapsed time from being replayed by the next advance()', async () => {
    const controller = new PhysicsWorldController()
    controller.recreate({ tickRate: 120 })
    await waitForReady(controller)

    controller.advance(0, true, () => {}) // bootstrap the clock
    controller.stepImmediate(60) // simulate settling, outside the accumulator entirely
    controller.resetClock(500)

    // Advancing by only a few ms right after resetClock should NOT suddenly replay ~60 ticks' worth
    // of backlog — confirms the accumulator has no memory of the immediate-stepped time.
    const ticks = controller.advance(501, true, () => {})
    expect(ticks).toBeLessThanOrEqual(1)

    controller.dispose()
  })

  it('is a no-op before the world is ready', () => {
    const controller = new PhysicsWorldController()
    expect(() => controller.stepImmediate(10)).not.toThrow()
  })
})

describe('PhysicsWorldController — infinite boost (live config, no recreation)', () => {
  it('applies the arena-wide mutator only on change, and reports the enable transition once', async () => {
    const controller = new PhysicsWorldController()
    controller.recreate({ tickRate: 120 })
    await waitForReady(controller)

    expect(controller.setInfiniteBoost(false)).toBe(false) // no-op, already the implicit default
    expect(controller.setInfiniteBoost(true)).toBe(true) // transition to enabled
    expect(controller.setInfiniteBoost(true)).toBe(false) // unchanged — already enabled
    expect(controller.setInfiniteBoost(false)).toBe(false) // disabling is not an "enable" transition
    expect(controller.setInfiniteBoost(true)).toBe(true) // re-enabling after a disable transitions again

    controller.dispose()
  })

  it('does not require or trigger a world recreation', async () => {
    const controller = new PhysicsWorldController()
    controller.recreate({ tickRate: 120 })
    await waitForReady(controller)

    const generationBefore = controller.generation
    controller.setInfiniteBoost(true)
    expect(controller.generation).toBe(generationBefore)

    controller.dispose()
  })
})

describe('PhysicsWorldController — generation / stale-handle protection', () => {
  it('bumps generation synchronously on recreate(), before the new engine finishes loading', () => {
    const controller = new PhysicsWorldController()
    expect(controller.generation).toBe(0)
    controller.recreate({ tickRate: 120 })
    expect(controller.generation).toBe(1) // bumped immediately, not after the async load resolves
    controller.dispose()
  })

  it('discards a stale recreate() completion if superseded by a newer recreate() before it resolves', async () => {
    const controller = new PhysicsWorldController()
    controller.recreate({ tickRate: 120 }) // generation 1, will resolve into the void
    controller.recreate({ tickRate: 120 }) // generation 2, the one that should actually win
    await waitForReady(controller)

    expect(controller.generation).toBe(2)
    expect(controller.isReady).toBe(true)
    controller.dispose()
  })

  it('discards a stale recreate() completion if dispose() is called before it resolves (StrictMode double-invoke)', async () => {
    const controller = new PhysicsWorldController()
    controller.recreate({ tickRate: 120 })
    controller.dispose() // simulates React StrictMode's immediate mount -> unmount

    // Give the in-flight WASM load a chance to resolve; it must not resurrect the controller.
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(controller.isReady).toBe(false)
    expect(controller.getEngine()).toBeNull()
  })

  it('REGRESSION: a fresh recreate() after dispose() still becomes ready — the exact React StrictMode mount -> cleanup -> mount sequence', async () => {
    // This is the precise sequence React StrictMode performs on every component mount in
    // development: the effect body runs (recreate), is immediately cleaned up (dispose), then runs
    // again (recreate) — and it is this SECOND recreate() that must actually succeed. The bug this
    // test catches: `dispose()` sets an internal `disposed` flag that, if never reset by a
    // subsequent `recreate()`, permanently prevents every future recreate() from ever completing —
    // silently leaving `isReady` false forever, which manifested as "the vehicle never moves" (it
    // never gets a live engine/car at all) despite the render loop and input polling working fine.
    const controller = new PhysicsWorldController()

    controller.recreate({ tickRate: 120 }) // StrictMode mount #1
    controller.dispose() // StrictMode's immediate cleanup of mount #1
    controller.recreate({ tickRate: 120 }) // StrictMode mount #2 — the one that must actually work

    await waitForReady(controller)

    expect(controller.isReady).toBe(true)
    expect(controller.getEngine()).not.toBeNull()

    // Confirm the engine is genuinely usable, not just non-null — spawn a car and step it.
    const engine = controller.getEngine()!
    const carId = engine.spawnCarOctane()
    engine.setCarState(carId, {
      position: [0, 500, 0],
      orientation: { quaternion: [0, 0, 0, 1] },
      linearVelocity: [0, 0, 0],
      angularVelocity: [0, 0, 0],
    })
    const before = engine.getCarTelemetry(carId).position[1]
    controller.advance(0, true, () => {})
    controller.advance(1000 / 60, true, () => engine.step(1))
    const after = engine.getCarTelemetry(carId).position[1]
    expect(after).toBeLessThan(before)

    controller.dispose()
  })
})

describe('PhysicsWorldController — vehicle registry', () => {
  it('registers vehicles idempotently and enumerates them in registration order', async () => {
    const controller = new PhysicsWorldController()
    controller.recreate({ tickRate: 120 })
    await waitForReady(controller)

    const a = fakeParticipant()
    const b = fakeParticipant()
    expect(controller.registerVehicle(a)).toBe(true)
    expect(controller.registerVehicle(b)).toBe(true)
    expect(controller.registerVehicle(a)).toBe(false) // idempotent — already registered

    expect(controller.getRegisteredVehicles()).toEqual([a, b])

    controller.unregisterVehicle(a)
    expect(controller.getRegisteredVehicles()).toEqual([b])

    controller.dispose()
  })

  it('tracks native car allocations independently of logical registration/unregistration', async () => {
    const controller = new PhysicsWorldController()
    controller.recreate({ tickRate: 120 })
    await waitForReady(controller)

    const a = fakeParticipant()
    controller.registerVehicle(a)
    controller.recordNativeCarAllocation('a', 0, a)
    expect(controller.nativeCarCount).toBe(1)

    controller.unregisterVehicle(a) // logical only — the native car still exists
    expect(controller.nativeCarCount).toBe(1)

    controller.dispose()
  })

  it('a world recreation (new generation) clears every previously registered vehicle and native car count', async () => {
    const controller = new PhysicsWorldController()
    controller.recreate({ tickRate: 120 })
    await waitForReady(controller)

    const a = fakeParticipant()
    controller.registerVehicle(a)
    controller.recordNativeCarAllocation('a', 0, a)
    expect(controller.getRegisteredVehicles()).toEqual([a])
    expect(controller.nativeCarCount).toBe(1)

    controller.recreate({ tickRate: 120 }) // new generation — old native car references are invalid
    expect(controller.getRegisteredVehicles()).toEqual([])
    expect(controller.nativeCarCount).toBe(0)

    await waitForReady(controller)
    controller.dispose()
  })

  it('dispose() clears every registered vehicle and native car count', async () => {
    const controller = new PhysicsWorldController()
    controller.recreate({ tickRate: 120 })
    await waitForReady(controller)

    const a = fakeParticipant()
    controller.registerVehicle(a)
    controller.recordNativeCarAllocation('a', 0, a)

    controller.dispose()

    expect(controller.getRegisteredVehicles()).toEqual([])
    expect(controller.nativeCarCount).toBe(0)
  })
})

describe('PhysicsWorldController — removeVehicle', () => {
  it('returns false for an unknown vehicleId', async () => {
    const controller = new PhysicsWorldController()
    controller.recreate({ tickRate: 120 })
    await waitForReady(controller)

    expect(controller.removeVehicle('nonexistent')).toBe(false)

    controller.dispose()
  })

  it('a successful removal releases the allocation, unregisters the participant, and calls notifyRemoved', async () => {
    const controller = new PhysicsWorldController()
    controller.recreate({ tickRate: 120 })
    await waitForReady(controller)

    const notifyRemoved = vi.fn()
    const a = { ...fakeParticipant(), notifyRemoved }
    controller.registerVehicle(a)
    const carId = controller.getEngine()!.spawnCarOctane()
    controller.recordNativeCarAllocation('a', carId, a)

    expect(controller.removeVehicle('a')).toBe(true)

    expect(controller.hasNativeCarForVehicleId('a')).toBe(false)
    expect(controller.nativeCarCount).toBe(0)
    expect(controller.getRegisteredVehicles()).toEqual([])
    expect(notifyRemoved).toHaveBeenCalledTimes(1)

    controller.dispose()
  })

  it('removing the same vehicle twice is a safe no-op the second time', async () => {
    const controller = new PhysicsWorldController()
    controller.recreate({ tickRate: 120 })
    await waitForReady(controller)

    const a = fakeParticipant()
    const carId = controller.getEngine()!.spawnCarOctane()
    controller.recordNativeCarAllocation('a', carId, a)

    expect(controller.removeVehicle('a')).toBe(true)
    expect(controller.removeVehicle('a')).toBe(false)

    controller.dispose()
  })

  it('a failed native removal (unknown/invalid carId at the engine level) leaves the registry allocation fully intact — never an untracked native vehicle', async () => {
    const controller = new PhysicsWorldController()
    controller.recreate({ tickRate: 120 })
    await waitForReady(controller)
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})

    const notifyRemoved = vi.fn()
    const a = { ...fakeParticipant(), notifyRemoved }
    controller.registerVehicle(a)
    // A carId that was never actually spawned on this engine — engine.removeCar() will correctly
    // report `false` for it, exercising the "native removal failed" path explicitly.
    controller.recordNativeCarAllocation('a', 99999, a)

    const accepted = controller.removeVehicle('a')
    expect(accepted).toBe(true) // the REQUEST was accepted (a was allocated) — this is not the outcome

    // The outcome: nothing was actually released, because native removal itself failed.
    expect(controller.hasNativeCarForVehicleId('a')).toBe(true)
    expect(controller.nativeCarCount).toBe(1)
    expect(controller.getRegisteredVehicles()).toEqual([a])
    expect(notifyRemoved).not.toHaveBeenCalled()
    expect(errorSpy).toHaveBeenCalledTimes(1)
    expect(errorSpy.mock.calls[0]![0]).toMatch(/native removeCar.*failed/i)

    errorSpy.mockRestore()
    controller.dispose()
  })

  it('getOrphanedVehicles flags a native allocation left behind by a logical-only unregister, and removeVehicle resolves it', async () => {
    const controller = new PhysicsWorldController()
    controller.recreate({ tickRate: 120 })
    await waitForReady(controller)

    const a = fakeParticipant()
    controller.registerVehicle(a)
    const carId = controller.getEngine()!.spawnCarOctane()
    controller.recordNativeCarAllocation('a', carId, a)

    controller.unregisterVehicle(a) // ownership-contract violation, simulated: unmount without removeVehicle()
    expect(controller.getOrphanedVehicles()).toEqual([{ vehicleId: 'a', carId }])

    expect(controller.removeVehicle('a')).toBe(true)
    expect(controller.getOrphanedVehicles()).toEqual([])

    controller.dispose()
  })

  it('a re-registration under the same vehicleId after removal gets a fresh native car, never the freed one', async () => {
    const controller = new PhysicsWorldController()
    controller.recreate({ tickRate: 120 })
    await waitForReady(controller)
    const engine = controller.getEngine()!

    const a = fakeParticipant()
    const carIdA = engine.spawnCarOctane()
    controller.recordNativeCarAllocation('a', carIdA, a)
    controller.removeVehicle('a')

    expect(controller.hasNativeCarForVehicleId('a')).toBe(false)
    const b = fakeParticipant()
    const carIdB = engine.spawnCarOctane()
    controller.recordNativeCarAllocation('a', carIdB, b)

    expect(carIdB).not.toBe(carIdA)
    expect(controller.hasNativeCarForVehicleId('a')).toBe(true)
    expect(controller.nativeCarCount).toBe(1)

    controller.dispose()
  })

  it('a removal queued during a tickFrame() callback is deferred and flushed at the end of that SAME tickFrame() call', async () => {
    const controller = new PhysicsWorldController()
    controller.recreate({ tickRate: 120 })
    await waitForReady(controller)
    const engine = controller.getEngine()!

    const bCarId = engine.spawnCarOctane()
    const b: WorldVehicleParticipant = { ...fakeParticipant(), notifyRemoved: vi.fn() }
    controller.recordNativeCarAllocation('b', bCarId, b)

    let requestedDuringCallback = false
    const aCarId = engine.spawnCarOctane()
    const a: WorldVehicleParticipant = {
      ...fakeParticipant(),
      runGameplayCallback: () => {
        if (!requestedDuringCallback) {
          requestedDuringCallback = true
          // Requested mid-tick, from inside a's own gameplay callback — must not splice `b` out of the
          // collection `tickFrame()` is still iterating this same frame.
          expect(controller.removeVehicle('b')).toBe(true)
          // Not yet applied — tickFrame() hasn't finished this frame's iteration yet.
          expect(controller.hasNativeCarForVehicleId('b')).toBe(true)
        }
        return undefined
      },
    }
    controller.recordNativeCarAllocation('a', aCarId, a)
    controller.registerVehicle(a)
    controller.registerVehicle(b)

    controller.tickFrame(0, true, 1, false) // bootstrap the clock
    controller.tickFrame(1000 / 60, true, 1, false)

    // By the time tickFrame() has RETURNED, the deferred removal must already be resolved — this does
    // not depend on another rendered frame ever arriving.
    expect(requestedDuringCallback).toBe(true)
    expect(controller.hasNativeCarForVehicleId('b')).toBe(false)
    expect(controller.getRegisteredVehicles()).toEqual([a])

    controller.dispose()
  })

  it('a removal requested mid-callback is still applied even if the very next tickFrame() call is paused', async () => {
    const controller = new PhysicsWorldController()
    controller.recreate({ tickRate: 120 })
    await waitForReady(controller)
    const engine = controller.getEngine()!

    const bCarId = engine.spawnCarOctane()
    const b: WorldVehicleParticipant = { ...fakeParticipant(), notifyRemoved: vi.fn() }
    controller.recordNativeCarAllocation('b', bCarId, b)
    controller.registerVehicle(b)

    const aCarId = engine.spawnCarOctane()
    const a: WorldVehicleParticipant = {
      ...fakeParticipant(),
      runGameplayCallback: () => {
        controller.removeVehicle('b')
        return undefined
      },
    }
    controller.recordNativeCarAllocation('a', aCarId, a)
    controller.registerVehicle(a)

    controller.tickFrame(0, true, 1, false) // bootstrap the clock (FixedTimestep's first-ever call always yields 0 ticks)
    // This is the frame that actually ticks (mirrors scenario 16's identical two-call bootstrap
    // pattern) — a's callback fires here, requesting b's removal, flushed before this call returns.
    controller.tickFrame(1000 / 60, true, 1, false)
    // `running: false` here only proves the flush never depended on another running/ticking frame —
    // the removal already happened by the time the previous call returned.
    controller.tickFrame(1000 / 60, false, 1, false)

    expect(controller.hasNativeCarForVehicleId('b')).toBe(false)

    controller.dispose()
  })
})
