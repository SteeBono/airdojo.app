import { useMemo } from 'react'
import { Edges } from '@react-three/drei'
import { Quaternion, DoubleSide } from 'three'
import { UU_TO_SCENE } from '@/physics/coordinates'
import type { Orientation } from '@/engine/types'

/**
 * RocketSim Octane physical hitbox dimensions.
 * Three.js local axes: X = width, Y = height, Z = length.
 */
const HITBOX_SIZE: [number, number, number] = [
  86.6994 * UU_TO_SCENE,
  38.6591 * UU_TO_SCENE,
  120.507 * UU_TO_SCENE,
]

/**
 * Physical hitbox offset relative to the vehicle origin.
 * Local forward is -Z.
 */
const HITBOX_OFFSET: [number, number, number] = [
  0,
  20.755 * UU_TO_SCENE,
  -13.8757 * UU_TO_SCENE,
]

interface VehicleHitboxProps {
  orientation: Orientation
}

export function VehicleHitbox({ orientation }: VehicleHitboxProps) {
  const quaternion = useMemo(() => {
    return new Quaternion(...orientation.quaternion)
  }, [orientation])

  return (
    <group quaternion={quaternion}>
      <mesh position={HITBOX_OFFSET} renderOrder={10}>
        <boxGeometry args={HITBOX_SIZE} />

        <meshBasicMaterial
          color="#22c55e"
          transparent
          opacity={0.12}
          depthWrite={false}
          depthTest={false}
          toneMapped={false}
          side={DoubleSide}
        />

        <Edges
          color="#22c55e"
          lineWidth={2}
          depthTest={false}
          renderOrder={11}
        />
      </mesh>

      {/* Physical vehicle origin. */}
      <mesh renderOrder={12}>
        <sphereGeometry args={[0.045, 12, 12]} />
        <meshBasicMaterial
          color="#ff0000"
          depthTest={false}
          toneMapped={false}
        />
      </mesh>
    </group>
  )
}