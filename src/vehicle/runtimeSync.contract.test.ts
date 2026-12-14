import { describe, expect, it } from 'vitest'
import { Group } from 'three'
import { createVehicleRuntime } from '@/vehicle/vehicleRuntime'
import {
  applyTelemetryToRuntime,
  resetRuntimeToIdle,
  type RuntimeControlsInput,
  type RuntimeTelemetryInput,
} from './runtimeSync'
import { syncVehicleTransform } from './transformSync'
import { createThrottledPublisher } from './throttledPublish'

function telemetry(overrides: Partial<RuntimeTelemetryInput> = {}): RuntimeTelemetryInput {
  return {
    linearVelocity: [0, 0, 0],
    isOnGround: true,
    isSupersonic: false,
    isFlipping: false,
    hasJumped: false,
    hasDoubleJumped: false,
    hasFlipped: false,
    ...overrides,
  }
}

function controls(overrides: Partial<RuntimeControlsInput> = {}): RuntimeControlsInput {
  return { steer: 0, throttle: 0, ...overrides }
}

describe('resetRuntimeToIdle', () => {
  it('zeroes every field and marks physics not ready', () => {
    const runtime = createVehicleRuntime()
    runtime.velocity.set(5, 5, 5)
    runtime.steering = 1
    runtime.isOnGround = true
    runtime.isSupersonic = true
    runtime.isBoosting = true
    runtime.isFlipping = true
    runtime.hasJumped = true
    runtime.hasDoubleJumped = true
    runtime.hasFlipped = true
    runtime.throttle = 1
    runtime.physicsReady = true

    resetRuntimeToIdle(runtime, 7)

    expect(runtime.velocity.toArray()).toEqual([0, 0, 0])
    expect(runtime.steering).toBe(0)
    expect(runtime.isOnGround).toBe(false)
    expect(runtime.isSupersonic).toBe(false)
    expect(runtime.isBoosting).toBe(false)
    expect(runtime.isFlipping).toBe(false)
    expect(runtime.hasJumped).toBe(false)
    expect(runtime.hasDoubleJumped).toBe(false)
    expect(runtime.hasFlipped).toBe(false)
    expect(runtime.throttle).toBe(0)
    expect(runtime.physicsReady).toBe(false)
    expect(runtime.respawnId).toBe(7)
  })
})

describe('applyTelemetryToRuntime', () => {
  it('reflects active telemetry (ground) when not frozen and not teleporting', () => {
    const runtime = createVehicleRuntime()
    applyTelemetryToRuntime(
      runtime,
      telemetry({ linearVelocity: [1, 2, 3], isOnGround: true }),
      controls({ steer: 0.5, throttle: 0.8 }),
      {
        frozen: false,
        didTeleport: false,
        isBoosting: false,
        respawnId: 1,
      },
    )
    expect(runtime.velocity.toArray()).toEqual([1, 2, 3])
    expect(runtime.steering).toBe(0.5)
    expect(runtime.throttle).toBe(0.8)
    expect(runtime.isOnGround).toBe(true)
    expect(runtime.physicsReady).toBe(true)
  })

  it('preserves simultaneous raw inputs without changing signed throttle', () => {
    const runtime = createVehicleRuntime()
    const other = createVehicleRuntime()
    const both = controls({
      throttle: 0,
      acceleratePressed: true,
      reversePressed: true,
    })
    const active = {
      frozen: false,
      didTeleport: false,
      isBoosting: false,
      respawnId: 1,
    }
    applyTelemetryToRuntime(runtime, telemetry(), both, active)
    expect(runtime.throttle).toBe(0)
    expect(runtime.acceleratePressed).toBe(true)
    expect(runtime.reversePressed).toBe(true)
    expect(other.acceleratePressed).toBe(false)
    expect(other.reversePressed).toBe(false)
    for (const flags of [{ frozen: true }, { didTeleport: true }]) {
      applyTelemetryToRuntime(runtime, telemetry(), both, active)
      applyTelemetryToRuntime(runtime, telemetry(), both, { ...active, ...flags })
      expect(runtime.acceleratePressed).toBe(false)
      expect(runtime.reversePressed).toBe(false)
    }
    applyTelemetryToRuntime(runtime, telemetry(), both, active)
    applyTelemetryToRuntime(runtime, telemetry(), controls({ throttle: 1 }), active)
    expect(runtime.acceleratePressed).toBe(false)
    expect(runtime.reversePressed).toBe(false)
    expect(runtime.throttle).toBe(1)
    applyTelemetryToRuntime(runtime, telemetry(), both, active)
    resetRuntimeToIdle(runtime, 2)
    expect(runtime.acceleratePressed).toBe(false)
    expect(runtime.reversePressed).toBe(false)
  })

  it('reflects airborne telemetry identically to ground telemetry (isOnGround is a plain passthrough)', () => {
    const runtime = createVehicleRuntime()
    applyTelemetryToRuntime(
      runtime,
      telemetry({ linearVelocity: [0, 10, 0], isOnGround: false }),
      controls(),
      {
        frozen: false,
        didTeleport: false,
        isBoosting: false,
        respawnId: 1,
      },
    )
    expect(runtime.isOnGround).toBe(false)
    expect(runtime.velocity.toArray()).toEqual([0, 10, 0])
  })

  it('publishes the native supersonic flag and clears it on a teleport', () => {
    const runtime = createVehicleRuntime()
    const options = {
      frozen: false,
      didTeleport: false,
      isBoosting: false,
      respawnId: 1,
    }
    applyTelemetryToRuntime(runtime, telemetry({ isSupersonic: true }), controls(), options)
    expect(runtime.isSupersonic).toBe(true)
    applyTelemetryToRuntime(runtime, telemetry({ isSupersonic: false }), controls(), options)
    expect(runtime.isSupersonic).toBe(false)
    applyTelemetryToRuntime(runtime, telemetry({ isSupersonic: true }), controls(), {
      ...options,
      didTeleport: true,
    })
    expect(runtime.isSupersonic).toBe(false)
  })

  it('passes the caller-computed boost-activation flag through verbatim (both active and depleted)', () => {
    const runtime = createVehicleRuntime()
    applyTelemetryToRuntime(runtime, telemetry(), controls(), {
      frozen: false,
      didTeleport: false,
      isBoosting: true,
      respawnId: 1,
    })
    expect(runtime.isBoosting).toBe(true)

    applyTelemetryToRuntime(runtime, telemetry(), controls(), {
      frozen: false,
      didTeleport: false,
      isBoosting: false,
      respawnId: 1,
    })
    expect(runtime.isBoosting).toBe(false)
  })

  it('freezes velocity/steering/throttle to zero while paused, but still reflects isOnGround/physicsReady', () => {
    const runtime = createVehicleRuntime()
    applyTelemetryToRuntime(
      runtime,
      telemetry({ linearVelocity: [9, 9, 9], isOnGround: true }),
      controls({ steer: 1, throttle: 1 }),
      {
        frozen: true,
        didTeleport: false,
        isBoosting: false,
        respawnId: 1,
      },
    )
    expect(runtime.velocity.toArray()).toEqual([0, 0, 0])
    expect(runtime.steering).toBe(0)
    expect(runtime.throttle).toBe(0)
    expect(runtime.isOnGround).toBe(true)
    expect(runtime.physicsReady).toBe(true)
  })

  it('suppresses jump/dodge movement-event flags and zeroes throttle on a teleport (reset/respawn) tick', () => {
    const runtime = createVehicleRuntime()
    applyTelemetryToRuntime(
      runtime,
      telemetry({
        isFlipping: true,
        hasJumped: true,
        hasDoubleJumped: true,
        hasFlipped: true,
      }),
      controls({ throttle: 0.9 }),
      {
        frozen: false,
        didTeleport: true,
        isBoosting: false,
        respawnId: 5,
      },
    )
    expect(runtime.isFlipping).toBe(false)
    expect(runtime.hasJumped).toBe(false)
    expect(runtime.hasDoubleJumped).toBe(false)
    expect(runtime.hasFlipped).toBe(false)
    // "Stale telemetry prevention": throttle must not leak the pre-teleport control value through
    // on the teleport tick itself, even though we are not frozen.
    expect(runtime.throttle).toBe(0)
    expect(runtime.respawnId).toBe(5)
  })

  it('reflects real movement-event flags when not teleporting', () => {
    const runtime = createVehicleRuntime()
    applyTelemetryToRuntime(
      runtime,
      telemetry({
        isFlipping: true,
        hasJumped: true,
        hasDoubleJumped: false,
        hasFlipped: false,
      }),
      controls(),
      {
        frozen: false,
        didTeleport: false,
        isBoosting: false,
        respawnId: 1,
      },
    )
    expect(runtime.isFlipping).toBe(true)
    expect(runtime.hasJumped).toBe(true)
    expect(runtime.hasDoubleJumped).toBe(false)
  })

  it('always marks physicsReady true, regardless of frozen/teleport state', () => {
    const runtime = createVehicleRuntime()
    for (const frozen of [true, false]) {
      for (const didTeleport of [true, false]) {
        applyTelemetryToRuntime(runtime, telemetry(), controls(), {
          frozen,
          didTeleport,
          isBoosting: false,
          respawnId: 1,
        })
        expect(runtime.physicsReady).toBe(true)
      }
    }
  })

  it('keeps independent runtime instances fully isolated from one another', () => {
    const a = createVehicleRuntime()
    const b = createVehicleRuntime()
    applyTelemetryToRuntime(a, telemetry({ linearVelocity: [1, 1, 1] }), controls({ steer: 1 }), {
      frozen: false,
      didTeleport: false,
      isBoosting: true,
      respawnId: 9,
    })
    expect(b.velocity.toArray()).toEqual([0, 0, 0])
    expect(b.steering).toBe(0)
    expect(b.isBoosting).toBe(false)
    expect(b.respawnId).toBe(0)
    expect(b.physicsReady).toBe(false)
  })
})

describe('syncVehicleTransform', () => {
  it('writes position and quaternion from telemetry onto the vehicle group', () => {
    const group = new Group()
    syncVehicleTransform(
      { current: group },
      {
        position: [1, 2, 3],
        orientation: { quaternion: [0, 0.7071, 0, 0.7071] },
      },
    )
    expect(group.position.toArray()).toEqual([1, 2, 3])
    expect(group.quaternion.toArray()).toEqual([0, 0.7071, 0, 0.7071])
  })

  it('is a no-op when the ref has no current group (not yet mounted)', () => {
    expect(() =>
      syncVehicleTransform(
        { current: null },
        { position: [1, 2, 3], orientation: { quaternion: [0, 0, 0, 1] } },
      ),
    ).not.toThrow()
  })

  it("is a no-op when the ref itself is undefined (Native Course's optional vehicleRef)", () => {
    expect(() =>
      syncVehicleTransform(undefined, {
        position: [1, 2, 3],
        orientation: { quaternion: [0, 0, 0, 1] },
      }),
    ).not.toThrow()
  })
})

describe('createThrottledPublisher', () => {
  it('publishes on the first call regardless of interval', () => {
    const publisher = createThrottledPublisher()
    expect(publisher.shouldPublish(0, 120, false)).toBe(true)
  })

  it('withholds publishing until the interval elapses', () => {
    const publisher = createThrottledPublisher()
    publisher.shouldPublish(0, 120, false)
    expect(publisher.shouldPublish(50, 120, false)).toBe(false)
    expect(publisher.shouldPublish(119, 120, false)).toBe(false)
    expect(publisher.shouldPublish(120, 120, false)).toBe(true)
  })

  it('publishes immediately when forceImmediate is true, resetting the interval clock', () => {
    const publisher = createThrottledPublisher()
    publisher.shouldPublish(0, 120, false)
    expect(publisher.shouldPublish(10, 120, true)).toBe(true)
    // Clock resets from the forced publish, not the original interval start.
    expect(publisher.shouldPublish(20, 120, false)).toBe(false)
    expect(publisher.shouldPublish(130, 120, false)).toBe(true)
  })

  it('reads intervalMs fresh on every call rather than capturing it at creation', () => {
    const publisher = createThrottledPublisher()
    publisher.shouldPublish(0, 120, false)
    // A caller passing a shorter interval on a later call sees that shorter interval honored.
    expect(publisher.shouldPublish(50, 40, false)).toBe(true)
  })

  it('keeps independent publisher instances on independent clocks', () => {
    const a = createThrottledPublisher()
    const b = createThrottledPublisher()
    a.shouldPublish(0, 120, false)
    a.shouldPublish(10, 120, false)
    expect(b.shouldPublish(10, 120, false)).toBe(true)
  })
})
