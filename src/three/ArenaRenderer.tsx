import { useEffect, useMemo, type RefObject } from 'react'
import { DoubleSide, type Group, type MeshStandardMaterial } from 'three'
import { ARENA } from '@/physics/arenaGeometry'
import { UU_TO_SCENE } from '@/physics/coordinates'
import { ARENA_MATERIALS } from './arena/arenaVisualAlignment'

import { useSettingsStore } from '@/state/settingsStore'
import { ARENA_VISUAL, OPEN_ROOF_VISUAL } from './arena/arenaVisual'
import { injectArenaPattern } from './arena/arenaShaders'
import { glassEndV } from './arena/arenaPatterns'
import { arenaSurfaceLayout } from './arena/arenaSurfaceLayout'
import { createArenaRenderGeometry } from './arena/arenaGeometryCache'
import { ArenaStadium } from './arena/ArenaStadium'
import { ArenaSky } from './arena/ArenaSky'
import { ArenaProjectedBallMarker } from './arena/ArenaProjectedBallMarker'
import type { BallRuntime } from '@/vehicle/ballRuntime'

const u = (value: number) => value * UU_TO_SCENE
const a = ARENA
const layout = arenaSurfaceLayout(a)
const FLAT: [number, number, number] = [-Math.PI / 2, 0, 0]

/** Render-only shell: aligned collision tessellation, independent GPU buffers. */
interface ArenaRendererProps {
  ballRef?: RefObject<Group | null>
  ballRuntimeRef?: RefObject<BallRuntime>
  ballRadius?: number
}

export function ArenaRenderer({ ballRef, ballRadius = 0, ballRuntimeRef }: ArenaRendererProps) {
  const minimal = useSettingsStore(
    (s) => s.environmentQuality === 'minimal' || s.videoSettings.ultraLight,
  )
  const ultraLight = useSettingsStore((s) => s.videoSettings.ultraLight)
  const bankCompile = useMemo(
    () => (shader: Parameters<MeshStandardMaterial['onBeforeCompile']>[0]) => {
      Object.assign(shader.uniforms, {
        adUU: { value: UU_TO_SCENE },
        adPanel: { value: layout.cell(ARENA_VISUAL.bankPanelUU) },
        adRivetRadius: { value: ARENA_VISUAL.bankRivetRadiusUU },
        adBankTop: { value: ARENA_VISUAL.bankTopUU },
      })
      Object.assign(shader, injectArenaPattern(shader.vertexShader, shader.fragmentShader, 'bank'))
    },
    [],
  )
  const {
    shell: geometry,
    floor: floorGeometry,
    markings,
  } = useMemo(() => createArenaRenderGeometry(), [])
  const glassCompiles = useMemo(
    () =>
      [1, 2, 3, 4].map(
        (kind) => (shader: Parameters<MeshStandardMaterial['onBeforeCompile']>[0]) => {
          const net = kind >= 3
          const ceiling = kind === 2
          Object.assign(shader.uniforms, {
            adUU: { value: UU_TO_SCENE },
            adCell: {
              value: net
                ? ARENA_MATERIALS.netCellUU
                : ceiling
                  ? ARENA_VISUAL.glassCellUU
                  : layout.cell(ARENA_VISUAL.glassCellUU),
            },
            adLineWidth: {
              value: net
                ? ARENA_MATERIALS.netLineUU
                : ceiling
                  ? OPEN_ROOF_VISUAL.ceilingGuideLineUU
                  : ARENA_MATERIALS.wallLineUU,
            },
            adBaseAlpha: {
              value: net
                ? 0.015
                : ceiling
                  ? OPEN_ROOF_VISUAL.ceilingGuideBaseAlpha
                  : ARENA_MATERIALS.wallAlpha,
            },
            adGridAlpha: {
              value: net
                ? ARENA_MATERIALS.netAlpha
                : ceiling
                  ? OPEN_ROOF_VISUAL.ceilingGuideAlpha
                  : ARENA_MATERIALS.wallGridAlpha,
            },
          })
          if (kind === 1) {
            shader.uniforms.adGlassEndV = {
              value: glassEndV(layout.cell(ARENA_VISUAL.glassCellUU)),
            }
          }
          const pattern = injectArenaPattern(
            shader.vertexShader,
            shader.fragmentShader,
            net ? 'net' : ceiling ? 'ceiling' : 'wall',
          )
          Object.assign(shader, pattern)
        },
      ),
    [],
  )
  const floorCompile = useMemo(
    () => (shader: Parameters<MeshStandardMaterial['onBeforeCompile']>[0]) => {
      Object.assign(shader.uniforms, {
        adUU: { value: UU_TO_SCENE },
        adHalfLength: { value: a.halfLength },
        adGoalHalfWidth: { value: a.goalHalfWidth },
        adCenterRadius: { value: ARENA_VISUAL.centerRadiusUU },
        adMarkWidth: { value: ARENA_VISUAL.lineWidthUU },
      })
      Object.assign(shader, injectArenaPattern(shader.vertexShader, shader.fragmentShader, 'field'))
    },
    [],
  )

  useEffect(
    () => () => {
      geometry.dispose()
      floorGeometry.dispose()
      markings.dispose()
    },
    [geometry, floorGeometry, markings],
  )
  return (
    <>
      <ArenaSky minimal={minimal} />
      <ArenaStadium minimal={minimal} />
      <mesh geometry={geometry} name="arena-visual-shell">
        <meshStandardMaterial
          attach="material-0"
          color={ARENA_MATERIALS.bankColor}
          roughness={0.48}
          metalness={0.32}
          transparent={false}
          depthWrite
          depthTest
          onBeforeCompile={ultraLight ? undefined : bankCompile}
          customProgramCacheKey={() =>
            ultraLight ? 'airdojo-arena-bank-light-opaque' : 'airdojo-arena-bank-opaque'
          }
          key={ultraLight ? 'bank-light' : 'bank'}
        />
        {['#b2d8e6', OPEN_ROOF_VISUAL.ceilingGuideColor, '#61c5ff', '#ffae72'].map((color, i) =>
          i === 1 ? (
            <meshBasicMaterial
              key={i}
              attach="material-2"
              color={color}
              toneMapped={false}
              transparent
              depthWrite={false}
              side={DoubleSide}
              forceSinglePass
              onBeforeCompile={glassCompiles[i]!}
              customProgramCacheKey={() => 'airdojo-arena-ceiling-guide-v2'}
            />
          ) : (
            <meshStandardMaterial
              key={i}
              attach={`material-${i + 1}`}
              color={color}
              emissive={color}
              emissiveIntensity={0.22}
              roughness={0.95}
              metalness={0}
              transparent
              depthWrite={false}
              side={DoubleSide}
              forceSinglePass
              onBeforeCompile={glassCompiles[i]!}
              customProgramCacheKey={() => `airdojo-arena-glass-v2-${i}`}
            />
          ),
        )}
        {[ARENA_MATERIALS.blueRim, ARENA_MATERIALS.orangeRim].map((color, i) => (
          <meshStandardMaterial
            key={`rim-${i}`}
            attach={`material-${i + 5}`}
            color={color}
            emissive={color}
            emissiveIntensity={0.38}
            roughness={0.48}
            metalness={0.15}
            transparent={false}
            depthWrite
            depthTest
            side={DoubleSide}
          />
        ))}
      </mesh>
      <mesh geometry={floorGeometry} name="arena-visual-floor">
        <meshStandardMaterial
          attach="material-0"
          color={ARENA_MATERIALS.fieldColor}
          roughness={0.94}
          onBeforeCompile={floorCompile}
          customProgramCacheKey={() => 'airdojo-arena-field'}
        />
        <meshStandardMaterial
          attach="material-1"
          color={ARENA_MATERIALS.blueFloor}
          roughness={0.87}
        />
        <meshStandardMaterial
          attach="material-2"
          color={ARENA_MATERIALS.orangeFloor}
          roughness={0.87}
        />
        <meshStandardMaterial
          attach="material-3"
          color={ARENA_MATERIALS.bankColor}
          roughness={0.48}
          metalness={0.32}
          onBeforeCompile={ultraLight ? undefined : bankCompile}
          customProgramCacheKey={() =>
            ultraLight ? 'airdojo-arena-apron-light' : 'airdojo-arena-apron-v3'
          }
          key={ultraLight ? 'apron-light' : 'apron'}
        />
      </mesh>
      <ArenaProjectedBallMarker
        shell={geometry}
        floor={floorGeometry}
        ballRef={ballRef}
        runtimeRef={ballRuntimeRef}
        radius={ballRadius}
        layout={layout}
      />
      {/* Field paint is a decal: test against opaque geometry, but never occlude
          the transparent vehicle shadow or projected ball marker. */}
      <mesh geometry={markings} name="arena-field-markings" renderOrder={1}>
        <meshStandardMaterial
          color="#ffffff"
          roughness={0.94}
          depthWrite={false}
          polygonOffset
          polygonOffsetFactor={-1}
          polygonOffsetUnits={-2}
        />
      </mesh>
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh
            name="arena-goal-line"
            position={[0, u(0.7), -u(side * (a.halfLength - 12))]}
            rotation={FLAT}
            renderOrder={1}
          >
            <planeGeometry args={[u((a.goalHalfWidth - 96) * 2), u(22)]} />
            <meshBasicMaterial color="#ffffff" depthWrite={false} />
          </mesh>
        </group>
      ))}
    </>
  )
}
