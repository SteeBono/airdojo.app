import { useRef, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { MathUtils, type Group, type Mesh } from 'three'
import { FRAME_PRIORITIES } from './framePriorities'

interface BallGroundIndicatorProps {
  ballRef: RefObject<Group | null>
  radius: number
  enabled?: boolean
}

const FLOOR_Y = 0
const MAX_HEIGHT = 15
const MIN_INNER_SCALE = 0.1

export function BallGroundIndicator({
  ballRef,
  radius,
  enabled = true,
}: BallGroundIndicatorProps) {
  const groupRef = useRef<Group>(null)
  const innerRef = useRef<Mesh>(null)

  useFrame(() => {
    const group = groupRef.current
    const inner = innerRef.current
    const ball = ballRef.current

    if (!group || !inner) return

    group.visible = enabled && !!ball

    if (!enabled || !ball) return

    group.position.set(
      ball.position.x,
      FLOOR_Y + 0.015,
      ball.position.z,
    )

    const height = Math.max(
      0,
      ball.position.y - FLOOR_Y - radius,
    )

    const scale = MathUtils.clamp(
      1 - height / MAX_HEIGHT,
      MIN_INNER_SCALE,
      1,
    )

    inner.scale.setScalar(scale)
  }, FRAME_PRIORITIES.EFFECTS)

  return (
    <group ref={groupRef} visible={false}>
      {/* Fixed outer ring */}
      <mesh
        rotation={[-Math.PI / 2, 0, 0]}
        renderOrder={2}
      >
        <ringGeometry
          args={[radius * 1.08, radius * 1.18, 64]}
        />

        <meshBasicMaterial
          color="#ffffff"
          transparent
          opacity={0.85}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* Dynamic inner ring */}
      <mesh
        ref={innerRef}
        rotation={[-Math.PI / 2, 0, 0]}
        renderOrder={3}
      >
        <ringGeometry
          args={[radius * 0.85, radius * 0.95, 64]}
        />

        <meshBasicMaterial
          color="#ffffff"
          transparent
          opacity={0.85}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </group>
  )
}