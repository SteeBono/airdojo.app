import type { Vector3Tuple } from './types'

/** Straight-line distance between two world-space points. */
export function distanceTo(a: Vector3Tuple, b: Vector3Tuple): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}

const MIN_TARGET_HEIGHT = 0.6

const MIN_TARGET_DISTANCE = 10
const MAX_TARGET_DISTANCE = 18
const MAX_TARGET_ELEVATION = Math.PI * 0.3

export function randomSpatialTarget(
  fromPosition: Vector3Tuple,
  rand: () => number,
): Vector3Tuple {
  const distance =
    MIN_TARGET_DISTANCE +
    rand() * (MAX_TARGET_DISTANCE - MIN_TARGET_DISTANCE)

  const azimuthRad = rand() * Math.PI * 2
  const elevationRad = (rand() * 2 - 1) * MAX_TARGET_ELEVATION
  const horizontal = distance * Math.cos(elevationRad)

  return [
    fromPosition[0] + horizontal * Math.cos(azimuthRad),
    Math.max(
      MIN_TARGET_HEIGHT,
      fromPosition[1] + distance * Math.sin(elevationRad),
    ),
    fromPosition[2] + horizontal * Math.sin(azimuthRad),
  ]
}
