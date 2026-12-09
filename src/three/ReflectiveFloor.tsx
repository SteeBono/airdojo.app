import { useEffect, useMemo } from 'react'
import { MeshReflectorMaterial } from '@react-three/drei'
import { CanvasTexture, RepeatWrapping, SRGBColorSpace } from 'three'
import { useThree } from '@react-three/fiber'

const FLOOR_SIZE_SCENE_UNITS = 6000
const FLOOR_SEGMENT_SIZE_SCENE_UNITS = 1000;
const FLOOR_SEGMENTS = Math.ceil(
  FLOOR_SIZE_SCENE_UNITS / FLOOR_SEGMENT_SIZE_SCENE_UNITS
)

const CHECKER_COLOR_A = '#0b1220'
const CHECKER_COLOR_B = '#2c3343'

/** Approximate width/height of one checker square in scene units. */
const CHECKER_SIZE_SCENE_UNITS = 2

interface ReflectiveFloorProps {
  reflective?: boolean
  highQuality?: boolean
}

function createCheckerTexture(anisotropy: number) {
  const canvas = document.createElement('canvas')
  canvas.width = 256
  canvas.height = 256

  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Failed to create checkerboard canvas context.')

  const half = canvas.width / 2

  // Top-left + bottom-right
  ctx.fillStyle = CHECKER_COLOR_A
  ctx.fillRect(0, 0, half, half)
  ctx.fillRect(half, half, half, half)

  // Top-right + bottom-left
  ctx.fillStyle = CHECKER_COLOR_B
  ctx.fillRect(half, 0, half, half)
  ctx.fillRect(0, half, half, half)

  const texture = new CanvasTexture(canvas)
  texture.wrapS = RepeatWrapping
  texture.wrapT = RepeatWrapping

  // The 2x2 canvas contains two checker cells per axis.
  const repeats = FLOOR_SIZE_SCENE_UNITS / (CHECKER_SIZE_SCENE_UNITS * 2)
  texture.repeat.set(repeats, repeats)

  texture.colorSpace = SRGBColorSpace
  texture.needsUpdate = true
  texture.anisotropy = anisotropy
  texture.needsUpdate = true

  return texture
}

/**
 * Dark, glossy reflective floor (Improve 3D Spatial Orientation, follow-up —
 * user-supplied reference image). A flat, un-reflective grid floor gives
 * almost no depth information at a glance; a reflective surface doubles the
 * visible geometry (sky, landmarks, the car itself) as a mirrored copy below
 * the horizon line, which is the single strongest cue this environment was
 * missing. `Grid.tsx` still renders its own line pattern on top of this —
 * this component owns the floor's base material/color only, never the grid
 * lines themselves.
 *
 * `@react-three/drei`'s `MeshReflectorMaterial` (already a dependency, no
 * new package) renders a blurred, resolution-capped reflection — much
 * cheaper than true per-pixel ray-traced SSR, and deliberately blurred/mixed
 * with the base color (`blur`/`mixBlur`/`mixStrength`) rather than a sharp
 * mirror, matching the reference image's soft, moody reflections rather than
 * a literal mirror.
 */
export function ReflectiveFloor({ reflective = true, highQuality = false }: ReflectiveFloorProps) {
  const gl = useThree((s) => s.gl)
  const anisotropy = gl.capabilities.getMaxAnisotropy()

  const checkerMap = useMemo(
    () => createCheckerTexture(anisotropy),
    [anisotropy]
  )

  useEffect(() => {
    return () => {
      checkerMap.dispose()
    }
  }, [checkerMap])

  return (
    <mesh position={[0, -0.01, 0]} rotation={[-Math.PI / 2, 0, 0]} receiveShadow={highQuality}>
      <planeGeometry args={[FLOOR_SIZE_SCENE_UNITS, FLOOR_SIZE_SCENE_UNITS, FLOOR_SEGMENTS, FLOOR_SEGMENTS]} />

      {reflective ? (
        <MeshReflectorMaterial
          map={checkerMap}
          color="#ffffff"
          resolution={highQuality ? 512 : 256}
          mirror={0.08}
          blur={highQuality ? [350, 140] : [0, 0]}
          mixBlur={highQuality ? 10 : 0}
          mixStrength={0.22}
          roughness={0.92}
          metalness={0.02}
          envMapIntensity={0.04}
          depthScale={highQuality ? 0.8 : 0}
        />
      ) : (
        <meshStandardMaterial
          map={checkerMap}
          color="#ffffff"
          roughness={0.95}
          metalness={0}
          envMapIntensity={0.04}
        />
      )}
    </mesh>
  )
}