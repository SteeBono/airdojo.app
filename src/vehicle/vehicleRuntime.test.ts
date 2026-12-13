import { describe, expect, it } from 'vitest'
import { createVehicleRuntime } from './vehicleRuntime'

describe('createVehicleRuntime', () => {
  it('returns the documented idle defaults', () => {
    const runtime = createVehicleRuntime()
    expect(runtime.velocity.toArray()).toEqual([0, 0, 0])
    expect(runtime.steering).toBe(0)
    expect(runtime.isOnGround).toBe(false)
    expect(runtime.isSupersonic).toBe(false)
    expect(runtime.isBoosting).toBe(false)
    expect(runtime.throttle).toBe(0)
    expect(runtime.acceleratePressed).toBe(false)
    expect(runtime.reversePressed).toBe(false)
    expect(runtime.isFlipping).toBe(false)
    expect(runtime.hasJumped).toBe(false)
    expect(runtime.hasDoubleJumped).toBe(false)
    expect(runtime.hasFlipped).toBe(false)
    expect(runtime.respawnId).toBe(0)
    expect(runtime.physicsReady).toBe(false)
  })

  it('gives each call its own Vector3 instance, never shared between runtimes', () => {
    const a = createVehicleRuntime()
    const b = createVehicleRuntime()
    expect(a.velocity).not.toBe(b.velocity)

    a.velocity.set(1, 2, 3)
    expect(b.velocity.toArray()).toEqual([0, 0, 0])
  })
})
