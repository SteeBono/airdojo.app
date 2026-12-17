import { useRef, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { type Group, type Mesh } from 'three'
import { FRAME_PRIORITIES } from './framePriorities'
import { ARENA_BALL_MARKER as M, markerSample } from './arena/arenaBallMarker'

interface BallGroundIndicatorProps {
  ballRef: RefObject<Group | null>
  radius: number
  enabled?: boolean
}

const FLOOR_Y = 0

export function BallGroundIndicator({ ballRef, radius, enabled = true }: BallGroundIndicatorProps) {
  const groupRef = useRef<Group>(null)
  const innerRef = useRef<Mesh>(null)

  useFrame(() => {
    const group = groupRef.current
    const inner = innerRef.current
    const ball = ballRef.current

    if (!group || !inner) return

    group.visible = enabled && !!ball

    if (!enabled || !ball) return

    const sample = markerSample(
      [ball.position.x, ball.position.y, ball.position.z],
      radius,
      FLOOR_Y,
    )
    if (!sample) {
      group.visible = false
      return
    }

    group.position.set(ball.position.x, FLOOR_Y + 0.015, ball.position.z)

    // Draw the coincident rings only once to avoid double alpha blending.
    inner.visible = sample.inner < 1
    inner.scale.setScalar(sample.inner)
  }, FRAME_PRIORITIES.EFFECTS)

  return (
    <group ref={groupRef} visible={false}>
      {/* Fixed outer ring */}
      <mesh rotation={[-Math.PI / 2, 0, 0]} renderOrder={2}>
        <ringGeometry args={[radius * M.ringInnerRadius, radius * M.ringOuterRadius, 64]} />

        <meshBasicMaterial
          color="#ffffff"
          transparent
          opacity={M.opacity}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>

      {/* Dynamic inner ring */}
      <mesh ref={innerRef} rotation={[-Math.PI / 2, 0, 0]} renderOrder={3}>
        <ringGeometry args={[radius * M.ringInnerRadius, radius * M.ringOuterRadius, 64]} />

        <meshBasicMaterial
          color="#ffffff"
          transparent
          opacity={M.opacity}
          depthWrite={false}
          toneMapped={false}
        />
      </mesh>
    </group>
  )
}
