import { describe, expect, it } from 'vitest'
import { VehicleRegistry } from './vehicleRegistry'

describe('VehicleRegistry — registration', () => {
  it('registers distinct participants and enumerates them in registration order', () => {
    const registry = new VehicleRegistry()
    const a = {}
    const b = {}
    const c = {}

    registry.register(a)
    registry.register(b)
    registry.register(c)

    expect(registry.size).toBe(3)
    expect(registry.values()).toEqual([a, b, c])
    expect(registry.has(a)).toBe(true)
    expect(registry.has(b)).toBe(true)
    expect(registry.has(c)).toBe(true)
  })

  it('is idempotent — registering the same participant twice is a no-op', () => {
    const registry = new VehicleRegistry()
    const participant = {}

    expect(registry.register(participant)).toBe(true) // newly added
    expect(registry.register(participant)).toBe(false) // already present

    expect(registry.size).toBe(1)
    expect(registry.values()).toEqual([participant])
  })

  it('unregister removes a participant logically, without affecting unrelated participants', () => {
    const registry = new VehicleRegistry()
    const a = {}
    const b = {}
    registry.register(a)
    registry.register(b)

    registry.unregister(a)

    expect(registry.has(a)).toBe(false)
    expect(registry.has(b)).toBe(true)
    expect(registry.size).toBe(1)
    expect(registry.values()).toEqual([b])
  })

  it('unregistering a participant that was never registered is a harmless no-op', () => {
    const registry = new VehicleRegistry()
    const participant = {}
    expect(() => registry.unregister(participant)).not.toThrow()
    expect(registry.size).toBe(0)
  })
})

describe('VehicleRegistry — native car allocation tracking', () => {
  it('tracks native car allocations independently of logical registration count', () => {
    const registry = new VehicleRegistry()
    const a = {}
    const b = {}

    registry.register(a)
    registry.register(b)
    registry.recordNativeCarAllocation('a', 0, a)
    registry.recordNativeCarAllocation('b', 1, b)

    expect(registry.nativeCarCount).toBe(2)
    expect(registry.size).toBe(2)
  })

  it('unregistering a participant never decrements nativeCarCount — the native body remains allocated', () => {
    const registry = new VehicleRegistry()
    const a = {}
    registry.register(a)
    registry.recordNativeCarAllocation('a', 0, a)

    registry.unregister(a)

    expect(registry.size).toBe(0)
    expect(registry.nativeCarCount).toBe(1)
  })

  it('hasNativeCarForVehicleId reports true once a vehicleId has been allocated, and stays true after logical unregistration', () => {
    const registry = new VehicleRegistry()
    const a = {}
    registry.register(a)

    expect(registry.hasNativeCarForVehicleId('a')).toBe(false)
    registry.recordNativeCarAllocation('a', 0, a)
    expect(registry.hasNativeCarForVehicleId('a')).toBe(true)
    expect(registry.hasNativeCarForVehicleId('b')).toBe(false) // unrelated id unaffected

    registry.unregister(a)
    expect(registry.hasNativeCarForVehicleId('a')).toBe(true) // still claimed — the native car was never freed
  })

  it('getNativeCarAllocation peeks the carId/participant without mutating anything', () => {
    const registry = new VehicleRegistry()
    const a = {}
    registry.recordNativeCarAllocation('a', 7, a)

    expect(registry.getNativeCarAllocation('a')).toEqual({ carId: 7, participant: a })
    expect(registry.getNativeCarAllocation('a')).toEqual({ carId: 7, participant: a }) // peek, not a release
    expect(registry.getNativeCarAllocation('unknown')).toBeUndefined()
  })
})

describe('VehicleRegistry — native removal (release/live count)', () => {
  it('releaseNativeCarAllocation decrements nativeCarCount and frees the vehicleId for re-registration', () => {
    const registry = new VehicleRegistry()
    const a = {}
    registry.register(a)
    registry.recordNativeCarAllocation('a', 0, a)
    expect(registry.nativeCarCount).toBe(1)

    const released = registry.releaseNativeCarAllocation('a')

    expect(released).toEqual({ carId: 0, participant: a })
    expect(registry.nativeCarCount).toBe(0) // a LIVE count, not a monotonic high-water mark
    expect(registry.hasNativeCarForVehicleId('a')).toBe(false)
  })

  it('releaseNativeCarAllocation on an unknown/already-released vehicleId returns undefined, is a no-op', () => {
    const registry = new VehicleRegistry()
    expect(registry.releaseNativeCarAllocation('never-allocated')).toBeUndefined()

    const a = {}
    registry.recordNativeCarAllocation('a', 0, a)
    registry.releaseNativeCarAllocation('a')
    expect(registry.releaseNativeCarAllocation('a')).toBeUndefined() // second release is a no-op
  })

  it('a released vehicleId can be re-recorded under a fresh carId/participant', () => {
    const registry = new VehicleRegistry()
    const oldParticipant = {}
    const newParticipant = {}
    registry.recordNativeCarAllocation('a', 0, oldParticipant)
    registry.releaseNativeCarAllocation('a')

    registry.recordNativeCarAllocation('a', 5, newParticipant)

    expect(registry.getNativeCarAllocation('a')).toEqual({ carId: 5, participant: newParticipant })
    expect(registry.nativeCarCount).toBe(1)
  })

  it('getOrphanedAllocations is empty when every native allocation has a logically-registered owner', () => {
    const registry = new VehicleRegistry()
    const a = {}
    registry.register(a)
    registry.recordNativeCarAllocation('a', 0, a)

    expect(registry.getOrphanedAllocations()).toEqual([])
  })

  it('getOrphanedAllocations flags a native allocation whose participant logically unregistered without being released', () => {
    const registry = new VehicleRegistry()
    const a = {}
    registry.register(a)
    registry.recordNativeCarAllocation('a', 3, a)

    registry.unregister(a) // simulates a React unmount's dispose() — logical only, per the ownership contract

    expect(registry.getOrphanedAllocations()).toEqual([{ vehicleId: 'a', carId: 3 }])

    registry.releaseNativeCarAllocation('a')
    expect(registry.getOrphanedAllocations()).toEqual([])
  })
})

describe('VehicleRegistry — generation invalidation and disposal', () => {
  it('clear() removes every logical registration and resets nativeCarCount to zero', () => {
    const registry = new VehicleRegistry()
    const a = {}
    const b = {}
    registry.register(a)
    registry.register(b)
    registry.recordNativeCarAllocation('a', 0, a)
    registry.recordNativeCarAllocation('b', 1, b)

    registry.clear()

    expect(registry.size).toBe(0)
    expect(registry.values()).toEqual([])
    expect(registry.nativeCarCount).toBe(0)
    expect(registry.has(a)).toBe(false)
    expect(registry.has(b)).toBe(false)
    expect(registry.hasNativeCarForVehicleId('a')).toBe(false) // claims reset too — new generation
  })

  it('a participant can re-register with a clean slate after clear() (new world generation)', () => {
    const registry = new VehicleRegistry()
    const a = {}
    registry.register(a)
    registry.clear()

    expect(registry.register(a)).toBe(true) // not considered a duplicate after clear()
    expect(registry.size).toBe(1)
  })
})
