import { useMemo, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { BufferGeometry, Float32BufferAttribute, Vector3, type Group, type MeshStandardMaterial } from 'three'
import { FRAME_PRIORITIES } from './framePriorities'
import { ARENA_VIEW_FADE, injectArenaViewFade } from './arenaViewFade'
import { ARENA, buildArenaGeometry, buildArenaVisualFloor, USE_ARENA_V2 } from '@/physics/arenaGeometry'
import { goalOpeningHalfWidth } from '@/physics/arenaGeometryV2'
import { UU_TO_SCENE } from '@/physics/coordinates'

const u = (value: number) => value * UU_TO_SCENE
const a = ARENA
const FLAT: [number, number, number] = [-Math.PI / 2, 0, 0]

/** Same triangles as the Bullet collider, remapped from Z-up UU to Y-up scene units. */
interface ArenaRendererProps {
  vehicleRef?: RefObject<Group | null>
  ballRef?: RefObject<Group | null>
  viewFade?: boolean
}

export function ArenaRenderer({ vehicleRef, ballRef, viewFade = false }: ArenaRendererProps) {
  // Uniform objects stay stable across compilation and React renders. Read the
  // actual displayed camera AFTER ChaseCamera, including swivel and transitions.
  const fade = useMemo(() => ({
    airdojoFadeEye: { value: new Vector3() },
    airdojoFadeCar: { value: new Vector3() },
    airdojoFadeBall: { value: new Vector3() },
    airdojoFadeCarRadius: { value: 0 },
    airdojoFadeBallRadius: { value: 0 },
  }), [])
  const scratch = useMemo(() => ({ forward: new Vector3(), relative: new Vector3() }), [])
  const compile = useMemo(() => (shader: Parameters<MeshStandardMaterial['onBeforeCompile']>[0]) => {
    Object.assign(shader.uniforms, fade)
    Object.assign(shader, injectArenaViewFade(shader.vertexShader, shader.fragmentShader))
  }, [fade])
  useFrame(({ camera }) => {
    fade.airdojoFadeCarRadius.value = 0
    fade.airdojoFadeBallRadius.value = 0
    if (!viewFade || !vehicleRef?.current) return
    camera.getWorldPosition(fade.airdojoFadeEye.value)
    camera.getWorldDirection(scratch.forward)
    vehicleRef.current.getWorldPosition(fade.airdojoFadeCar.value)
    const inFront = (point: Vector3) => scratch.relative.subVectors(point, fade.airdojoFadeEye.value).dot(scratch.forward) > 0
    if (inFront(fade.airdojoFadeCar.value)) fade.airdojoFadeCarRadius.value = u(ARENA_VIEW_FADE.carRadiusUU)
    if (ballRef?.current) {
      ballRef.current.getWorldPosition(fade.airdojoFadeBall.value)
      if (inFront(fade.airdojoFadeBall.value)) fade.airdojoFadeBallRadius.value = u(ARENA_VIEW_FADE.ballRadiusUU)
    }
  }, FRAME_PRIORITIES.EFFECTS)

  const geometry = useMemo(() => {
    const { positions, indices } = buildArenaGeometry()
    const vertices = new Float32Array(positions.length)
    const colors = new Float32Array(positions.length)
    for (let i=0;i<positions.length;i+=3) {
      const x=positions[i]!, y=positions[i+1]!, z=positions[i+2]!
      vertices.set([u(x),u(z),-u(y)],i)
      // Restrained team colors, brighter lower walls for orientation cues.
      const f = z < a.floorRadius + 1 ? 1 : 0.65
      const color = y < -a.halfLength + 1 ? [0.09,0.25,0.48] : y > a.halfLength - 1 ? [0.48,0.18,0.06] : [0.14,0.19,0.27]
      colors.set(color.map(v=>v*f),i)
    }
    const g = new BufferGeometry()
    g.setAttribute('position',new Float32BufferAttribute(vertices,3))
    g.setAttribute('color',new Float32BufferAttribute(colors,3))
    g.setIndex(indices)
    g.computeVertexNormals()
    return g
  }, [])
  const floorGeometry = useMemo(() => {
    const floor = buildArenaVisualFloor?.()
    if (!floor) return null
    const vertices = new Float32Array(floor.positions.length)
    for (let i=0;i<floor.positions.length;i+=3) {
      vertices.set([u(floor.positions[i]!),u(floor.positions[i+2]!),-u(floor.positions[i+1]!)],i)
    }
    const g = new BufferGeometry()
    g.setAttribute('position',new Float32BufferAttribute(vertices,3))
    g.setIndex(floor.indices)
    g.computeVertexNormals()
    for (const group of floor.groups) g.addGroup(group.start,group.count,group.materialIndex)
    return g
  }, [])
  return <>
    <mesh geometry={geometry}>
      <meshStandardMaterial vertexColors roughness={0.78} metalness={0.12}
        onBeforeCompile={compile} customProgramCacheKey={() => 'airdojo-arena-view-fade-v1'} />
    </mesh>
    {/* The real floor is the bridge's plane. This is only its finite visual surface. */}
    {floorGeometry ? <mesh geometry={floorGeometry}>
      <meshStandardMaterial attach="material-0" color="#263e38" roughness={0.88} />
      <meshStandardMaterial attach="material-1" color="#163e68" roughness={0.85} />
      <meshStandardMaterial attach="material-2" color="#783716" roughness={0.85} />
    </mesh> : <>
      <mesh rotation={FLAT}>
        <planeGeometry args={[u(a.halfWidth*2),u(a.halfLength*2)]} />
        <meshStandardMaterial color="#263e38" roughness={0.88} />
      </mesh>
      {[-1,1].map(side => <mesh key={side} position={[0,0,-u(side*(a.halfLength+a.goalDepth/2))]} rotation={FLAT}>
        <planeGeometry args={[u(a.goalHalfWidth*2),u(a.goalDepth)]} />
        <meshStandardMaterial color={side<0?'#163e68':'#783716'} roughness={0.85} />
      </mesh>)}
    </>}
    {/* Flat line markings, no expensive reflections or per-frame updates. */}
    <mesh position={[0,0.006,0]} rotation={FLAT}>
      <ringGeometry args={[u(850),u(875),96]} /><meshBasicMaterial color="#a6b9b2" />
    </mesh>
    <mesh position={[0,0.007,0]} rotation={FLAT}>
      <planeGeometry args={[u((a.halfWidth-a.floorRadius)*2),u(22)]} /><meshBasicMaterial color="#a6b9b2" />
    </mesh>
    {[-1,1].map(side => <group key={side}>
      <mesh position={[0,0.006,-u(side*a.halfLength)]} rotation={FLAT}>
        <planeGeometry args={[u(a.goalHalfWidth*2),u(24)]}/><meshBasicMaterial color="#e2e8f0" />
      </mesh>
      {/* Goal mouth accent, visual only, contained in the collision wall. */}
      <mesh position={[0,u(a.goalHeight+12),-u(side*(a.halfLength-2))]}>
        <boxGeometry args={[u((USE_ARENA_V2?goalOpeningHalfWidth(a.goalHeight):a.goalHalfWidth)*2),u(18),u(4)]} />
        <meshBasicMaterial color={side<0?'#38bdf8':'#fb923c'} />
      </mesh>
    </group>)}
  </>
}
