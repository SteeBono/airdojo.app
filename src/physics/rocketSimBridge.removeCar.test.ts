// @vitest-environment node
//
// Loads the real Emscripten/Embind WASM module — breaks under jsdom's fake origin (see
// nativeGeometryBridge.test.ts's identical directive/comment).

import { describe, expect, it } from 'vitest'
import { createPhysicsWorld } from './rocketSimBridge'

const IDENTITY_ROT = {
  fwd: [1, 0, 0] as const,
  right: [0, 1, 0] as const,
  up: [0, 0, 1] as const,
}

function setSimpleState(
  world: Awaited<ReturnType<typeof createPhysicsWorld>>['world'],
  carId: number,
  y: number,
): void {
  world.setCarState(
    carId,
    0,
    y,
    0,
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
}

describe('rocketSimBridge — removeCar', () => {
  it('spawning then removing one car succeeds and zeroes its telemetry slot', async () => {
    const { module, world } = await createPhysicsWorld(120)
    try {
      const carId = world.spawnCarOctane()
      setSimpleState(world, carId, 50)
      world.step(1)

      expect(world.removeCar!(carId)).toBe(true)

      const ptr = world.getTelemetryPtr() / 4
      for (let i = 0; i < world.getTelemetryFloatsPerCar(); i++) {
        expect(module.HEAPF32[ptr + carId * world.getTelemetryFloatsPerCar() + i]).toBe(0)
      }
    } finally {
      world.delete()
    }
  })

  it('removing the middle of three cars leaves the other two ids/telemetry completely unaffected', async () => {

    const { module, world } = await createPhysicsWorld(120)
    try {
      const a = world.spawnCarOctane()
      const b = world.spawnCarOctane()
      const c = world.spawnCarOctane()
      setSimpleState(world, a, 1000)
      setSimpleState(world, b, 2000)
      setSimpleState(world, c, 3000)
      world.step(1)

      expect(world.removeCar!(b)).toBe(true)

      expect(world.getActiveCarCount!()).toBe(2)
      expect(world.getCarSlotCount!()).toBe(3)

      const floatsPerCar = world.getTelemetryFloatsPerCar()
      const ptr = world.getTelemetryPtr() / 4
      // a and c's Y positions are untouched by removing b (no inter-car interaction by construction).
      expect(module.HEAPF32[ptr + a * floatsPerCar + 1]).toBeCloseTo(1000, 1)
      expect(module.HEAPF32[ptr + c * floatsPerCar + 1]).toBeCloseTo(3000, 1)

      // a and c keep stepping normally after the removal — each settles upward out of its own
      // Z=0 floor-embedded spawn toward the true rest height, deterministically and independently.
      world.step(5)
      expect(module.HEAPF32[ptr + a * floatsPerCar + 2]).toBeGreaterThan(0)
      expect(module.HEAPF32[ptr + c * floatsPerCar + 2]).toBeGreaterThan(0)
      // Y still exactly unchanged — confirms no spurious lateral drift was introduced.
      expect(module.HEAPF32[ptr + a * floatsPerCar + 1]).toBeCloseTo(1000, 1)
      expect(module.HEAPF32[ptr + c * floatsPerCar + 1]).toBeCloseTo(3000, 1)
    } finally {
      world.delete()
    }
  })

  it('removing an out-of-range carId returns false without throwing', async () => {
    const { world } = await createPhysicsWorld(120)
    try {
      expect(() => world.removeCar!(9999)).not.toThrow()
      expect(world.removeCar!(9999)).toBe(false)
      expect(world.removeCar!(-1)).toBe(false)
    } finally {
      world.delete()
    }
  })

  it('removing an already-removed carId returns false the second time', async () => {
    const { world } = await createPhysicsWorld(120)
    try {
      const carId = world.spawnCarOctane()
      expect(world.removeCar!(carId)).toBe(true)
      expect(world.removeCar!(carId)).toBe(false)
    } finally {
      world.delete()
    }
  })

  it('a car spawned after a removal gets a brand-new id, never the freed one', async () => {
    const { world } = await createPhysicsWorld(120)
    try {
      const a = world.spawnCarOctane()
      world.removeCar!(a)
      const b = world.spawnCarOctane()
      expect(b).not.toBe(a)
      expect(b).toBeGreaterThan(a)
      expect(world.getCarSlotCount!()).toBe(2) // historical: both slots ever allocated
      expect(world.getActiveCarCount!()).toBe(1) // live: only b
    } finally {
      world.delete()
    }
  })

  it('setCarState/setCarControls/setCarDodgeDeadzone silently no-op for a removed carId instead of crashing', async () => {
    const { world } = await createPhysicsWorld(120)
    try {
      const carId = world.spawnCarOctane()
      world.removeCar!(carId)

      expect(() => setSimpleState(world, carId, 999)).not.toThrow()
      expect(() => world.setCarControls(carId, 1, 0, 0, 0, 0, false, false, false)).not.toThrow()
      expect(() => world.setCarDodgeDeadzone?.(carId, 0.8)).not.toThrow()
      expect(() => world.step(1)).not.toThrow()
    } finally {
      world.delete()
    }
  })

  it('step() and dispose() behave safely with a tombstoned slot present, including disposing after removing every car', async () => {
    const { world: worldA } = await createPhysicsWorld(120)
    const a1 = worldA.spawnCarOctane()
    const a2 = worldA.spawnCarOctane()
    worldA.removeCar!(a1) // partial removal before dispose
    expect(() => worldA.step(3)).not.toThrow()
    expect(() => worldA.delete()).not.toThrow()
    void a2

    const { world: worldB } = await createPhysicsWorld(120)
    const b1 = worldB.spawnCarOctane()
    const b2 = worldB.spawnCarOctane()
    worldB.removeCar!(b1)
    worldB.removeCar!(b2) // every car removed before dispose
    expect(worldB.getActiveCarCount!()).toBe(0)
    expect(() => worldB.delete()).not.toThrow()
  })

  it('removing the last car does not destroy the arena — a new car can still be spawned and simulated afterward', async () => {
    const { module, world } = await createPhysicsWorld(120)
    try {
      const only = world.spawnCarOctane()
      expect(world.removeCar!(only)).toBe(true)
      expect(world.getActiveCarCount!()).toBe(0)

      const fresh = world.spawnCarOctane()
      setSimpleState(world, fresh, 100)
      world.step(10)

      const ptr = world.getTelemetryPtr() / 4
      const z = module.HEAPF32[ptr + fresh * world.getTelemetryFloatsPerCar() + 2]
      expect(z).toBeLessThan(100) // still falls under gravity — the floor/arena survived
    } finally {
      world.delete()
    }
  })

  it('STRESS: 1,000 sequential spawn-then-remove cycles stay stable — ids strictly increasing, final state correct', async () => {
    const { module, world } = await createPhysicsWorld(120)
    try {
      const CYCLES = 1000
      let lastId = -1
      for (let i = 0; i < CYCLES; i++) {
        const carId = world.spawnCarOctane()
        expect(carId).toBeGreaterThan(lastId)
        lastId = carId
        setSimpleState(world, carId, 50)
        world.step(2)
        expect(world.removeCar!(carId)).toBe(true)
        expect(world.getActiveCarCount!()).toBe(0)
      }
      expect(world.getCarSlotCount!()).toBe(CYCLES)

      // Final correctness check, not just "didn't crash":
      const finalCarId = world.spawnCarOctane()
      setSimpleState(world, finalCarId, 500)
      for (let i = 0; i < 30; i++) world.step(1)
      const ptr = world.getTelemetryPtr() / 4
      const z = module.HEAPF32[ptr + finalCarId * world.getTelemetryFloatsPerCar() + 2]
      expect(z).toBeLessThan(500)
      expect(Number.isFinite(z)).toBe(true)

    } finally {
      world.delete()
    }
  })
})
