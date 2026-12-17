import type { NativeMapDefinitionV1, Vec3 } from '@/maps/types'

export interface CoursePreviewPoint {
  x: number
  y: number
  order: number
  banked: boolean
}

/** A fitted isometric-style projection of the ordered, real checkpoint positions. */
export function projectCourse(map: NativeMapDefinitionV1): CoursePreviewPoint[] {
  const components = new Map(map.components.map((component) => [component.id, component]))
  const project = ([x, y, z]: Vec3) => ({ x: x - y * 0.65, y: (x + y) * 0.28 - z * 1.15 })
  const points = [...map.checkpoints]
    .sort((a, b) => a.order - b.order)
    .flatMap((checkpoint) => {
      const component = components.get(checkpoint.triggerComponentId)
      return component
        ? [
            {
              ...project(component.transform.position),
              order: checkpoint.order,
              banked: !!checkpoint.requiredOrientation,
            },
          ]
        : []
    })
  if (!points.length) return []
  const minX = Math.min(...points.map((point) => point.x))
  const maxX = Math.max(...points.map((point) => point.x))
  const minY = Math.min(...points.map((point) => point.y))
  const maxY = Math.max(...points.map((point) => point.y))
  const scale = Math.min(420 / Math.max(1, maxX - minX), 160 / Math.max(1, maxY - minY))
  return points.map((point) => ({
    ...point,
    x: 240 + (point.x - (minX + maxX) / 2) * scale,
    y: 110 + (point.y - (minY + maxY) / 2) * scale,
  }))
}
