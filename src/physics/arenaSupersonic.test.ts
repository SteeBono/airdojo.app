// @vitest-environment node
import { describe, expect, it } from 'vitest'
import { ARENA_WORLD_BOUNDS, registerArenaCollisionMesh } from './arenaCollision'
import { buildArenaCollisionGeometry } from './arenaPhysicsGeometry'
import { createPhysicsWorld } from './rocketSimBridge'

// Regression seeds reproduced in the offline WASM experiment. These are not
// exhaustive and must not be used to claim collision parity with Rocket League.
const cases = [
  {
    side: -1,
    along: -777,
    angle: -17,
    speed: 2200,
    boost: false,
  },
  {
    side: -1,
    along: 321,
    angle: 0,
    speed: 2300,
    boost: true,
  },
  {
    side: 1,
    along: -777,
    angle: 35,
    speed: 2200,
    boost: true,
  },
  {
    side: 1,
    along: 1357,
    angle: -17,
    speed: 2200,
    boost: true,
  },
] as const
const collision = buildArenaCollisionGeometry()

describe('Arena supersonic side-bank regressions', () => {
  for (const test of cases)
    it(`climbs smoothly: ${JSON.stringify(test)}`, async () => {
      const { module, world } = await createPhysicsWorld(120, {
        ...ARENA_WORLD_BOUNDS,
        includeDefaultWalls: true,
        wallExtentX: 4096,
        wallHeight: 2048,
      })
      try {
        world.setBallEnabled!(false)
        registerArenaCollisionMesh(module, world, collision)
        const car = world.spawnCarOctane(),
          angle = (test.angle * Math.PI) / 180
        const dx = test.side * Math.cos(angle),
          dy = test.side * Math.sin(angle)
        const x = test.side * (4096 - 850),
          y = test.along - (850 * dy) / Math.cos(angle)
        world.setCarState(
          car,
          x,
          y,
          17.03,
          dx,
          dy,
          0,
          -dy,
          dx,
          0,
          0,
          0,
          1,
          dx * test.speed,
          dy * test.speed,
          0,
          0,
          0,
          0,
          100,
        )
        world.setInfiniteBoost(test.boost)
        let previous: number = test.speed,
          loss = 0,
          entered = false,
          enteredSupersonic = false,
          climbed = false
        for (let tick = 0; tick < 300; tick++) {
          world.setCarControls(car, 1, 0, 0, 0, 0, false, test.boost, false)
          world.step(1)
          const offset = world.getTelemetryPtr() / 4 + car * world.getTelemetryFloatsPerCar(),
            b = module.HEAPF32
          const speed = Math.hypot(b[offset + 12]!, b[offset + 13]!, b[offset + 14]!)
          if (!entered && test.side * b[offset]! > 3696) {
            entered = true
            enteredSupersonic = b[offset + 20]! > 0.5
          }
          if (entered && b[offset + 2]! < 500) loss = Math.max(loss, previous - speed)
          previous = speed
          if (b[offset + 2]! > 500 && test.side * b[offset + 9]! < -0.8 && b[offset + 18]! > 0.5) {
            climbed = true
            break
          }
        }
        expect(enteredSupersonic).toBe(true)
        expect(climbed).toBe(true)
        expect(loss).toBeLessThan(300)
      } finally {
        world.delete()
      }
    })
})
