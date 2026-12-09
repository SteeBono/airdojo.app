import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { DoubleSide, Group, Matrix4, Shape, Vector3 } from 'three'
import type { Vector3Tuple } from '@/engine/types'

interface TrainingArrowProps {
  direction: Vector3Tuple
  size?: number
  color?: string
  outlineColor?: string
}

export function TrainingArrow({
  direction,
  size = 1.5,
  color = '#f59e0b',
  outlineColor = '#78350f',
}: TrainingArrowProps) {
  const arrowRef = useRef<Group>(null)

  const shape = useMemo(() => {
    const s = new Shape()

    s.moveTo(-0.15, -0.5)
    s.lineTo(0.15, -0.5)
    s.lineTo(0.15, 0.05)
    s.lineTo(0.35, 0.05)
    s.lineTo(0, 0.5)
    s.lineTo(-0.35, 0.05)
    s.lineTo(-0.15, 0.05)
    s.closePath()

    return s
  }, [])

  const basis = useMemo(
    () => ({
      up: new Vector3(),
      right: new Vector3(),
      normal: new Vector3(),
      cameraDirection: new Vector3(),
      cameraPosition: new Vector3(),
      worldPosition: new Vector3(),
      matrix: new Matrix4(),
    }),
    [],
  )

  useFrame(({ camera }) => {
    const arrow = arrowRef.current
    if (!arrow) return

    basis.up.set(...direction)

    if (basis.up.lengthSq() < 1e-8) return

    basis.up.normalize()

    arrow.getWorldPosition(basis.worldPosition)
    camera.getWorldPosition(basis.cameraPosition)

    basis.cameraDirection
      .copy(basis.cameraPosition)
      .sub(basis.worldPosition)
      .normalize()

    basis.right.crossVectors(
      basis.up,
      basis.cameraDirection,
    )

    // Fallback when the target is parallel to the camera direction.
    if (basis.right.lengthSq() < 1e-8) {
      basis.right.crossVectors(
        basis.up,
        Math.abs(basis.up.y) < 0.99
          ? basis.normal.set(0, 1, 0)
          : basis.normal.set(1, 0, 0),
      )
    }

    basis.right.normalize()

    basis.normal
      .crossVectors(basis.right, basis.up)
      .normalize()

    basis.matrix.makeBasis(
      basis.right,
      basis.up,
      basis.normal,
    )

    arrow.quaternion.setFromRotationMatrix(basis.matrix)
  })

  return (
    <group ref={arrowRef} scale={size}>
      {/* Glow */}
      <mesh position={[0, 0, -0.02]} scale={1.15}>
        <shapeGeometry args={[shape]} />
        <meshBasicMaterial
          color={color}
          transparent
          opacity={0.15}
          depthWrite={false}
          side={DoubleSide}
          toneMapped={false}
        />
      </mesh>

      {/* Outline */}
      <mesh position={[0, 0, -0.01]} scale={1.05}>
        <shapeGeometry args={[shape]} />
        <meshBasicMaterial
          color={outlineColor}
          toneMapped={false}
          side={DoubleSide}
        />
      </mesh>

      {/* Main arrow */}
      <mesh>
        <shapeGeometry args={[shape]} />
        <meshBasicMaterial
          color={color}
          toneMapped={false}
          side={DoubleSide}
        />
      </mesh>
    </group>
  )
}