import { useEffect, useMemo } from 'react'
import { MeshStandardMaterial, SphereGeometry } from 'three'

interface BallModelProps {
  /** Scene-unit radius — read from the native engine (`PhysicsWorldHandle.getBallRadius()`), never
   *  hardcoded, so the rendered sphere always matches the physical collision radius exactly. */
  radius: number
}

const BALL_COLOR = '#e5e7eb' // light neutral gray — not a Rocket League ball color/texture
const MARKER_COLOR = '#f97316' // contrasting orange — purely for spin/orientation visibility

/** Three small patches at mutually non-opposite points, breaking every rotational symmetry the
 *  plain sphere alone would have — a single patch (or two antipodal ones) couldn't distinguish a
 *  180°-around-that-axis spin from no spin at all. Local sphere coordinates, radius-independent
 *  (scaled by the actual radius at render time). */
const MARKER_PLACEMENTS: readonly { theta: number; phi: number }[] = [
  { theta: 0, phi: 0 }, // "north pole"
  { theta: Math.PI / 2, phi: 0 }, // one equator point
  { theta: Math.PI / 2, phi: Math.PI / 2 }, // a second equator point, 90° around from the first
]

function sphericalToCartesian(
  theta: number,
  phi: number,
  radius: number,
): [number, number, number] {
  const x = radius * Math.sin(theta) * Math.cos(phi)
  const y = radius * Math.cos(theta)
  const z = radius * Math.sin(theta) * Math.sin(phi)
  return [x, y, z]
}

export function BallModel({ radius }: BallModelProps) {
  const markerGeometry = useMemo(() => new SphereGeometry(radius * 0.22, 12, 8), [radius])
  const markerMaterial = useMemo(
    () => new MeshStandardMaterial({ color: MARKER_COLOR, roughness: 0.5 }),
    [],
  )
  // Three.js geometries/materials are not garbage-collected automatically — `useMemo` alone would
  // leak GPU resources on unmount or on a radius change (which creates a fresh geometry instance).
  useEffect(() => () => markerGeometry.dispose(), [markerGeometry])
  useEffect(() => () => markerMaterial.dispose(), [markerMaterial])
  const markerPositions = useMemo(
    () =>
      MARKER_PLACEMENTS.map(({ theta, phi }) => sphericalToCartesian(theta, phi, radius * 0.97)),
    [radius],
  )

  return (
    <group>
      <mesh castShadow receiveShadow>
        <sphereGeometry args={[radius, 24, 16]} />
        <meshStandardMaterial color={BALL_COLOR} roughness={0.6} metalness={0.05} />
      </mesh>
      {markerPositions.map((position, i) => (
        <mesh
          key={i}
          position={position}
          geometry={markerGeometry}
          material={markerMaterial}
          castShadow
        />
      ))}
    </group>
  )
}
