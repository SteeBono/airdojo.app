import { useEffect, useMemo, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  BufferGeometry,
  Float32BufferAttribute,
  Vector3,
  DoubleSide,
  type Group,
  type MeshStandardMaterial,
} from 'three'
import { FRAME_PRIORITIES } from './framePriorities'
import { ARENA_VIEW_FADE, injectArenaViewFade } from './arenaViewFade'
import { ARENA, buildArenaVisualFloor } from '@/physics/arenaGeometry'
import { UU_TO_SCENE } from '@/physics/coordinates'
import {
  ARENA_MATERIALS,
  buildAlignedArenaShell,
  splitAlignedArenaShell,
} from './arena/arenaVisualAlignment'

import { useSettingsStore } from '@/state/settingsStore'
import { ARENA_VISUAL, OPEN_ROOF_VISUAL } from './arena/arenaVisual'
import { injectArenaPattern } from './arena/arenaShaders'
import { buildArenaPatternAttributes, glassEndV } from './arena/arenaPatterns'
import {
  arenaSurfaceLayout,
  claddingFloor,
  arenaFieldMarkings,
  unwrapSurfaceUV,
  type ArenaSurfaceLayout,
} from './arena/arenaSurfaceLayout'
import { ArenaStadium } from './arena/ArenaStadium'
import { ArenaSky } from './arena/ArenaSky'
import { ArenaProjectedBallMarker } from './arena/ArenaProjectedBallMarker'
import type { BallRuntime } from '@/vehicle/ballRuntime'

const u = (value: number) => value * UU_TO_SCENE
const a = ARENA
const layout = arenaSurfaceLayout(a)
const FLAT: [number, number, number] = [-Math.PI / 2, 0, 0]

/** Wrap U at the goal centre without stretching a cell across the arena.
 * Only seam vertices are duplicated; computed shared normals are preserved. */
function surfaceGeometry(
  g: BufferGeometry,
  positions: number[],
  surface: ArenaSurfaceLayout,
  pattern?: Float32Array,
) {
  const { uv, indices, duplicates } = unwrapSurfaceUV(
    { positions, indices: Array.from(g.getIndex()!.array) },
    surface,
  )
  for (const name of ['position', 'normal']) {
    const attribute = g.getAttribute(name),
      data = Array.from(attribute.array)
    for (const id of duplicates)
      data.push(attribute.getX(id), attribute.getY(id), attribute.getZ(id))
    g.setAttribute(name, new Float32BufferAttribute(data, 3))
  }
  if (pattern) {
    const values = Array.from(pattern)
    for (const id of duplicates)
      values.push(pattern[id * 3]!, pattern[id * 3 + 1]!, pattern[id * 3 + 2]!)
    g.setAttribute('adPatternUV', new Float32BufferAttribute(values, 3))
  }
  g.setAttribute('adSurfaceUV', new Float32BufferAttribute(uv, 2))
  g.setIndex(indices)
  return g
}

/** Render-only shell: aligned collision tessellation, independent GPU buffers. */
interface ArenaRendererProps {
  vehicleRef?: RefObject<Group | null>
  ballRef?: RefObject<Group | null>
  viewFade?: boolean
  ballRuntimeRef?: RefObject<BallRuntime>
  ballRadius?: number
}

export function ArenaRenderer({
  vehicleRef,
  ballRef,
  viewFade = false,
  ballRadius = 0,
  ballRuntimeRef,
}: ArenaRendererProps) {
  const minimal = useSettingsStore((s) => s.environmentQuality === 'minimal')
  // Uniform objects stay stable across compilation and React renders. Read the
  // actual displayed camera AFTER ChaseCamera, including swivel and transitions.
  const fade = useMemo(
    () => ({
      airdojoFadeEye: { value: new Vector3() },
      airdojoFadeCar: { value: new Vector3() },
      airdojoFadeBall: { value: new Vector3() },
      airdojoFadeCarRadius: { value: 0 },
      airdojoFadeBallRadius: { value: 0 },
    }),
    [],
  )
  const scratch = useMemo(() => ({ forward: new Vector3(), relative: new Vector3() }), [])
  const compile = useMemo(
    () => (shader: Parameters<MeshStandardMaterial['onBeforeCompile']>[0]) => {
      Object.assign(shader.uniforms, fade, {
        adUU: { value: UU_TO_SCENE },
        adPanel: { value: layout.cell(ARENA_VISUAL.bankPanelUU) },
        adRivetRadius: { value: ARENA_VISUAL.bankRivetRadiusUU },
        adBankTop: { value: ARENA_VISUAL.bankTopUU },
      })
      const pattern = injectArenaPattern(shader.vertexShader, shader.fragmentShader, 'bank')
      Object.assign(shader, injectArenaViewFade(pattern.vertexShader, pattern.fragmentShader))
    },
    [fade],
  )
  const apronCompile = useMemo(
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
  const geometry = useMemo(() => {
    const shell = buildAlignedArenaShell()
    const split = splitAlignedArenaShell(shell)
    const vertices = new Float32Array(split.positions.length)
    for (let i = 0; i < split.positions.length; i += 3) {
      const x = split.positions[i]!,
        y = split.positions[i + 1]!,
        z = split.positions[i + 2]!
      vertices.set([u(x), u(z), -u(y)], i)
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(vertices, 3))
    g.setIndex(split.indices)
    g.computeVertexNormals()
    for (const group of split.groups)
      if (group.count) g.addGroup(group.start, group.count, group.materialIndex)
    const pattern = buildArenaPatternAttributes(split, layout.cell(ARENA_VISUAL.glassCellUU))
    return surfaceGeometry(g, split.positions, layout, pattern)
  }, [])
  const glassCompiles = useMemo(
    () =>
      [1, 2, 3, 4].map(
        (kind) => (shader: Parameters<MeshStandardMaterial['onBeforeCompile']>[0]) => {
          const net = kind >= 3
          const ceiling = kind === 2
          Object.assign(shader.uniforms, fade, {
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
          Object.assign(shader, injectArenaViewFade(pattern.vertexShader, pattern.fragmentShader))
        },
      ),
    [fade],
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
  const rimCompile = useMemo(
    () => (shader: Parameters<MeshStandardMaterial['onBeforeCompile']>[0]) => {
      Object.assign(shader.uniforms, fade)
      Object.assign(shader, injectArenaViewFade(shader.vertexShader, shader.fragmentShader))
    },
    [fade],
  )
  useFrame(({ camera }) => {
    fade.airdojoFadeCarRadius.value = 0
    fade.airdojoFadeBallRadius.value = 0
    if (!viewFade || !vehicleRef?.current) return
    camera.getWorldPosition(fade.airdojoFadeEye.value)
    camera.getWorldDirection(scratch.forward)
    vehicleRef.current.getWorldPosition(fade.airdojoFadeCar.value)
    const inFront = (point: Vector3) =>
      scratch.relative.subVectors(point, fade.airdojoFadeEye.value).dot(scratch.forward) > 0
    if (inFront(fade.airdojoFadeCar.value))
      fade.airdojoFadeCarRadius.value = u(ARENA_VIEW_FADE.carRadiusUU)
    if (ballRef?.current) {
      ballRef.current.getWorldPosition(fade.airdojoFadeBall.value)
      if (inFront(fade.airdojoFadeBall.value))
        fade.airdojoFadeBallRadius.value = u(ARENA_VIEW_FADE.ballRadiusUU)
    }
  }, FRAME_PRIORITIES.EFFECTS)

  const floorGeometry = useMemo(() => {
    const source = buildArenaVisualFloor()
    const floor = claddingFloor(source, layout)
    const vertices = new Float32Array(floor.positions.length)
    for (let i = 0; i < floor.positions.length; i += 3) {
      vertices.set(
        [u(floor.positions[i]!), u(floor.positions[i + 2]!), -u(floor.positions[i + 1]!)],
        i,
      )
    }
    const g = new BufferGeometry()
    g.setAttribute('position', new Float32BufferAttribute(vertices, 3))
    g.setIndex(floor.indices)
    g.computeVertexNormals()
    for (const group of floor.groups) g.addGroup(group.start, group.count, group.materialIndex)
    return surfaceGeometry(g, floor.positions, layout)
  }, [])
  const markings = useMemo(() => {
    const mesh = arenaFieldMarkings(a, layout),
      g = new BufferGeometry()
    const vertices = new Float32Array(mesh.positions.length)
    for (let i = 0; i < vertices.length; i += 3)
      vertices.set([u(mesh.positions[i]!), 0, -u(mesh.positions[i + 1]!)], i)
    g.setAttribute('position', new Float32BufferAttribute(vertices, 3))
    g.setIndex(mesh.indices)
    g.computeVertexNormals()
    return g
  }, [])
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
          onBeforeCompile={compile}
          customProgramCacheKey={() => 'airdojo-arena-bank'}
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
              customProgramCacheKey={() => 'airdojo-arena-ceiling-guide'}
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
              customProgramCacheKey={() => `airdojo-arena-glass-${i}`}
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
            side={DoubleSide}
            onBeforeCompile={rimCompile}
            customProgramCacheKey={() => 'airdojo-arena-rim'}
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
          onBeforeCompile={apronCompile}
          customProgramCacheKey={() => 'airdojo-arena-apron-v3'}
        />
      </mesh>
      <ArenaProjectedBallMarker
        shell={geometry}
        floor={floorGeometry}
        ballRef={ballRef}
        runtimeRef={ballRuntimeRef}
        radius={ballRadius}
        layout={layout}
        fade={fade}
      />
      <mesh geometry={markings} name="arena-field-markings" renderOrder={1}>
        <meshStandardMaterial
          color="#ffffff"
          roughness={0.94}
          polygonOffset
          polygonOffsetFactor={-1}
          polygonOffsetUnits={-2}
        />
      </mesh>
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[0, u(0.7), -u(side * (a.halfLength - 12))]} rotation={FLAT}>
            <planeGeometry args={[u((a.goalHalfWidth - 96) * 2), u(22)]} />
            <meshBasicMaterial color="#ffffff" />
          </mesh>
        </group>
      ))}
    </>
  )
}
