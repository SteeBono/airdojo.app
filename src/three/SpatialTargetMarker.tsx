import type { Vector3Tuple } from '@/engine/types'

interface SpatialTargetMarkerProps {
  position: Vector3Tuple
  radius?: number
}

export function SpatialTargetMarker({ position, radius = 0.6 }: SpatialTargetMarkerProps) {
  return (
    <group position={position}>
      <mesh>
        <sphereGeometry args={[radius, 24, 16]} />
        <meshStandardMaterial
          color="#f59e0b"
          emissive="#f59e0b"
          emissiveIntensity={0.6}
          transparent
          opacity={0.85}
        />
      </mesh>
      <mesh>
        <sphereGeometry args={[radius * 1.6, 16, 12]} />
        <meshBasicMaterial color="#f59e0b" wireframe transparent opacity={0.25} />
      </mesh>
    </group>
  )
}
