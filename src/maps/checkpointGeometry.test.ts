import { describe, expect, it } from 'vitest'
import { nativeTransformToThree } from './componentTransform'
import { prepareTriggerVolumeTest, segmentCrossesTriggerVolume } from './checkpointGeometry'
import type { TriggerVolumeComponent, Vec3 } from './types'

const scene = (position: Vec3) =>
  nativeTransformToThree({ position, rotation: [0, 0, 0, 1] }).position

const trigger: TriggerVolumeComponent = {
  id: 'trigger',
  type: 'trigger-volume',
  shape: 'gate',
  halfExtents: [10, 300, 300],
  transform: {
    position: [500, 0, 100],
    rotation: [0, 0, 0, 1],
  },
}

describe('prepared checkpoint geometry', () => {
  it('reuses scratch vectors without retaining state from previous calls', () => {
    const test = prepareTriggerVolumeTest(trigger)
    expect(test(scene([400, 0, 100]), scene([600, 0, 100]))).toBe(true)
    expect(test(scene([400, 400, 100]), scene([600, 400, 100]))).toBe(false)
    expect(test(scene([600, 0, 100]), scene([400, 0, 100]))).toBe(true)
    expect(test(scene([400, 0, 100]), scene([450, 0, 100]))).toBe(false)
  })

  it('preserves box intersection and rotated gate semantics across calls', () => {
    const box: TriggerVolumeComponent = { ...trigger, shape: 'box' }
    const boxTest = prepareTriggerVolumeTest(box)
    expect(boxTest(scene([495, 0, 100]), scene([496, 0, 100]))).toBe(true)
    expect(boxTest(scene([400, 0, 100]), scene([450, 0, 100]))).toBe(false)
    const rotated: TriggerVolumeComponent = {
      ...trigger,
      transform: {
        ...trigger.transform,
        rotation: [0, 0, Math.SQRT1_2, Math.SQRT1_2],
      },
    }
    const rotatedTest = prepareTriggerVolumeTest(rotated)
    const from = scene([500, -100, 100])
    const to = scene([500, 100, 100])
    expect(rotatedTest(from, to)).toBe(true)
    expect(rotatedTest(from, to)).toBe(segmentCrossesTriggerVolume(rotated, from, to))
    expect(rotatedTest(scene([900, -100, 100]), scene([900, 100, 100]))).toBe(false)
  })
})
