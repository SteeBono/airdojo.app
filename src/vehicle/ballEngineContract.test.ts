// @vitest-environment node
//
// Loads the real Emscripten/Embind WASM module — breaks under jsdom's fake origin, same root cause
// as physicsWorldOrchestration.test.ts. Mocks `@/physics/engine`'s `createPhysicsEngine` export (scoped
// to this file only — Vitest's module registry is per test file) so individual tests can wrap the REAL
// resolved engine and selectively simulate a legacy WASM binary or observe call ordering, without
// touching any other test file's untouched, fully-real engine.
import { describe, expect, it, vi, type Mock } from 'vitest'
import { CURATED_COURSES } from '@/maps/courses/registry'
import { PhysicsWorldController } from './PhysicsWorldController'
import type * as EngineModule from '@/physics/engine'

// `vi.mock(...)` calls are hoisted above every other top-level statement in this file, including
// plain `let`/`const` declarations — capturing the real implementation in an ordinary module-scope
// variable would throw a TDZ ReferenceError the moment the hoisted factory runs. `vi.hoisted()` is
// the documented escape hatch: its own initializer runs at the same hoisted point the mock factory
// does, so the container exists by the time the factory assigns into it.
const mocks = vi.hoisted(() => ({
  realCreatePhysicsEngine: undefined as unknown as typeof EngineModule.createPhysicsEngine,
}))

vi.mock('@/physics/engine', async (importOriginal) => {
  const actual = await importOriginal<typeof EngineModule>()
  mocks.realCreatePhysicsEngine = actual.createPhysicsEngine
  return { ...actual, createPhysicsEngine: vi.fn(actual.createPhysicsEngine) }
})

import { createPhysicsEngine } from '@/physics/engine'

function waitForReady(world: PhysicsWorldController): Promise<void> {
  return new Promise((resolve) => {
    const check = () => (world.isReady ? resolve() : setTimeout(check, 5))
    check()
  })
}

describe('ball lifecycle — engine contract safety nets', () => {
  it('reflects the ACTUAL native outcome, not merely the request: a legacy WASM binary where setBallEnabled silently no-ops never leaves tickFrame() throwing every frame', async () => {
    const mockedCreate = createPhysicsEngine as unknown as Mock
    mockedCreate.mockImplementationOnce(
      async (...args: Parameters<typeof mocks.realCreatePhysicsEngine>) => {
        const engine = await mocks.realCreatePhysicsEngine(...args)
        // Simulate `engine.ts`'s own documented feature-detection fallback for a WASM binary that
        // predates ball support: setBallEnabled silently no-ops, isBallEnabled always reports false,
        // and getBallTelemetry throws (exactly as engine.ts's real implementation does whenever the
        // ball isn't actually enabled natively).
        engine.setBallEnabled = () => {}
        engine.isBallEnabled = () => false
        engine.getBallTelemetry = () => {
          throw new Error('getBallTelemetry(): the ball is not currently enabled')
        }
        return engine
      },
    )

    const world = new PhysicsWorldController()
    world.recreate({ tickRate: 120, ballEnabled: true })
    await waitForReady(world)

    // The controller must reflect reality, not the request — otherwise every subsequent tick would
    // call the now-throwing getBallTelemetry() unconditionally.
    expect(world.isBallEnabled).toBe(false)

    expect(() => world.tickFrame(0, true, 1, false)).not.toThrow()
    expect(() => world.tickFrame(1000 / 60, true, 1, false)).not.toThrow()

    world.dispose()
  })

  it('recreate() always enables the ball (if requested) BEFORE registering native map geometry, regardless of config key order — the ordering the documented custom-geometry activation-order limitation depends on', async () => {
    const mockedCreate = createPhysicsEngine as unknown as Mock
    const callOrder: string[] = []
    mockedCreate.mockImplementationOnce(
      async (...args: Parameters<typeof mocks.realCreatePhysicsEngine>) => {
        const engine = await mocks.realCreatePhysicsEngine(...args)
        const originalSetBallEnabled = engine.setBallEnabled.bind(engine)
        const originalLoadNativeMapGeometry = engine.loadNativeMapGeometry.bind(engine)
        engine.setBallEnabled = (enabled: boolean) => {
          callOrder.push('setBallEnabled')
          originalSetBallEnabled(enabled)
        }
        engine.loadNativeMapGeometry = (map) => {
          callOrder.push('loadNativeMapGeometry')
          return originalLoadNativeMapGeometry(map)
        }
        return engine
      },
    )

    const world = new PhysicsWorldController()
    world.recreate({
      tickRate: 120,
      ballEnabled: true,
      nativeMap: CURATED_COURSES[0]!.map,
    })
    await waitForReady(world)

    expect(callOrder).toEqual(['setBallEnabled', 'loadNativeMapGeometry'])
    expect(world.isBallEnabled).toBe(true)

    world.dispose()
  })
})
