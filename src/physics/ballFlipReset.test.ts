// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { createPhysicsWorld, type RocketSimWorldHandle } from './rocketSimBridge'
import { readCarTelemetry, readCarJumpDodgeState, readCarIsOnGround } from './telemetry'

const IDENTITY_ROT = {
  fwd: [1, 0, 0] as const,
  right: [0, 1, 0] as const,
  up: [0, 0, 1] as const,
}

function snapshot({ module, world }: RocketSimWorldHandle, car: number) {
  const heap = module.HEAPF32
  const ptr = world.getTelemetryPtr()
  return {
    ...readCarJumpDodgeState(heap, ptr, car),
    pos: readCarTelemetry(heap, ptr, car).pos,
    isOnGround: readCarIsOnGround(heap, ptr, car),
  }
}

describe('Native flip reset', () => {
  it('restores dodge eligibility when the wheels land on the ball', async () => {
    const handle = await createPhysicsWorld(120)
    const { world } = handle
    try {
      world.setBallEnabled!(true)
      const ballRadius = world.getBallRadius!()
      const ballTopZ = 93.15 + ballRadius

      // 1. Spawn an airborne vehicle, directly above the ball, falling straight down.
      const car = world.spawnCarOctane()
      const spawnZ = ballTopZ + 17 + 60
      world.setCarState(
        car,
        0,
        0,
        spawnZ,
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
      world.setCarControls(car, 0, 0, 0, 0, 0, false, false, false)
      world.step(1)
      const beforeDodge = snapshot(handle, car)
      expect(beforeDodge.isOnGround).toBe(false)

      // 2. Consume its available jump/dodge via a "stall" dodge (zero horizontal impulse) so the
      // car's fall trajectory is unperturbed and it still lands on the ball.
      world.setCarControls(car, 0, 0, 0, 0.3, -0.3, true, false, false) // yaw+roll cancel -> stall
      world.step(1)
      const afterDodgePress = snapshot(handle, car)
      world.setCarControls(car, 0, 0, 0, 0, 0, false, false, false)
      expect(afterDodgePress.hasFlipped || afterDodgePress.hasDoubleJumped).toBe(true)
      expect(Math.abs(afterDodgePress.pos.x)).toBeLessThan(1) // confirms near-zero horizontal drift from the stall

      // Verify the reset at first contact, before a later landing on the floor could mask a failure.
      let contact = afterDodgePress
      for (let i = 0; i < 178 && !contact.isOnGround; i++) {
        world.step(1)
        contact = snapshot(handle, car)
      }
      expect(contact.isOnGround).toBe(true)
      expect(contact.pos.z).toBeGreaterThan(ballTopZ - 30)
      expect(contact.hasFlipped).toBe(false)
      expect(contact.hasDoubleJumped).toBe(false)

      // The stall can still be active on contact. Jump off the ball once it ends.
      for (let i = 0; i < 120 && snapshot(handle, car).isFlipping; i++) world.step(1)
      const ready = snapshot(handle, car)
      expect(ready.isFlipping).toBe(false)
      expect(ready.pos.z).toBeGreaterThan(ballTopZ - 30)
      world.setCarControls(car, 0, 0, 0, 0, 0, true, false, false)
      world.step(9)
      world.setCarControls(car, 0, 0, 0, 0, 0, false, false, false)
      world.step(1)
      expect(snapshot(handle, car).isOnGround).toBe(false)
      world.setCarControls(car, 0, 0, -1, 0, 0, true, false, false)
      world.step(1)
      const dodge = snapshot(handle, car)
      expect(dodge.isFlipping || dodge.hasFlipped).toBe(true)
    } finally {
      world.delete()
    }
  })
})
