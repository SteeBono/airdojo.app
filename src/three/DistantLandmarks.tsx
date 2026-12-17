import { useEffect, useMemo, useRef } from 'react'
import { useFrame, useThree } from '@react-three/fiber'
import { BufferAttribute, BufferGeometry, DoubleSide, Group } from 'three'

interface MountainRingLayer {
  radius: number
  segments: number
  baseHeight: number
  heightVariance: number
  minHeight: number
  /** How far below world y=0 the ring's bottom edge extends — guarantees no visible gap against the ground plane/fog, at any camera altitude (the ring no longer follows camera Y — see the component's own doc comment). */
  belowGroundDepth: number
  seed: number
  color: string
}

/**
 * Deterministic (no `Math.random`) irregular ridge-height profile — a sum of
 * two "folded sine" ridge terms (`1 - abs(sin(...))`, which produces sharper
 * peaks and valleys than a plain sine wave, much closer to a real mountain
 * skyline than a smooth rolling-hill curve) plus one small high-frequency
 * detail term. Sampled continuously over the angle `0..2π`, not per discrete
 * object — this is what gives "irregular mountain contours with multiple
 * peaks and valleys" and, combined with building one continuous mesh ring
 * below, "continuous coverage around the visible horizon... no visible
 * clipping or isolated giant triangular peaks" (the previous version used
 * discrete `coneGeometry` objects, which are inherently triangular in
 * silhouette and left real gaps between them at some view angles).
 */
function ridgeProfile(angleRad: number, seed: number): number {
  const ridge1 = 1 - Math.abs(Math.sin(angleRad * 2.3 + seed))
  const ridge2 = 1 - Math.abs(Math.sin(angleRad * 5.1 + seed * 1.7 + 0.4))
  const detail = Math.sin(angleRad * 11 + seed * 0.6)
  return ridge1 * 0.55 + ridge2 * 0.3 + detail * 0.15
}

/**
 * Builds one continuous 360° "crown" mesh — two vertex rings (bottom, fixed
 * well below ground; top, height-varying per `ridgeProfile`) connected into
 * a closed strip of quads. Viewed from inside (the camera is always
 * conceptually at the center), so winding order doesn't need to be exact —
 * the material below uses `DoubleSide`.
 */
function buildMountainRingGeometry(layer: MountainRingLayer): BufferGeometry {
  const { radius, segments, baseHeight, heightVariance, minHeight, belowGroundDepth, seed } = layer
  const positions: number[] = []
  for (let i = 0; i <= segments; i++) {
    const angle = (i / segments) * Math.PI * 2
    const x = Math.sin(angle) * radius
    const z = -Math.cos(angle) * radius
    const topY = Math.max(minHeight, baseHeight + ridgeProfile(angle, seed) * heightVariance)
    positions.push(x, -belowGroundDepth, z, x, topY, z)
  }
  const indices: number[] = []
  for (let i = 0; i < segments; i++) {
    const bl = i * 2
    const tl = i * 2 + 1
    const br = (i + 1) * 2
    const tr = (i + 1) * 2 + 1
    indices.push(bl, br, tl, tl, br, tr)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3))
  geometry.setIndex(indices)
  geometry.computeVertexNormals()
  return geometry
}

// Three depth layers — far (lightest/lowest-contrast, largest radius) through near (most saturated of
// the three, but still a desaturated blue-gray, never competing with the rings/car). Each layer's own
// `seed` is different so they don't read as scaled copies of one profile. All three stay comfortably
// inside SkyDome.tsx's 2200-unit dome radius and Scene.tsx's far clip.
const FAR_LAYER: MountainRingLayer = {
  radius: 1900,
  segments: 72,
  baseHeight: 130,
  heightVariance: 110,
  minHeight: 35,
  belowGroundDepth: 80,
  seed: 1.3,
  color: '#c3d2e2',
}
const MID_LAYER: MountainRingLayer = {
  radius: 1420,
  segments: 64,
  baseHeight: 190,
  heightVariance: 140,
  minHeight: 55,
  belowGroundDepth: 80,
  seed: 4.7,
  color: '#a9bbcf',
}
const NEAR_LAYER: MountainRingLayer = {
  radius: 980,
  segments: 56,
  baseHeight: 230,
  heightVariance: 160,
  minHeight: 70,
  belowGroundDepth: 80,
  seed: 8.2,
  color: '#8c9cb3',
}

interface TowerSpec {
  angleDeg: number
  radius: number
  height: number
  radiusTop: number
  color: string
  accent: string
}

// "A small number of distant vertical pillars... subtle illuminated accents" — evenly spread (not
// clustered) for even yaw-reference coverage all the way around, per Requirement 4.
const TOWERS: readonly TowerSpec[] = [
  {
    angleDeg: 20,
    radius: 700,
    height: 190,
    radiusTop: 6,
    color: '#4a5768',
    accent: '#7dd3e8',
  },
  {
    angleDeg: 92,
    radius: 650,
    height: 150,
    radiusTop: 7,
    color: '#4a5768',
    accent: '#7dd3e8',
  },
  {
    angleDeg: 164,
    radius: 720,
    height: 210,
    radiusTop: 5,
    color: '#4a5768',
    accent: '#7dd3e8',
  },
  {
    angleDeg: 236,
    radius: 680,
    height: 170,
    radiusTop: 6,
    color: '#4a5768',
    accent: '#7dd3e8',
  },
  {
    angleDeg: 308,
    radius: 700,
    height: 200,
    radiusTop: 5,
    color: '#4a5768',
    accent: '#7dd3e8',
  },
]

function polarPosition(angleDeg: number, radius: number): [number, number] {
  const rad = (angleDeg * Math.PI) / 180
  return [Math.sin(rad) * radius, -Math.cos(rad) * radius]
}

/**
 * Lightweight, non-collidable background landmarks — a continuous 3-layer
 * mountain "ridge shell" plus a handful of towers, all flat-shaded
 * (`meshBasicMaterial`/`meshStandardMaterial` with no texture), purely
 * decorative. No RocketSim import anywhere in this file — these can never
 * be collided with and never read physics/course state.
 *
 * Follows the camera's horizontal (X/Z) position every frame but keeps its
 * own vertical position fixed at world y=0 — NOT a full `camera.position`
 * copy like `SkyDome.tsx` uses. This is the deliberate fix for two things a
 * full-position follow got wrong: (1) at any camera altitude above 0, a
 * Y-following shell would float its own base above the real ground plane,
 * showing a visible gap between the grid floor and the mountains; (2) real
 * distant terrain doesn't rise and fall with the viewer's own altitude —
 * gaining altitude should make the horizon appear to sink lower in view,
 * which is itself a genuine, strong depth/altitude cue this fix restores.
 * Horizontal-only following still gives unbounded "support large native
 * arenas" coverage (Requirement 7/8 from the earlier Improve 3D Spatial
 * Orientation task) and "remain stable relative to world orientation" during
 * air roll/upside-down flight (rotation is never touched, only this
 * horizontal translation) — both requirements this follow-up explicitly
 * re-confirms.
 */
export function DistantLandmarks() {
  const camera = useThree((state) => state.camera)
  const groupRef = useRef<Group>(null)

  const farGeometry = useMemo(() => buildMountainRingGeometry(FAR_LAYER), [])
  const midGeometry = useMemo(() => buildMountainRingGeometry(MID_LAYER), [])
  const nearGeometry = useMemo(() => buildMountainRingGeometry(NEAR_LAYER), [])

  useEffect(
    () => () => {
      farGeometry.dispose()
      midGeometry.dispose()
      nearGeometry.dispose()
    },
    [farGeometry, midGeometry, nearGeometry],
  )

  useFrame(() => {
    groupRef.current?.position.set(camera.position.x, 0, camera.position.z)
  })

  return (
    <group ref={groupRef} renderOrder={-1}>
      <mesh geometry={farGeometry}>
        <meshBasicMaterial color={FAR_LAYER.color} side={DoubleSide} />
      </mesh>
      <mesh geometry={midGeometry}>
        <meshBasicMaterial color={MID_LAYER.color} side={DoubleSide} />
      </mesh>
      <mesh geometry={nearGeometry}>
        <meshBasicMaterial color={NEAR_LAYER.color} side={DoubleSide} />
      </mesh>
      {TOWERS.map((t) => {
        const [x, z] = polarPosition(t.angleDeg, t.radius)
        return (
          <mesh key={`tower-${t.angleDeg}`} position={[x, t.height / 2, z]}>
            <cylinderGeometry args={[t.radiusTop, t.radiusTop * 1.6, t.height, 6]} />
            <meshStandardMaterial color={t.color} emissive={t.accent} emissiveIntensity={0.4} />
          </mesh>
        )
      })}
    </group>
  )
}
