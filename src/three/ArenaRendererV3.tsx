import { useEffect, useMemo, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import { BufferGeometry, Float32BufferAttribute, Vector3, DoubleSide, CurvePath, LineCurve3, TubeGeometry, type Group, type MeshStandardMaterial } from 'three'
import { FRAME_PRIORITIES } from './framePriorities'
import { ARENA_VIEW_FADE, injectArenaViewFade } from './arenaViewFade'
import { ARENA, buildArenaGeometry, buildArenaVisualFloor, USE_ARENA_V2 } from '@/physics/arenaGeometry'
import { goalOpeningHalfWidth, backFloorRadius, floorInset } from '@/physics/arenaGeometryV2'
import { UU_TO_SCENE } from '@/physics/coordinates'

import { useSettingsStore } from '@/state/settingsStore'
import { ARENA_VISUAL, OPEN_ROOF_VISUAL, splitArenaShellAtBank } from './arena/arenaVisual'
import { injectArenaPattern } from './arena/arenaShaders'
import { arenaSurfaceLayout, claddingFloor, arenaFieldMarkings, unwrapSurfaceUV, type ArenaSurfaceLayout } from './arena/arenaSurfaceLayout'
import { ArenaStadium } from './arena/ArenaStadium'
import { ArenaSky } from './arena/ArenaSky'

export const USE_ARENA_VISUAL_V3: boolean = true

const u = (value: number) => value * UU_TO_SCENE
const a = ARENA
const layout = arenaSurfaceLayout(a, USE_ARENA_V2)
const FLAT: [number, number, number] = [-Math.PI / 2, 0, 0]

/** Wrap U at the goal centre without stretching a cell across the arena.
 * Only seam vertices are duplicated; computed shared normals are preserved. */
function surfaceGeometry(g:BufferGeometry, positions:number[], surface:ArenaSurfaceLayout) {
  const {uv,indices,duplicates}=unwrapSurfaceUV({positions,indices:Array.from(g.getIndex()!.array)},surface)
  for(const name of ['position','normal']) {
    const attribute=g.getAttribute(name), data=Array.from(attribute.array)
    for(const id of duplicates)data.push(attribute.getX(id),attribute.getY(id),attribute.getZ(id))
    g.setAttribute(name,new Float32BufferAttribute(data,3))
  }
  g.setAttribute('adSurfaceUV',new Float32BufferAttribute(uv,2));g.setIndex(indices)
  return g
}

/** Visual shell only, with the original V2 geometry and V3 collision kept separate. */
interface ArenaRendererProps {
  vehicleRef?: RefObject<Group | null>
  ballRef?: RefObject<Group | null>
  viewFade?: boolean
}

export function ArenaRendererV3({ vehicleRef, ballRef, viewFade = false }: ArenaRendererProps) {
  const minimal = useSettingsStore(s => s.environmentQuality === 'minimal')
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
    Object.assign(shader.uniforms, fade, {
      adUU:{value:UU_TO_SCENE}, adPanel:{value:layout.cell(ARENA_VISUAL.bankPanelUU)},
      adRivetRadius:{value:ARENA_VISUAL.bankRivetRadiusUU}, adBankTop:{value:ARENA_VISUAL.bankTopUU},
    })
    const pattern=injectArenaPattern(shader.vertexShader,shader.fragmentShader,'bank')
    Object.assign(shader,injectArenaViewFade(pattern.vertexShader,pattern.fragmentShader))
  }, [fade])
  const apronCompile = useMemo(() => (shader: Parameters<MeshStandardMaterial['onBeforeCompile']>[0]) => {
    Object.assign(shader.uniforms, {
      adUU:{value:UU_TO_SCENE}, adPanel:{value:layout.cell(ARENA_VISUAL.bankPanelUU)},
      adRivetRadius:{value:ARENA_VISUAL.bankRivetRadiusUU}, adBankTop:{value:ARENA_VISUAL.bankTopUU},
    })
    Object.assign(shader,injectArenaPattern(shader.vertexShader,shader.fragmentShader,'bank'))
  },[])
  const glassCompiles = useMemo(() => [1,2,3,4].map(kind => (shader: Parameters<MeshStandardMaterial['onBeforeCompile']>[0]) => {
    const net=kind>=3, ceiling=kind===2
    Object.assign(shader.uniforms, fade, {
      adUU:{value:UU_TO_SCENE}, adCell:{value:net?ARENA_VISUAL.netCellUU:ceiling?ARENA_VISUAL.glassCellUU:layout.cell(ARENA_VISUAL.glassCellUU)},
      adLineWidth:{value:net?6:ceiling&&OPEN_ROOF_VISUAL.enabled?OPEN_ROOF_VISUAL.ceilingGuideLineUU:ARENA_VISUAL.lineUU},
      adBaseAlpha:{value:net?0.015:ceiling?(OPEN_ROOF_VISUAL.enabled?0:ARENA_VISUAL.ceilingAlpha):ARENA_VISUAL.glassAlpha},
      adGridAlpha:{value:net?ARENA_VISUAL.netAlpha:ceiling?(OPEN_ROOF_VISUAL.enabled?OPEN_ROOF_VISUAL.ceilingGuideAlpha:0.23):ARENA_VISUAL.gridAlpha},
    })
    const pattern=injectArenaPattern(shader.vertexShader,shader.fragmentShader,kind===1?'wall':'glass')
    Object.assign(shader,injectArenaViewFade(pattern.vertexShader,pattern.fragmentShader))
  }),[fade])
  const floorCompile = useMemo(() => (shader: Parameters<MeshStandardMaterial['onBeforeCompile']>[0]) => {
    Object.assign(shader.uniforms, {
      adUU:{value:UU_TO_SCENE}, adHalfLength:{value:a.halfLength},
      adGoalHalfWidth:{value:a.goalHalfWidth},
      adCenterRadius:{value:ARENA_VISUAL.centerRadiusUU}, adMarkWidth:{value:ARENA_VISUAL.lineWidthUU},
    })
    Object.assign(shader,injectArenaPattern(shader.vertexShader,shader.fragmentShader,'floor'))
  },[])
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
    const shell = buildArenaGeometry()
    const split=splitArenaShellAtBank(shell,a)
    const vertices = new Float32Array(split.positions.length)
    for (let i=0;i<split.positions.length;i+=3) {
      const x=split.positions[i]!, y=split.positions[i+1]!, z=split.positions[i+2]!
      vertices.set([u(x),u(z),-u(y)],i)
    }
    const g = new BufferGeometry()
    g.setAttribute('position',new Float32BufferAttribute(vertices,3))
    g.setIndex(split.indices)
    g.computeVertexNormals()
    for (const group of split.groups) if(group.count) g.addGroup(group.start,group.count,group.materialIndex)
    return surfaceGeometry(g,split.positions,layout)
  }, [])
  const floorGeometry = useMemo(() => {
    const source = buildArenaVisualFloor?.()
    if (!source) return null
    const floor = claddingFloor(source,layout)
    const vertices = new Float32Array(floor.positions.length)
    for (let i=0;i<floor.positions.length;i+=3) {
      vertices.set([u(floor.positions[i]!),u(floor.positions[i+2]!),-u(floor.positions[i+1]!)],i)
    }
    const g = new BufferGeometry()
    g.setAttribute('position',new Float32BufferAttribute(vertices,3))
    g.setIndex(floor.indices)
    g.computeVertexNormals()
    for (const group of floor.groups) g.addGroup(group.start,group.count,group.materialIndex)
    return surfaceGeometry(g,floor.positions,layout)
  }, [])
  const markings = useMemo(() => {
    const mesh=arenaFieldMarkings(a,layout), g=new BufferGeometry()
    const vertices=new Float32Array(mesh.positions.length)
    for(let i=0;i<vertices.length;i+=3) vertices.set([u(mesh.positions[i]!),0,-u(mesh.positions[i+1]!)],i)
    g.setAttribute('position',new Float32BufferAttribute(vertices,3));g.setIndex(mesh.indices);g.computeVertexNormals()
    return g
  },[])
  const goalFrames = useMemo(() => [-1,1].map(side => {
    const path=new CurvePath<Vector3>()
    const points:Vector3[]=[]
    const point=(x:number,z:number)=>{
      const inset=USE_ARENA_V2?floorInset(z,backFloorRadius(x)):Math.max(0,a.floorRadius-Math.sqrt(Math.max(0,a.floorRadius*a.floorRadius-(a.floorRadius-Math.min(z,a.floorRadius))**2)))
      return new Vector3(u(x),u(z+4),-u(side*(a.halfLength-inset-8)))
    }
    for(let i=0;i<=40;i++) {
      const z=a.goalHeight*i/40
      points.push(point(-(USE_ARENA_V2?goalOpeningHalfWidth(z):a.goalHalfWidth),z))
    }
    for(let i=40;i>=0;i--) {
      const z=a.goalHeight*i/40
      points.push(point(USE_ARENA_V2?goalOpeningHalfWidth(z):a.goalHalfWidth,z))
    }
    for(let i=1;i<points.length;i++) path.add(new LineCurve3(points[i-1]!,points[i]!))
    return new TubeGeometry(path,192,u(9),6,false)
  }),[])
  useEffect(() => () => {
    geometry.dispose(); floorGeometry?.dispose(); markings.dispose(); goalFrames.forEach(g=>g.dispose())
  },[geometry,floorGeometry,markings,goalFrames])
  return <>
    {OPEN_ROOF_VISUAL.enabled && <ArenaSky minimal={minimal} />}
    <ArenaStadium minimal={minimal} openRoof={OPEN_ROOF_VISUAL.enabled} />
    <mesh geometry={geometry} name="arena-visual-shell">
      <meshStandardMaterial attach="material-0" color="#64717e" roughness={0.56} metalness={0.32}
        onBeforeCompile={compile} customProgramCacheKey={() => 'airdojo-arena-bank-v5'} />
      {['#b2d8e6',OPEN_ROOF_VISUAL.enabled?OPEN_ROOF_VISUAL.ceilingGuideColor:'#9bb9cd','#61c5ff','#ffae72'].map((color,i)=><meshStandardMaterial key={i}
        attach={`material-${i+1}`} color={color} emissive={color} emissiveIntensity={0.22}
        roughness={0.95} metalness={0} transparent depthWrite={false} side={DoubleSide} forceSinglePass
        onBeforeCompile={glassCompiles[i]!} customProgramCacheKey={()=>`airdojo-arena-glass-v5-${i}`} />)}
    </mesh>
    {floorGeometry ? <mesh geometry={floorGeometry} name="arena-visual-floor">
      <meshStandardMaterial attach="material-0" color="#315344" roughness={0.94} onBeforeCompile={floorCompile} customProgramCacheKey={()=>'airdojo-arena-field-v4'} />
      <meshStandardMaterial attach="material-1" color="#174e78" roughness={0.87} />
      <meshStandardMaterial attach="material-2" color="#8a4826" roughness={0.87} />
      <meshStandardMaterial attach="material-3" color="#64717e" roughness={0.56} metalness={0.32}
        onBeforeCompile={apronCompile} customProgramCacheKey={()=>'airdojo-arena-apron-v1'} />
    </mesh> : <>
      <mesh rotation={FLAT}>
        <planeGeometry args={[u(a.halfWidth*2),u(a.halfLength*2)]} />
        <meshStandardMaterial color="#315344" roughness={0.94} onBeforeCompile={floorCompile} customProgramCacheKey={()=>'airdojo-arena-field-v4'} />
      </mesh>
      {[-1,1].map(side => <mesh key={side} position={[0,0,-u(side*(a.halfLength+a.goalDepth/2))]} rotation={FLAT}>
        <planeGeometry args={[u(a.goalHalfWidth*2),u(a.goalDepth)]} />
        <meshStandardMaterial color={side<0?'#174e78':'#8a4826'} roughness={0.87} />
      </mesh>)}
    </>}
    <mesh geometry={markings} name="arena-field-markings" renderOrder={1}>
      <meshStandardMaterial color="#ffffff" roughness={0.94} polygonOffset polygonOffsetFactor={-1} polygonOffsetUnits={-2} />
    </mesh>
    {[-1,1].map((side,i)=><group key={side}>
      <mesh geometry={goalFrames[i]!}>
        <meshBasicMaterial color={side<0?'#62caff':'#ff9b55'} toneMapped={false} />
      </mesh>
      <mesh position={[0,u(0.7),-u(side*(a.halfLength-12))]} rotation={FLAT}>
        <planeGeometry args={[u((a.goalHalfWidth-96)*2),u(22)]}/><meshBasicMaterial color="#ffffff" />
      </mesh>
    </group>)}
  </>
}
