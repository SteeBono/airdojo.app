import { describe, expect, it } from 'vitest'
import { createArenaRenderGeometry, prewarmArenaRenderGeometry } from './arenaGeometryCache'

describe('arena render templates', () => {
  it('produces independent meshes with identical position and index data', () => {
    prewarmArenaRenderGeometry()
    const first = createArenaRenderGeometry()
    const second = createArenaRenderGeometry()
    for (const key of ['shell', 'floor', 'markings'] as const) {
      const a = first[key]
      const b = second[key]
      expect(a).not.toBe(b)
      expect(a.getAttribute('position').array).not.toBe(b.getAttribute('position').array)
      expect(a.getAttribute('position').count).toBe(b.getAttribute('position').count)
      expect(a.getIndex()?.count).toBe(b.getIndex()?.count)
      expect(
        a
          .getAttribute('position')
          .array.every((value, index) => value === b.getAttribute('position').array[index]),
      ).toBe(true)
      expect(
        a.getIndex()?.array.every((value, index) => value === b.getIndex()?.array[index]),
      ).toBe(true)
      a.dispose()
      b.dispose()
    }
  }, 20_000)
})
