// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPhysicsEngine, type PhysicsEngine } from '@/physics/engine'
import { PhysicsWorldController } from './PhysicsWorldController'

vi.mock('@/physics/engine', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/physics/engine')>()),
  createPhysicsEngine: vi.fn(),
}))

const create = vi.mocked(createPhysicsEngine)
const flush = async () => {
  await Promise.resolve()
  await Promise.resolve()
}
function fakeEngine() {
  return {
    dispose: vi.fn(),
    isBallEnabled: vi.fn(() => false),
    setBallEnabled: vi.fn(),
    loadArenaGeometry: vi.fn(),
  }
}
const asEngine = (value: ReturnType<typeof fakeEngine>) => value as unknown as PhysicsEngine

describe('world initialization failure ownership', () => {
  beforeEach(() => {
    create.mockReset()
  })

  it('reports an active creation failure rather than leaving the world loading', async () => {
    const failure = new Error('WASM unavailable')
    create.mockRejectedValueOnce(failure)
    const changed = vi.fn()
    const controller = new PhysicsWorldController(changed)
    controller.recreate({ tickRate: 120 })
    await flush()
    expect(controller.isReady).toBe(false)
    expect(controller.initializationError?.cause).toBe(failure)
    expect(changed).toHaveBeenLastCalledWith(false, 1)
    controller.dispose()
  })

  it('disposes the partially initialized world when collision registration fails', async () => {
    const engine = fakeEngine()
    engine.loadArenaGeometry.mockImplementation(() => {
      throw new Error('Invalid geometry')
    })
    create.mockResolvedValueOnce(asEngine(engine))
    const controller = new PhysicsWorldController()
    controller.recreate({ tickRate: 120, arenaGeometry: true })
    await flush()
    expect(controller.initializationError?.message).toContain('Invalid geometry')
    expect(controller.getEngine()).toBeNull()
    expect(engine.dispose).toHaveBeenCalledTimes(1)
    controller.dispose()
    expect(engine.dispose).toHaveBeenCalledTimes(1)
  })

  it('ignores a stale rejected generation and keeps the replacement world ready', async () => {
    let rejectOld!: (reason: unknown) => void
    const engine = fakeEngine()
    create
      .mockImplementationOnce(
        () =>
          new Promise<PhysicsEngine>((_resolve, reject) => {
            rejectOld = reject
          }),
      )
      .mockResolvedValueOnce(asEngine(engine))
    const controller = new PhysicsWorldController()
    controller.recreate({ tickRate: 120 })
    controller.recreate({ tickRate: 120 })
    await flush()
    rejectOld(new Error('Old generation'))
    await flush()
    expect(controller.isReady).toBe(true)
    expect(controller.initializationError).toBeNull()
    expect(engine.dispose).not.toHaveBeenCalled()
    controller.dispose()
  })

  it('disposes an engine that arrives after its generation has unmounted', async () => {
    let resolveOld!: (value: PhysicsEngine) => void
    const engine = fakeEngine()
    create.mockImplementationOnce(
      () =>
        new Promise<PhysicsEngine>((resolve) => {
          resolveOld = resolve
        }),
    )
    const controller = new PhysicsWorldController()
    controller.recreate({ tickRate: 120 })
    controller.dispose()
    resolveOld(asEngine(engine))
    await flush()
    expect(engine.dispose).toHaveBeenCalledTimes(1)
    expect(controller.initializationError).toBeNull()
    expect(controller.isReady).toBe(false)
  })

  it('clears a previous failure when a new world is requested', async () => {
    const engine = fakeEngine()
    create.mockRejectedValueOnce(new Error('Load failed')).mockResolvedValueOnce(asEngine(engine))
    const controller = new PhysicsWorldController()
    controller.recreate({ tickRate: 120 })
    await flush()
    expect(controller.initializationError).not.toBeNull()
    controller.recreate({ tickRate: 120 })
    await flush()
    expect(controller.initializationError).toBeNull()
    expect(controller.isReady).toBe(true)
    controller.dispose()
  })
})
