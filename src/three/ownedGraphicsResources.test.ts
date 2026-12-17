import { describe, expect, it, vi } from 'vitest'
import { OwnedGraphicsResources } from './ownedGraphicsResources'

describe('OwnedGraphicsResources', () => {
  it('disposes only explicitly owned resources once per cleanup', () => {
    const owner = new OwnedGraphicsResources()
    const borrowed = { dispose: vi.fn() }
    const material = { dispose: vi.fn(), map: borrowed }
    const texture = { dispose: vi.fn() }

    expect(owner.own(material)).toBe(material)
    owner.own(material)
    owner.own(texture)
    owner.dispose()

    expect(material.dispose).toHaveBeenCalledTimes(1)
    expect(texture.dispose).toHaveBeenCalledTimes(1)
    expect(borrowed.dispose).not.toHaveBeenCalled()
  })

  it('keeps the registered resources available for StrictMode effect replay', () => {
    const owner = new OwnedGraphicsResources()
    const resource = owner.own({ dispose: vi.fn() })

    owner.dispose()
    // Three can recreate GPU allocations for the same JS object after disposal.
    owner.dispose()
    expect(resource.dispose).toHaveBeenCalledTimes(2)
  })

  it('does not dispose another mounted vehicle instance', () => {
    const first = new OwnedGraphicsResources()
    const second = new OwnedGraphicsResources()
    const firstMaterial = first.own({ dispose: vi.fn() })
    const secondMaterial = second.own({ dispose: vi.fn() })
    first.dispose()
    expect(firstMaterial.dispose).toHaveBeenCalledTimes(1)
    expect(secondMaterial.dispose).not.toHaveBeenCalled()
    second.dispose()
    expect(secondMaterial.dispose).toHaveBeenCalledTimes(1)
  })
})
