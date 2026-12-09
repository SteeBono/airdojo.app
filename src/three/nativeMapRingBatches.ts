import type { NativeMapDefinitionV1, RingComponent } from '@/maps/types'

/** Grid in authored RocketSim UU. Local batches have independent frustum bounds, including
 * when the scene is rendered by the floor's reflection camera. No visibility window tied to
 * checkpoint order: rings behind or far from the vehicle can still be rendered. */
export const RING_CHUNK_SIZE_UU = 12000

export interface NativeRingBatch {
  key: string
  rings: RingComponent[]
}

/** Static rings with identical dimensions share one geometry/material per spatial cell.
 * Do not quantize dimensions: the original torus must stay aligned with the collider.
 * Moving components retain the individual-mesh path. */
export function buildNativeRingBatches(map: NativeMapDefinitionV1): {
  batches: NativeRingBatch[]
  individualComponents: NativeMapDefinitionV1['components']
} {
  const movingIds = new Set(map.movingObjects.map((mover) => mover.componentId))
  const batches = new Map<string, NativeRingBatch>()
  const individualComponents: NativeMapDefinitionV1['components'] = []

  for (const component of map.components) {
    if (component.type !== 'ring' || movingIds.has(component.id)) {
      individualComponents.push(component)
      continue
    }

    const cell = component.transform.position.map((value) => Math.floor(value / RING_CHUNK_SIZE_UU))
    const key = `${cell.join(':')}:${component.majorRadius}:${component.minorRadius}`
    let batch = batches.get(key)
    if (!batch) {
      batch = { key, rings: [] }
      batches.set(key, batch)
    }
    batch.rings.push(component)
  }
  return { batches: [...batches.values()], individualComponents }
}
