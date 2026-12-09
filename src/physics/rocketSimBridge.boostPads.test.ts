// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { createPhysicsWorld } from './rocketSimBridge'

describe('native THE_VOID boost pads (requires rebuilt WASM)', () => {
  it('picks up, clamps, resets, respects height, cooldown and suspend; IDs stay stable', async () => {
    const { module, world } = await createPhysicsWorld(120)
    try {
      expect(world.getBoostPadCount!()).toBe(0)
      const small = world.addBoostPad!(0, 0, 70, false)
      const big = world.addBoostPad!(1000, 0, 73, true)
      expect([small, big]).toEqual([0, 1])
      const car = world.spawnCarOctane()
      const teleport = (x: number, z: number, boost: number) =>
        world.setCarState(car, x, 0, z, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, boost)
      const boost = () =>
        module.HEAPF32[world.getTelemetryPtr() / 4 + car * world.getTelemetryFloatsPerCar() + 19]
      teleport(0, 500, 20)
      world.step(1)
      expect(boost()).toBeCloseTo(20)
      teleport(0, 17, 20)
      world.setBoostPadsSuspended!(true)
      world.step(10)
      expect(boost()).toBeCloseTo(20)
      expect(world.isBoostPadActive!(small)).toBe(true)
      world.setBoostPadsSuspended!(false)
      world.step(1)
      expect(boost()).toBeCloseTo(32)
      expect(world.getBoostPadCooldown!(small)).toBeCloseTo(4)
      expect(world.getBoostPadActiveMask!(0)).toBe(2)
      world.step(1)
      expect(boost()).toBeCloseTo(32)
      teleport(1000, 17, 95)
      world.step(1)
      expect(boost()).toBeCloseTo(100)
      expect(world.getBoostPadCooldown!(big)).toBeCloseTo(10)
      teleport(2000, 17, 0)
      const before = world.getBoostPadCooldown!(small)
      world.setBoostPadsSuspended!(true)
      world.step(60)
      world.setBoostPadsSuspended!(false)
      expect(world.getBoostPadCooldown!(small)).toBe(before)
      world.step(481)
      expect(world.isBoostPadActive!(small)).toBe(true)
      expect(world.isBoostPadActive!(big)).toBe(false)
      world.step(720)
      expect(world.isBoostPadActive!(big)).toBe(true)
      teleport(0, 17, 95)
      world.step(1)
      expect(boost()).toBeCloseTo(100)
      world.resetBoostPads!()
      expect(world.getBoostPadActiveMask!(0)).toBe(3)
      expect(world.getBoostPadCooldown!(small)).toBe(0)
      expect(world.getBoostPadCount!()).toBe(2)
      expect(world.addBoostPad!(NaN, 0, 0, false)).toBe(-1)
      expect(world.getBoostPadCooldown!(-1)).toBe(-1)
    } finally {
      world.delete()
    }
  })
})
