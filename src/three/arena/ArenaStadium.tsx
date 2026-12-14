import { useEffect, useMemo } from 'react'
import { BufferGeometry, Color, Float32BufferAttribute, DoubleSide } from 'three'
import { UU_TO_SCENE } from '@/physics/coordinates'
import { ARENA } from '@/physics/arenaGeometry'
import {
  ARENA_VISUAL,
  stadiumBands,
  stadiumRingPoint,
  stadiumBandVertexColor,
  stadiumPanelShade,
} from './arenaVisual'

/** Two static surface batches (lit and unlit), no textures, crowds, shadow lights or collider. */
export function ArenaStadium({ minimal = false }: { minimal?: boolean }) {
  const geometries = useMemo(
    () =>
      [false, true].map((unlit) => {
        const positions: number[] = [],
          colors: number[] = []
        const segments = minimal ? 32 : ARENA_VISUAL.stadiumSegments
        for (const band of stadiumBands(ARENA, minimal ? 5 : ARENA_VISUAL.stadiumRows)) {
          if (Boolean(band.luminous || band.unlit) !== unlit) continue
          for (let i = 0; i < segments; i++) {
            const t = (i * Math.PI * 2) / segments,
              next = ((i + 1) * Math.PI * 2) / segments
            const outerColor = new Color(stadiumBandVertexColor(band, (t + next) / 2, false))
            const innerColor = new Color(stadiumBandVertexColor(band, (t + next) / 2, true))
            const shade = stadiumPanelShade(band, i, segments)
            outerColor.multiplyScalar(shade)
            innerColor.multiplyScalar(shade)
            const p = stadiumRingPoint(band.from, t),
              q = stadiumRingPoint(band.from, next)
            const r = stadiumRingPoint(band.to, next),
              s = stadiumRingPoint(band.to, t)
            for (const [v, color] of [
              [p, outerColor],
              [q, outerColor],
              [r, innerColor],
              [p, outerColor],
              [r, innerColor],
              [s, innerColor],
            ] as const) {
              positions.push(...v.map((x) => x * UU_TO_SCENE))
              colors.push(color.r, color.g, color.b)
            }
          }
        }
        const g = new BufferGeometry()
        g.setAttribute('position', new Float32BufferAttribute(positions, 3))
        g.setAttribute('color', new Float32BufferAttribute(colors, 3))
        g.computeVertexNormals()
        return g
      }),
    [minimal],
  )
  useEffect(() => () => geometries.forEach((g) => g.dispose()), [geometries])
  return (
    <group name="arena-stadium-visual-only">
      <mesh position={[0, -70 * UU_TO_SCENE, 0]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[22000 * UU_TO_SCENE, 26000 * UU_TO_SCENE]} />
        <meshStandardMaterial color="#18242d" roughness={1} />
      </mesh>
      <mesh geometry={geometries[0]!}>
        <meshStandardMaterial vertexColors side={DoubleSide} roughness={0.92} />
      </mesh>
      <mesh geometry={geometries[1]!}>
        <meshBasicMaterial vertexColors side={DoubleSide} toneMapped={false} />
      </mesh>
    </group>
  )
}
