import { useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { AdditiveBlending, DoubleSide, Matrix4, Vector3, type InstancedMesh } from 'three'
import { STANDARD_BOOST_PADS, isBoostPadActiveInMask } from '@/physics/engine'
import { UU_TO_SCENE } from '@/physics/coordinates'
import type { PhysicsWorldHandle } from '@/vehicle/PhysicsWorld'
import { FRAME_PRIORITIES } from './framePriorities'

const GROUPS = [false, true].map((big) =>
  STANDARD_BOOST_PADS.flatMap((pad, id) =>
    pad.isBig === big
      ? [
          {
            id,
            x: pad.position[0] * UU_TO_SCENE,
            z: -pad.position[1] * UU_TO_SCENE,
          },
        ]
      : [],
  ),
)
const vertexShader = `varying vec2 vUv;
void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.);}`
const fragmentShader = `varying vec2 vUv; uniform float uTime; uniform float uBig;
float band(float x,float at,float w){return 1.-smoothstep(w,w+.012,abs(x-at));}
void main(){
  vec2 p=vUv*2.-1.;float r=length(p);float a=atan(p.y,p.x);
  float pulse=.86+.14*sin(uTime*3.5);
  float rim=band(r,.87,.018+uBig*.012);
  float marks=band(r,.64,.035)*smoothstep(.0,.22,sin(a*8.+uTime*.65));
  float inner=band(r,.39,.036);float core=1.-smoothstep(.18,.37,r);
  float chevron=band(abs(p.x)+abs(p.y),.24,.023);
  float glow=exp(-abs(r-.87)*22.)*.28+exp(-r*r*9.)*.35;
  float energy=max(max(rim,marks*.8),max(inner*.8,max(core*.75,chevron)));
  vec3 c=mix(vec3(1.,.47,.045),vec3(1.,.97,.58),clamp(energy,0.,1.));
  float alpha=max(energy,glow)*pulse*(1.-smoothstep(.94,1.,r));
  gl_FragColor=vec4(c,alpha);
}`

// A soft light plume, not a real light source per pad (which would be expensive).
const plumeShader = `varying vec2 vUv;uniform float uTime;uniform float uBig;
void main(){
  float h=vUv.y;float x=abs(vUv.x*2.-1.);
  float spread=mix(.82,.22,h);
  float soft=exp(-pow(x/max(spread,.01),2.)*3.5);
  float core=exp(-x*x*32.)*.55;
  float fade=pow(1.-h,2.1)*smoothstep(0.,.065,h);
  float flicker=.88+.12*sin(uTime*4.+h*8.);
  float alpha=(soft*.44+core*.27)*fade*flicker*(.72+uBig*.28);
  vec3 c=mix(vec3(1.,.51,.045),vec3(1.,.94,.52),1.-smoothstep(0.,.5,x));
  gl_FragColor=vec4(c,alpha);
}`
export const PAD_GLOW = {
  smallHeight: 0.72,
  largeHeight: 1.95,
  smallWidth: 1.55,
  largeWidth: 1.65,
} as const

function PadBatch({ world, isBig }: { world: PhysicsWorldHandle; isBig: boolean }) {
  const base = useRef<InstancedMesh>(null)
  const inset = useRef<InstancedMesh>(null)
  const energy = useRef<InstancedMesh>(null)
  const crystal = useRef<InstancedMesh>(null)
  const plume = useRef<InstancedMesh>(null)
  const radius = (isBig ? 110 : 65) * UU_TO_SCENE
  const pads = GROUPS[isBig ? 1 : 0]!
  const matrix = useMemo(() => new Matrix4(), [])
  const cameraWorld = useMemo(() => new Vector3(), [])
  const uniforms = useMemo(() => ({ uTime: { value: 0 }, uBig: { value: isBig ? 1 : 0 } }), [isBig])
  const active = useRef<typeof pads>([])
  const previous = useRef<[number, number] | null>(null)
  useLayoutEffect(() => {
    if (!base.current || !inset.current || !energy.current) return
    pads.forEach((pad, i) => {
      base.current!.setMatrixAt(i, matrix.makeTranslation(pad.x, 0.034, pad.z))
      inset.current!.setMatrixAt(i, matrix.makeTranslation(pad.x, 0.064, pad.z))
    })
    for (const mesh of [base.current, inset.current]) {
      mesh.instanceMatrix.needsUpdate = true
      mesh.computeBoundingSphere()
    }
    energy.current.count = 0
    if (crystal.current) crystal.current.count = 0
    if (plume.current) plume.current.count = 0
    active.current = []
    previous.current = null
  }, [pads, matrix, world.generation])
  useFrame(({ clock, camera }) => {
    const mesh = energy.current,
      engine = world.getEngine()?.boostPads
    if (!mesh) return
    if (!engine) {
      mesh.count = 0
      if (crystal.current) crystal.current.count = 0
      if (plume.current) plume.current.count = 0
      active.current = []
      previous.current = null
      return
    }
    const t = clock.elapsedTime
    uniforms.uTime.value = t
    const low = engine.activeMask(0),
      high = engine.activeMask(32)
    if (previous.current?.[0] !== low || previous.current?.[1] !== high) {
      active.current = pads.filter((p) => isBoostPadActiveInMask(p.id < 32 ? low : high, p.id))
      active.current.forEach((p, i) =>
        mesh.setMatrixAt(i, matrix.makeRotationX(-Math.PI / 2).setPosition(p.x, 0.092, p.z)),
      )
      mesh.count = active.current.length
      mesh.instanceMatrix.needsUpdate = true
      previous.current = [low, high]
    }
    const glow = plume.current
    if (glow) {
      camera.getWorldPosition(cameraWorld)
      const h = isBig ? PAD_GLOW.largeHeight : PAD_GLOW.smallHeight
      active.current.forEach((p, i) => {
        const yaw = Math.atan2(cameraWorld.x - p.x, cameraWorld.z - p.z)
        glow.setMatrixAt(i, matrix.makeRotationY(yaw).setPosition(p.x, 0.105 + h * 0.5, p.z))
      })
      glow.count = active.current.length
      glow.instanceMatrix.needsUpdate = true
    }
    const gem = crystal.current
    if (gem) {
      active.current.forEach((p, i) => {
        const phase = t * 2 + p.id * 0.37
        gem.setMatrixAt(
          i,
          matrix.makeRotationY(phase).setPosition(p.x, 0.93 + 0.09 * Math.sin(phase), p.z),
        )
      })
      gem.count = active.current.length
      gem.instanceMatrix.needsUpdate = true
    }
  }, FRAME_PRIORITIES.EFFECTS)
  return (
    <>
      <instancedMesh ref={base} args={[undefined, undefined, pads.length]}>
        <cylinderGeometry args={[radius * 0.94, radius, 0.065, 40]} />
        <meshStandardMaterial color="#52606b" metalness={0.5} roughness={0.48} />
      </instancedMesh>
      <instancedMesh ref={inset} args={[undefined, undefined, pads.length]}>
        <cylinderGeometry args={[radius * 0.77, radius * 0.79, 0.025, 40]} />
        <meshStandardMaterial color="#202c33" metalness={0.25} roughness={0.65} />
      </instancedMesh>
      <instancedMesh
        ref={energy}
        args={[undefined, undefined, pads.length]}
        frustumCulled={false}
        renderOrder={2}
      >
        <planeGeometry args={[radius * 2.35, radius * 2.35]} />
        <shaderMaterial
          vertexShader={vertexShader}
          fragmentShader={fragmentShader}
          uniforms={uniforms}
          transparent
          depthWrite={false}
          toneMapped={false}
        />
      </instancedMesh>
      <instancedMesh
        ref={plume}
        args={[undefined, undefined, pads.length]}
        frustumCulled={false}
        renderOrder={3}
      >
        <planeGeometry
          args={[
            radius * (isBig ? PAD_GLOW.largeWidth : PAD_GLOW.smallWidth),
            isBig ? PAD_GLOW.largeHeight : PAD_GLOW.smallHeight,
          ]}
        />
        <shaderMaterial
          vertexShader={vertexShader}
          fragmentShader={plumeShader}
          uniforms={uniforms}
          transparent
          blending={AdditiveBlending}
          side={DoubleSide}
          depthWrite={false}
          toneMapped={false}
          forceSinglePass
        />
      </instancedMesh>
      {isBig && (
        <instancedMesh
          ref={crystal}
          args={[undefined, undefined, pads.length]}
          frustumCulled={false}
        >
          <octahedronGeometry args={[radius * 0.29, 0]} />
          <meshStandardMaterial
            color="#ffd34b"
            emissive="#ffb72a"
            emissiveIntensity={1.6}
            roughness={0.32}
            metalness={0.15}
            flatShading
            toneMapped={false}
          />
        </instancedMesh>
      )}
    </>
  )
}

/** Nine instanced batches total; native active masks remain the sole pickup authority. */
export function BoostPadRenderer({ world }: { world: PhysicsWorldHandle }) {
  return (
    <>
      <PadBatch world={world} isBig={false} />
      <PadBatch world={world} isBig />
    </>
  )
}
