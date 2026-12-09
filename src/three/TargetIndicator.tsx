import type {
  TargetDirection,
  Vector3Tuple,
} from '@/engine/types'
import { TrainingArrow } from './TrainingArrow'

interface TargetIndicatorProps {
  target: TargetDirection
  anchorPosition?: Vector3Tuple
  size?: number
  color?: string
}

export function TargetIndicator({
  target,
  anchorPosition = [0, 0, 0],
  size = 1.5,
  color = '#f59e0b',
}: TargetIndicatorProps) {
  return (
    <group position={anchorPosition}>
      <TrainingArrow
        direction={target.vector}
        size={size}
        color={color}
        outlineColor="#78350f"
      />
    </group>
  )
}