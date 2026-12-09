import { useMemo } from 'react'
import { BufferGeometry, Float32BufferAttribute } from 'three'
import { ARENA, buildArenaGeometry } from '@/physics/arenaGeometry'
import { UU_TO_SCENE } from '@/physics/coordinates'

const u = (value: number) => value * UU_TO_SCENE
const a = ARENA
const FLAT: [number, number, number] = [-Math.PI / 2, 0, 0]

/** Same triangles as the Bullet collider, remapped from Z-up UU to Y-up scene units. */
export function ArenaRenderer() {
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
  return <>
    <mesh geometry={geometry}>
      <meshStandardMaterial vertexColors roughness={0.78} metalness={0.12} />
    </mesh>
    {/* The real floor is the bridge's plane. This is only its finite visual surface. */}
    <mesh rotation={FLAT}>
      <planeGeometry args={[u(a.halfWidth*2),u(a.halfLength*2)]} />
      <meshStandardMaterial color="#263e38" roughness={0.88} />
    </mesh>
    {[-1,1].map(side => <mesh key={side} position={[0,0,-u(side*(a.halfLength+a.goalDepth/2))]} rotation={FLAT}>
      <planeGeometry args={[u(a.goalHalfWidth*2),u(a.goalDepth)]} />
      <meshStandardMaterial color={side<0?'#163e68':'#783716'} roughness={0.85} />
    </mesh>)}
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
        <boxGeometry args={[u(a.goalHalfWidth*2),u(18),u(4)]} />
        <meshBasicMaterial color={side<0?'#38bdf8':'#fb923c'} />
      </mesh>
    </group>)}
  </>
}
