// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPhysicsEngine } from './engine'
import { createPhysicsWorld, type RocketSimWorldHandle } from './rocketSimBridge'
import { TELEMETRY_FLOATS_PER_CAR } from './telemetry'
import { BALL_TELEMETRY_FLOATS } from './ballTelemetry'

vi.mock('./rocketSimBridge', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./rocketSimBridge')>()),
  createPhysicsWorld: vi.fn(),
}))

const create = vi.mocked(createPhysicsWorld)
function fakeWorld(carFloats = TELEMETRY_FLOATS_PER_CAR, ballFloats = BALL_TELEMETRY_FLOATS) {
  const world = {
    delete: vi.fn(),
    getTelemetryFloatsPerCar: () => carFloats,
    getBallTelemetryFloatCount: () => ballFloats,
  }
  create.mockResolvedValueOnce({ world, module: {} } as unknown as RocketSimWorldHandle)
  return world
}

describe('native engine initialization', () => {
  beforeEach(() => {
    create.mockReset()
  })
  it('releases the allocated world if car telemetry layout validation fails', async () => {
    const world = fakeWorld(TELEMETRY_FLOATS_PER_CAR - 1)
    await expect(createPhysicsEngine()).rejects.toThrow('Telemetry layout mismatch')
    expect(world.delete).toHaveBeenCalledTimes(1)
  })
  it('releases the allocated world if ball telemetry layout validation fails', async () => {
    const world = fakeWorld(TELEMETRY_FLOATS_PER_CAR, BALL_TELEMETRY_FLOATS - 1)
    await expect(createPhysicsEngine()).rejects.toThrow('Ball telemetry layout mismatch')
    expect(world.delete).toHaveBeenCalledTimes(1)
  })
  it('disposes an initialized world only once', async () => {
    const world = fakeWorld()
    const engine = await createPhysicsEngine()
    engine.dispose()
    engine.dispose()
    expect(world.delete).toHaveBeenCalledTimes(1)
  })
  it('rejects invalid tick rates before allocating a native world', async () => {
    await expect(createPhysicsEngine(NaN)).rejects.toThrow('tickRate')
    await expect(createPhysicsEngine(121)).rejects.toThrow('tickRate')
    expect(create).not.toHaveBeenCalled()
  })
})
