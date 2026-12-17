import { describe, expect, it, vi } from 'vitest'
import { NativeMapGeometryCache } from './nativeMapGeometryCache'

describe('NativeMapGeometryCache', () => {
  it('shares exact dimensions only within the same owner', () => {
    const first = new NativeMapGeometryCache()
    const second = new NativeMapGeometryCache()
    const ring = first.getRingGeometry(300, 40)
    const otherRing = second.getRingGeometry(300, 40)
    expect(first.getRingGeometry(300, 40)).toBe(ring)
    expect(first.getRingGeometry(300.0001, 40)).not.toBe(ring)
    expect(otherRing).not.toBe(ring)
    expect(Array.from(otherRing.getAttribute('position').array)).toEqual(
      Array.from(ring.getAttribute('position').array),
    )
    expect(Array.from(otherRing.getIndex()!.array)).toEqual(Array.from(ring.getIndex()!.array))
    first.dispose()
    second.dispose()
  })

  it('releases all geometries owned by a course without touching another course', () => {
    const first = new NativeMapGeometryCache()
    const second = new NativeMapGeometryCache()
    const geometries = [
      first.getRingGeometry(300, 40),
      first.getBoxGeometry('box', [100, 200, 300]),
      first.getSphereGeometry(120),
      first.getCylinderGeometry(100, 50),
    ]
    const disposals = geometries.map((geometry) => vi.spyOn(geometry, 'dispose'))
    const other = vi.spyOn(second.getRingGeometry(300, 40), 'dispose')
    first.dispose()
    for (const dispose of disposals) expect(dispose).toHaveBeenCalledTimes(1)
    expect(other).not.toHaveBeenCalled()
    second.dispose()
    expect(other).toHaveBeenCalledTimes(1)
  })

  it('retains the same geometry identity through StrictMode cleanup replay', () => {
    const cache = new NativeMapGeometryCache()
    const box = cache.getBoxGeometry('box', [10, 20, 30])
    const dispose = vi.spyOn(box, 'dispose')
    cache.dispose()
    expect(cache.getBoxGeometry('box', [10, 20, 30])).toBe(box)
    cache.dispose()
    expect(dispose).toHaveBeenCalledTimes(2)
  })
})
