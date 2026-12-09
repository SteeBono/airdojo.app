// @vitest-environment node
//
// Loads the real Emscripten/Embind WASM module — breaks under jsdom's fake origin (see
// nativeGeometryBridge.test.ts's identical directive/comment).

import { describe, expect, it, vi } from 'vitest'
import { IDENTITY_ORIENTATION } from '@/engine/orientation'
import { createOnceWarner, createPhysicsEngine } from './engine'

describe('createOnceWarner', () => {
  it('warns only once per key, even across many calls', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const warnOnce = createOnceWarner()

    warnOnce('a', 'first a')
    warnOnce('a', 'second a message, should be suppressed')
    warnOnce('a', 'third a message, should be suppressed')
    expect(warnSpy).toHaveBeenCalledTimes(1)
    expect(warnSpy).toHaveBeenCalledWith('first a')

    // A different key warns independently — this is what makes the diagnostic-method warnings
    // (getCarSlotCount vs. getActiveCarCount vs. removeCar) distinguishable from one another.
    warnOnce('b', 'first b')
    expect(warnSpy).toHaveBeenCalledTimes(2)
    expect(warnSpy).toHaveBeenLastCalledWith('first b')

    warnSpy.mockRestore()
  })

  it('each createOnceWarner() instance tracks its own keys independently', () => {
    const warnSpy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const warnOnceA = createOnceWarner()
    const warnOnceB = createOnceWarner()

    warnOnceA('x', 'from A')
    warnOnceB('x', 'from B') // same key, different instance — must still warn
    expect(warnSpy).toHaveBeenCalledTimes(2)

    warnSpy.mockRestore()
  })
})

describe('engine.ts getCarTelemetry() — active-id guard', () => {
  it('throws for a carId that was never spawned', async () => {
    const engine = await createPhysicsEngine()
    try {
      expect(() => engine.getCarTelemetry(9999)).toThrow(/no active car/i)
    } finally {
      engine.dispose()
    }
  })

  it('throws for a negative carId', async () => {
    const engine = await createPhysicsEngine()
    try {
      expect(() => engine.getCarTelemetry(-1)).toThrow(/no active car/i)
    } finally {
      engine.dispose()
    }
  })

  it('succeeds for a freshly spawned, still-active carId', async () => {
    const engine = await createPhysicsEngine()
    try {
      const carId = engine.spawnCarOctane()
      expect(() => engine.getCarTelemetry(carId)).not.toThrow()
    } finally {
      engine.dispose()
    }
  })

  it('throws for a carId after it has been removed — the TypeScript guard, not just the native one', async () => {
    const engine = await createPhysicsEngine()
    try {
      const carId = engine.spawnCarOctane()
      engine.setCarState(
        carId,
        {
          position: [0, 50, 0],
          orientation: IDENTITY_ORIENTATION,
          linearVelocity: [0, 0, 0],
          angularVelocity: [0, 0, 0],
        },
        100,
      )
      expect(engine.removeCar(carId)).toBe(true)
      expect(() => engine.getCarTelemetry(carId)).toThrow(/no active car/i)
    } finally {
      engine.dispose()
    }
  })

  it('does not resurrect a removed carId for a sibling vehicle still registered', async () => {
    const engine = await createPhysicsEngine()
    try {
      const a = engine.spawnCarOctane()
      const b = engine.spawnCarOctane()
      engine.removeCar(a)
      expect(() => engine.getCarTelemetry(a)).toThrow(/no active car/i)
      expect(() => engine.getCarTelemetry(b)).not.toThrow()
    } finally {
      engine.dispose()
    }
  })
})

describe('engine.ts diagnostics against the real rebuilt WASM binary', () => {
  it('getCarSlotCount/getActiveCarCount reflect real native counts, never the -1 "unsupported" sentinel', async () => {
    const engine = await createPhysicsEngine()
    try {
      expect(engine.getCarSlotCount()).toBe(0)
      expect(engine.getActiveCarCount()).toBe(0)
      engine.spawnCarOctane()
      const b = engine.spawnCarOctane()
      expect(engine.getCarSlotCount()).toBe(2)
      expect(engine.getActiveCarCount()).toBe(2)
      engine.removeCar(b)
      // Historical slot count never shrinks; active count does — this distinction is the whole point.
      expect(engine.getCarSlotCount()).toBe(2)
      expect(engine.getActiveCarCount()).toBe(1)
    } finally {
      engine.dispose()
    }
  })
})
