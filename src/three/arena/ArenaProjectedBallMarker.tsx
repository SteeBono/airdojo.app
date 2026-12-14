import { useMemo, useRef, useEffect, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  BufferGeometry,
  Float32BufferAttribute,
  Mesh,
  ShaderMaterial,
  Vector3,
  DoubleSide,
  type Group,
} from 'three'
import { UU_TO_SCENE } from '@/physics/coordinates'
import { ARENA } from '@/physics/arenaGeometry'
import { FRAME_PRIORITIES } from '../framePriorities'
import { ARENA_VISUAL } from './arenaVisual'
import { ARENA_BALL_MARKER as M, markerSample } from './arenaBallMarker'
import type { ArenaSurfaceLayout } from './arenaSurfaceLayout'
import type { BallRuntime } from '@/vehicle/ballRuntime'

// Only opaque visual banks, goal rims and floors, never glass or the collision mesh.
function receiverGeometry(shell: BufferGeometry, floor: BufferGeometry | null) {
  const positions: number[] = [],
    indices: number[] = []
  const append = (g: BufferGeometry, bank: boolean) => {
    const offset = positions.length / 3,
      a = g.getAttribute('position'),
      index = g.getIndex()!
    for (let i = 0; i < a.count; i++) positions.push(a.getX(i), a.getY(i), a.getZ(i))
    const groups = bank
      ? g.groups.filter(
          (g) => g.materialIndex === 0 || g.materialIndex === 5 || g.materialIndex === 6,
        )
      : [{ start: 0, count: index.count }]
    for (const g of groups)
      for (let i = g.start; i < g.start + g.count; i++) indices.push(offset + index.getX(i))
  }
  append(shell, true)
  if (floor) append(floor, false)
  else {
    const x = ARENA.halfWidth * UU_TO_SCENE,
      z = ARENA.halfLength * UU_TO_SCENE,
      o = positions.length / 3
    positions.push(-x, 0, -z, x, 0, -z, x, 0, z, -x, 0, z)
    indices.push(o, o + 2, o + 1, o, o + 3, o + 2)
  }
  const g = new BufferGeometry()
  g.setAttribute('position', new Float32BufferAttribute(positions, 3))
  g.setIndex(indices)
  return g
}

export function ArenaProjectedBallMarker({
  shell,
  floor,
  ballRef,
  runtimeRef,
  radius,
  layout,
  fade,
}: {
  shell: BufferGeometry
  floor: BufferGeometry | null
  ballRef?: RefObject<Group | null>
  runtimeRef?: RefObject<BallRuntime>
  radius: number
  layout: ArenaSurfaceLayout
  fade: {
    airdojoFadeEye: { value: Vector3 }
    airdojoFadeCar: { value: Vector3 }
    airdojoFadeBall: { value: Vector3 }
    airdojoFadeCarRadius: { value: number }
    airdojoFadeBallRadius: { value: number }
  }
}) {
  const mesh = useRef<Mesh>(null)
  const geometry = useMemo(() => receiverGeometry(shell, floor), [shell, floor])
  const center = useMemo(() => new Vector3(), [])
  const material = useMemo(
    () =>
      new ShaderMaterial({
        uniforms: {
          ...fade,
          center: { value: new Vector3() },
          radius: { value: 1 },
          inner: { value: 1 },
          top: { value: ARENA_VISUAL.bankTopUU * UU_TO_SCENE + 1e-5 },
        },
        vertexShader: `varying vec3 worldPoint; void main(){worldPoint=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
        fragmentShader: `varying vec3 worldPoint;uniform vec3 center;uniform float radius,inner,top;
    uniform vec3 airdojoFadeEye,airdojoFadeCar,airdojoFadeBall;uniform float airdojoFadeCarRadius,airdojoFadeBallRadius;
    float cutaway(vec3 target,float r){vec3 ray=target-airdojoFadeEye,p=worldPoint-airdojoFadeEye;float l=dot(ray,ray);if(l<=1e-8||r<=0.)return 0.;float t=dot(p,ray)/l;if(t<=0.||t>=1.)return 0.;return 1.-smoothstep(.55,1.,length(p-ray*t)/r);}
    float band(float d,float a,float b,float aa){return smoothstep(a-aa,a+aa,d)*(1.-smoothstep(b-aa,b+aa,d));}
    void main(){vec3 n=cross(dFdx(worldPoint),dFdy(worldPoint));float up=abs(n.y)/max(length(n),1e-12);
      float d=length(worldPoint.xz-center.xz)/max(radius,0.0001);float aa=clamp(fwidth(d)*0.7,0.001,0.045);
      float alpha=max(band(d,1.08,1.18,aa),band(d,0.85*inner,0.95*inner,aa))*${M.opacity}*step(${M.minUpNormal},up)*step(worldPoint.y,top);
      if(worldPoint.y>0.0001){float mask=max(cutaway(airdojoFadeCar,airdojoFadeCarRadius),cutaway(airdojoFadeBall,airdojoFadeBallRadius));float noise=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));if(mask>noise)discard;}
      if(alpha<0.003)discard;gl_FragColor=vec4(1.,1.,1.,alpha);}`,
        transparent: true,
        depthWrite: false,
        depthTest: true,
        side: DoubleSide,
        toneMapped: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -4,
      }),
    [fade],
  )
  useEffect(
    () => () => {
      geometry.dispose()
    },
    [geometry],
  )
  useEffect(
    () => () => {
      material.dispose()
    },
    [material],
  )
  useFrame(() => {
    if (!mesh.current) return
    mesh.current.visible = false
    const ball = ballRef?.current,
      rt = runtimeRef?.current
    if (!ball || !ball.parent || !ball.visible || (rt && (!rt.enabled || !rt.physicsReady))) return
    ball.getWorldPosition(center)
    if (!markerSample([center.x, center.y, center.z], radius, 0)) return
    const p = layout.project(center.x / UU_TO_SCENE, -center.z / UU_TO_SCENE)
    const inMouth =
      Math.abs(p.q[1]) >= ARENA.halfLength - 1e-6 && Math.abs(p.q[0]) < ARENA.goalHalfWidth
    const d = Math.max(0, Math.min(p.radius, p.radius - p.inset))
    const bankY = inMouth
      ? 0
      : UU_TO_SCENE * (p.radius - Math.sqrt(Math.max(0, p.radius ** 2 - d * d)))
    const sample = markerSample([center.x, center.y, center.z], radius, bankY)
    if (!sample) return
    material.uniforms.center!.value.copy(center)
    material.uniforms.radius!.value = radius
    material.uniforms.inner!.value = sample.inner
    material.uniformsNeedUpdate = true
    mesh.current.visible = true
  }, FRAME_PRIORITIES.EFFECTS)
  return (
    <mesh
      ref={mesh}
      name="arena-projected-ball-marker"
      geometry={geometry}
      material={material}
      visible={false}
      frustumCulled={false}
      renderOrder={3}
      dispose={null}
    />
  )
}
