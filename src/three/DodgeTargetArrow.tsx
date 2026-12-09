import { useRef, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { FRAME_PRIORITIES } from './framePriorities'
import type { Group } from 'three'
import type { Vector3Tuple } from '@/engine/types'
import { TrainingArrow } from './TrainingArrow'

interface DodgeTargetArrowProps {
  origin?: Vector3Tuple
  vehicleRef?: RefObject<Group | null>
  direction: Vector3Tuple
  length?: number
  color?: string
  height?: number
}

export function DodgeTargetArrow({
  origin,
  vehicleRef,
  direction,
  length = 2.5,
  color = '#8b5cf6',
  height = 1.8,
}: DodgeTargetArrowProps) {
  const groupRef = useRef<Group>(null)

  useFrame(() => {
    const group = groupRef.current
    if (!group) return

    if (origin) {
      group.position.set(...origin)
    } else if (vehicleRef?.current) {
      group.position.copy(vehicleRef.current.position)
    } else {
      return
    }

    group.position.y += height
  }, FRAME_PRIORITIES.EFFECTS)

  return (
    <group ref={groupRef}>
      <TrainingArrow direction={direction} size={length} color={color} outlineColor="#4c1d95" />
    </group>
  )
}
