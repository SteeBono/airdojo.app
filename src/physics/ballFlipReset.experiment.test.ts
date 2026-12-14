// @vitest-environment node
//
// Loads the real Emscripten/Embind WASM module — breaks under jsdom's fake origin.

import { describe, expect, it } from 'vitest'
import { createPhysicsWorld } from './rocketSimBridge'

const IDENTITY_ROT = {
  fwd: [1, 0, 0] as const,
  right: [0, 1, 0] as const,
  up: [0, 0, 1] as const,
}

interface Snapshot {
  tick: number
  pos: [number, number, number]
  isOnGround: boolean
  wheelsWithContact: [boolean, boolean, boolean, boolean]
  isJumping: boolean
  hasJumped: boolean
  isFlipping: boolean
  hasFlipped: boolean
  hasDoubleJumped: boolean
}

function snapshot(
  module: Awaited<ReturnType<typeof createPhysicsWorld>>['module'],
  world: Awaited<ReturnType<typeof createPhysicsWorld>>['world'],
  carId: number,
  tick: number,
): Snapshot {
  const stride = world.getTelemetryFloatsPerCar()
  const ptr = world.getTelemetryPtr() / 4 + carId * stride
  const f = module.HEAPF32
  return {
    tick,
    pos: [f[ptr + 0]!, f[ptr + 1]!, f[ptr + 2]!],
    isOnGround: f[ptr + 18] !== 0,
    wheelsWithContact: [f[ptr + 21] !== 0, f[ptr + 22] !== 0, f[ptr + 23] !== 0, f[ptr + 24] !== 0],
    isJumping: f[ptr + 25] !== 0,
    hasJumped: f[ptr + 26] !== 0,
    isFlipping: f[ptr + 27] !== 0,
    hasFlipped: f[ptr + 28] !== 0,
    hasDoubleJumped: f[ptr + 29] !== 0,
  }
}

describe('native flip-reset-on-ball experimental validation', () => {
  it('EXPERIMENT: does landing on the ball (wheel contact) reset flip/double-jump eligibility?', async () => {
    const { module, world } = await createPhysicsWorld(120)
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
      const beforeDodge = snapshot(module, world, car, 1)
      expect(beforeDodge.isOnGround).toBe(false)

      // 2. Consume its available jump/dodge via a "stall" dodge (zero horizontal impulse) so the
      // car's fall trajectory is unperturbed and it still lands on the ball.
      world.setCarControls(car, 0, 0, 0, 0.3, -0.3, true, false, false) // yaw+roll cancel -> stall
      world.step(1)
      const afterDodgePress = snapshot(module, world, car, 2)
      world.setCarControls(car, 0, 0, 0, 0, 0, false, false, false)
      expect(afterDodgePress.hasFlipped || afterDodgePress.hasDoubleJumped).toBe(true)
      expect(Math.abs(afterDodgePress.pos[0])).toBeLessThan(1) // confirms near-zero horizontal drift from the stall

      // 3. Fall the rest of the way onto the ball; record the first tick of real ground contact.
      const history: Snapshot[] = [beforeDodge, afterDodgePress]
      let firstGroundedTick: Snapshot | null = null
      for (let t = 3; t <= 180; t++) {
        world.step(1)
        const s = snapshot(module, world, car, t)
        history.push(s)
        if (s.isOnGround && !firstGroundedTick) firstGroundedTick = s
      }

      console.log('--- Ball flip-reset experiment: tick history (every 10th + all transitions) ---')
      history.forEach((s, i) => {
        const prev = history[i - 1]
        if (
          i % 10 === 0 ||
          !prev ||
          prev.isOnGround !== s.isOnGround ||
          prev.hasFlipped !== s.hasFlipped
        ) {
          console.log(JSON.stringify(s))
        }
      })
      console.log(
        '--- First grounded tick:',
        firstGroundedTick ? JSON.stringify(firstGroundedTick) : 'NEVER GROUNDED',
        '(ball top surface z ~',
        ballTopZ.toFixed(1),
        ') ---',
      )

      expect(firstGroundedTick).not.toBeNull()
      if (!firstGroundedTick) return

      // Confirm this is actually ball contact, not a missed landing on the floor (z near 17-20uu).
      const landedOnBall = firstGroundedTick.pos[2] > ballTopZ - 30
      console.log(
        `--- Landed on ${landedOnBall ? 'BALL' : 'FLOOR (missed the ball)'} at z=${firstGroundedTick.pos[2].toFixed(2)} ---`,
      )
      expect(landedOnBall).toBe(true)

      const resetOccurredOnBall =
        !firstGroundedTick.hasFlipped && !firstGroundedTick.hasDoubleJumped

      // 4. Attempt another dodge: first a ground jump (correct native sequence — a single jump
      // press from grounded starts a normal jump, not a dodge attempt), hold past JUMP_MIN_TIME,
      // release, then press again with stick input once airborne for the actual dodge attempt.
      let t = firstGroundedTick.tick
      world.setCarControls(car, 0, 0, 0, 0, 0, true, false, false) // press 1: ground jump start
      for (let i = 0; i < 5; i++) {
        t++
        world.step(1)
      }
      world.setCarControls(car, 0, 0, 0, 0, 0, false, false, false) // release
      t++
      world.step(1)
      const afterFirstJumpRelease = snapshot(module, world, car, t)
      world.setCarControls(car, 0, 0, -1, 0, 0, true, false, false) // press 2: dodge attempt (forward pitch)
      t++
      world.step(1)
      const afterSecondDodgeAttempt = snapshot(module, world, car, t)
      world.setCarControls(car, 0, 0, 0, 0, 0, false, false, false)

      console.log('--- After first-jump release:', JSON.stringify(afterFirstJumpRelease), '---')
      console.log('--- After second dodge attempt:', JSON.stringify(afterSecondDodgeAttempt), '---')

      const secondDodgeAccepted =
        afterSecondDodgeAttempt.isFlipping || afterSecondDodgeAttempt.hasFlipped

      console.log(
        `--- FINDING: ground-reset-on-ball ${resetOccurredOnBall ? 'OCCURRED' : 'DID NOT OCCUR'}; ` +
          `post-landing re-dodge ${secondDodgeAccepted ? 'ACCEPTED' : 'REJECTED'} ---`,
      )

      expect(resetOccurredOnBall).toBe(true)
      expect(secondDodgeAccepted).toBe(true)
    } finally {
      world.delete()
    }
  })
})
