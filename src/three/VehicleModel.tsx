import { useMemo } from 'react'
import { Quaternion } from 'three'
import type { Orientation } from '@/engine/types'

interface VehicleModelProps {
  orientation: Orientation
  scale?: number
}

const BODY_SIZE: [number, number, number] = [1.6, 0.55, 2.6]
const COCKPIT_SIZE: [number, number, number] = [0.9, 0.4, 1.1]
const COCKPIT_OFFSET: [number, number, number] = [0, 0.46, -0.35]
const NOSE_POSITION: [number, number, number] = [0, 0, -BODY_SIZE[2] / 2 - 0.22]

const FACE_COLOR = {
  right: '#22c55e', // +X
  left: '#eab308', // -X
  roof: '#38bdf8', // +Y
  underside: '#1e293b', // -Y
  rear: '#64748b', // +Z
  front: '#ef4444', // -Z (nose)
} as const

const BODY_FACE_COLORS = [
  FACE_COLOR.right,
  FACE_COLOR.left,
  FACE_COLOR.roof,
  FACE_COLOR.underside,
  FACE_COLOR.rear,
  FACE_COLOR.front,
]

export function VehicleModel({ orientation, scale = 1 }: VehicleModelProps) {
  const quaternion = useMemo(() => {
    const [x, y, z, w] = orientation.quaternion
    return new Quaternion(x, y, z, w)
  }, [orientation])

  return (
    <group name="vehicle-model-instance" quaternion={quaternion} scale={scale}>
      <mesh castShadow receiveShadow>
        <boxGeometry args={BODY_SIZE} />
        {BODY_FACE_COLORS.map((color, i) => (
          <meshStandardMaterial key={color} attach={`material-${i}`} color={color} />
        ))}
      </mesh>
      <mesh position={COCKPIT_OFFSET} castShadow>
        <boxGeometry args={COCKPIT_SIZE} />
        <meshStandardMaterial color="#0ea5e9" transparent opacity={0.65} />
      </mesh>
      <mesh position={NOSE_POSITION} rotation={[-Math.PI / 2, 0, 0]}>
        <coneGeometry args={[0.18, 0.44, 8]} />
        <meshStandardMaterial color={FACE_COLOR.front} />
      </mesh>
    </group>
  )
}
