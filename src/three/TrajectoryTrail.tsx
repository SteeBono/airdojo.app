import { useRef, useState, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { FRAME_PRIORITIES } from './framePriorities'
import { Line } from '@react-three/drei'
import { Vector3, type Group } from 'three'

interface TrajectoryTrailProps {
  vehicleRef: RefObject<Group | null>
  /** How many recent positions to keep — at ~60fps this is a few seconds of trail. */
  maxPoints?: number
}

const DEFAULT_MAX_POINTS = 240
/** Skip points closer together than this (scene units) so a stationary/slow car doesn't pile up a dense cluster of coincident points. */
const MIN_POINT_SPACING = 0.05

export function TrajectoryTrail({
  vehicleRef,
  maxPoints = DEFAULT_MAX_POINTS,
}: TrajectoryTrailProps) {
  // Seeded lazily from the first `useFrame` tick (not during render) — refs
  // aren't guaranteed to be attached yet during render.
  const lastPointRef = useRef<Vector3 | null>(null)
  const [points, setPoints] = useState<Vector3[]>([])

  useFrame(() => {
    const position = vehicleRef.current?.position
    if (!position) return
    const next = new Vector3(position.x, position.y, position.z)

    if (!lastPointRef.current) {
      lastPointRef.current = next
      setPoints([next])
      return
    }

    if (lastPointRef.current.distanceTo(next) >= MIN_POINT_SPACING) {
      lastPointRef.current = next
      setPoints((prev) => {
        const updated = [...prev, next]
        return updated.length > maxPoints ? updated.slice(updated.length - maxPoints) : updated
      })
    }
  }, FRAME_PRIORITIES.EFFECTS)

  if (points.length < 2) return null

  return <Line points={points} color="#38bdf8" lineWidth={1.5} transparent opacity={0.5} />
}
