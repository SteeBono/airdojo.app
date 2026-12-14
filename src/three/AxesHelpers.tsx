import { useMemo } from 'react'
import { AxesHelper, ArrowHelper, Vector3 } from 'three'
import { getLocalAxes } from '@/engine/orientation'
import type { Orientation } from '@/engine/types'

interface AxesHelpersProps {
  /** Show the fixed world axes (Three.js default AxesHelper colors: X=red, Y=green, Z=blue). */
  world?: boolean
  worldSize?: number

  orientation?: Orientation
  localLength?: number
}

const LOCAL_AXIS_COLORS = {
  forward: '#38bdf8',
  up: '#22c55e',
  right: '#ef4444',
} as const

export function AxesHelpers({
  world = false,
  worldSize = 4,
  orientation,
  localLength = 2,
}: AxesHelpersProps) {
  const worldAxes = useMemo(() => (world ? new AxesHelper(worldSize) : null), [world, worldSize])

  const localArrows = useMemo(() => {
    if (!orientation) return null
    const { forward, up, right } = getLocalAxes(orientation)
    const origin = new Vector3(0, 0, 0)
    return {
      forward: new ArrowHelper(forward, origin, localLength, LOCAL_AXIS_COLORS.forward),
      up: new ArrowHelper(up, origin, localLength, LOCAL_AXIS_COLORS.up),
      right: new ArrowHelper(right, origin, localLength, LOCAL_AXIS_COLORS.right),
    }
  }, [orientation, localLength])

  return (
    <>
      {worldAxes && <primitive object={worldAxes} />}
      {localArrows && (
        <>
          <primitive object={localArrows.forward} />
          <primitive object={localArrows.up} />
          <primitive object={localArrows.right} />
        </>
      )}
    </>
  )
}
