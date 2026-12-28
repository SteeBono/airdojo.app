// @vitest-environment node
import { describe, it, expect } from 'vitest'
import { ARENA, buildArenaGeometry } from './arenaGeometry'
import { ARENA_WORLD_BOUNDS, registerArenaCollision } from './arenaCollision'
import { createPhysicsWorld } from './rocketSimBridge'

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1] as const
const BALL_CASES = [
  {
    name: 'side wall',
    initial: [3500, 0, 500, 1800, 0, 0],
    axis: 0,
    limit: ARENA.halfWidth,
    ticks: 120,
  },
  {
    name: 'back wall',
    initial: [2000, 4500, 500, 0, 1800, 0],
    axis: 1,
    limit: ARENA.halfLength,
    ticks: 120,
  },
  {
    name: 'ceiling',
    initial: [0, 0, 1500, 0, 0, 1800],
    axis: 2,
    limit: ARENA.height,
    ticks: 120,
  },
  {
    name: 'goal tunnel',
    initial: [0, 4700, 100, 0, 1800, 0],
    axis: 1,
    limit: ARENA.halfLength + ARENA.goalDepth,
    ticks: 150,
  },
] as const

describe('procedural arena', () => {
  it('creates valid non-degenerate indexed triangles', { timeout: 10_000 }, () => {
    const { positions, indices } = buildArenaGeometry()
    expect(indices.length % 3).toBe(0)
    expect(positions.every(Number.isFinite)).toBe(true)
    for (let i = 0; i < indices.length; i += 3) {
      const a = indices[i]! * 3,
        b = indices[i + 1]! * 3,
        c = indices[i + 2]! * 3
      expect(Math.min(a, b, c)).toBeGreaterThanOrEqual(0)
      expect(Math.max(a, b, c) + 2).toBeLessThan(positions.length)
      const ux = positions[b]! - positions[a]!,
        uy = positions[b + 1]! - positions[a + 1]!,
        uz = positions[b + 2]! - positions[a + 2]!
      const vx = positions[c]! - positions[a]!,
        vy = positions[c + 1]! - positions[a + 1]!,
        vz = positions[c + 2]! - positions[a + 2]!
      expect(Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx)).toBeGreaterThan(
        0.001,
      )
    }
  })
  for (const test of BALL_CASES) {
    it(`contains the ball at the ${test.name}`, async () => {
      const { module, world } = await createPhysicsWorld(120, ARENA_WORLD_BOUNDS)
      try {
        world.setBallEnabled!(true)
        registerArenaCollision(module, world)
        const [x, y, z, vx, vy, vz] = test.initial
        world.setBallState!(x, y, z, ...IDENTITY, vx, vy, vz, 0, 0, 0)
        let max = -Infinity
        for (let i = 0; i < test.ticks; i++) {
          world.step(1)
          const offset = world.getBallTelemetryPtr!() / 4
          max = Math.max(max, module.HEAPF32[offset + test.axis]!)
        }
        expect(max).toBeLessThan(test.limit)
        if (test.name === 'goal tunnel') expect(max).toBeGreaterThan(ARENA.halfLength)
      } finally {
        world.delete()
      }
    })
  }
  it('drives from the floor up the wall and onto the ceiling with wheel contact', async () => {
    const { module, world } = await createPhysicsWorld(120, ARENA_WORLD_BOUNDS)
    try {
      world.setBallEnabled!(true)
      registerArenaCollision(module, world)
      const car = world.spawnCarOctane()
      world.setCarState(car, 3200, 0, 17.03, ...IDENTITY, 1000, 0, 0, 0, 0, 0, 100)
      world.setInfiniteBoost(true)
      let onWall = false,
        onCeiling = false
      for (let i = 0; i < 255; i++) {
        world.setCarControls(car, 1, 0, 0, 0, 0, false, true, false)
        world.step(1)
        const o = world.getTelemetryPtr() / 4 + car * world.getTelemetryFloatsPerCar()
        const b = module.HEAPF32
        const grounded = b[o + 18]! > 0.5
        if (grounded && b[o + 2]! > 500 && b[o + 9]! < -0.8) onWall = true
        if (grounded && b[o + 2]! > ARENA.height - 100 && b[o + 11]! < -0.9) onCeiling = true
      }
      expect(onWall).toBe(true)
      expect(onCeiling).toBe(true)
    } finally {
      world.delete()
    }
  })
  it('drives up the back wall and reaches the ceiling with wheel contact', async () => {
    const { module, world } = await createPhysicsWorld(120, ARENA_WORLD_BOUNDS)
    try {
      world.setBallEnabled!(true)
      registerArenaCollision(module, world)
      const car = world.spawnCarOctane()
      world.setCarState(
        car,
        1800,
        4200,
        17.03,
        0,
        1,
        0,
        -1,
        0,
        0,
        0,
        0,
        1,
        0,
        1000,
        0,
        0,
        0,
        0,
        100,
      )
      world.setInfiniteBoost(true)
      let onWall = false,
        onCeiling = false
      for (let i = 0; i < 360; i++) {
        world.setCarControls(car, 1, 0, 0, 0, 0, false, true, false)
        world.step(1)
        const o = world.getTelemetryPtr() / 4 + car * world.getTelemetryFloatsPerCar(),
          b = module.HEAPF32
        if (b[o + 18]! > 0.5 && b[o + 2]! > 500 && b[o + 10]! < -0.8) onWall = true
        if (b[o + 18]! > 0.5 && b[o + 2]! > ARENA.height - 100 && b[o + 11]! < -0.9)
          onCeiling = true
      }
      expect(onWall).toBe(true)
      expect(onCeiling).toBe(true)
    } finally {
      world.delete()
    }
  })
  it('bounces the ball before the new diagonal corner boundary', async () => {
    const { module, world } = await createPhysicsWorld(120, ARENA_WORLD_BOUNDS)
    try {
      world.setBallEnabled!(true)
      registerArenaCollision(module, world)
      world.setBallState!(3000, 4000, 500, ...IDENTITY, 1400, 1400, 0, 0, 0, 0)
      let max = -Infinity
      for (let i = 0; i < 180; i++) {
        world.step(1)
        const o = world.getBallTelemetryPtr!() / 4,
          b = module.HEAPF32
        max = Math.max(max, b[o]! + b[o + 1]!)
      }
      expect(max).toBeGreaterThan(7600)
      expect(max).toBeLessThan(8064)
    } finally {
      world.delete()
    }
  })

  it('collects a native small boost pad on the arena floor', async () => {
    const { module, world } = await createPhysicsWorld(120, ARENA_WORLD_BOUNDS)
    try {
      world.setBallEnabled!(true)
      registerArenaCollision(module, world)
      expect(world.addBoostPad!(0, -1024, 70, false)).toBe(0)
      const car = world.spawnCarOctane()
      world.setCarState(car, 0, -1024, 17.03, ...IDENTITY, 0, 0, 0, 0, 0, 0, 20)
      world.step(5)
      const o = world.getTelemetryPtr() / 4 + car * world.getTelemetryFloatsPerCar()
      expect(module.HEAPF32[o + 19]).toBeCloseTo(32)
      expect(world.isBoostPadActive!(0)).toBe(false)
    } finally {
      world.delete()
    }
  })
})
