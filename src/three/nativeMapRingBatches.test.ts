import { describe, expect, it } from 'vitest'
import lavaRings from '@/maps/courses/lava-rings.json'
import { validateNativeMapDefinition } from '@/maps/schema'
import type { NativeMapDefinitionV1, RingComponent } from '@/maps/types'
import { buildNativeRingBatches, RING_CHUNK_SIZE_UU } from './nativeMapRingBatches'

const map = validateNativeMapDefinition(lavaRings)

function ring(id: string, x: number, radius = 300): RingComponent {
  return {
    id,
    type: 'ring',
    majorRadius: radius,
    minorRadius: 40,
    transform: {
      position: [x, 0, 100],
      rotation: [0, 0, 0, 1],
    },
  }
}

describe('buildNativeRingBatches', () => {
  it('partitions every Lava Rings ring exactly once, preserving exact source dimensions and transforms', () => {
    const { batches, individualComponents } = buildNativeRingBatches(map)
    const original = map.components.filter((component) => component.type === 'ring')
    const instances = batches.flatMap((batch) => batch.rings)
    expect(original).toHaveLength(711)
    expect(batches).toHaveLength(94)
    expect(new Set(instances).size).toBe(original.length)
    expect(new Set(instances)).toEqual(new Set(original))
    expect(individualComponents).toEqual(
      map.components.filter((component) => component.type !== 'ring'),
    )
    for (const batch of batches) {
      for (const instance of batch.rings) {
        expect(instance.majorRadius).toBe(batch.rings[0]!.majorRadius)
        expect(instance.minorRadius).toBe(batch.rings[0]!.minorRadius)
      }
    }
  })

  it('separates adjacent spatial cells and even slightly different radii, and leaves moving rings alone', () => {
    const components = [
      ring('a', 0),
      ring('b', 1),
      ring('negative', -1),
      ring('next-cell', RING_CHUNK_SIZE_UU),
      ring('other-radius', 2, 300.0001),
      ring('moving', 3),
    ]
    const fixture: NativeMapDefinitionV1 = {
      ...map,
      components,
      movingObjects: [
        {
          id: 'mover',
          componentId: 'moving',
          keyframes: [],
          loop: 'none',
        },
      ],
    }
    const { batches, individualComponents } = buildNativeRingBatches(fixture)
    expect(batches.map((batch) => batch.rings.map((item) => item.id))).toEqual([
      ['a', 'b'],
      ['negative'],
      ['next-cell'],
      ['other-radius'],
    ])
    expect(individualComponents).toEqual([components[5]])
  })
})
