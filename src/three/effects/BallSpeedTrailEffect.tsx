import { useEffect, useMemo, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  ShaderMaterial,
  Vector3,
  type Group,
} from 'three'
import { UU_TO_SCENE } from '@/physics/coordinates'
import type { BallRuntime } from '@/vehicle/ballRuntime'
import { FRAME_PRIORITIES } from '../framePriorities'
import {
  BALL_SPEED_TRAIL as FX,
  MAX_BALL_TRAIL_POINTS,
  BallSpeedTrail,
  ballSpeedKmh,
} from './ballSpeedTrail'
const VERTEX = `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`
const FRAGMENT = `varying vec2 vUv;uniform vec3 color;uniform vec3 coreColor;uniform float opacity;
void main(){float age=clamp(vUv.y,0.,1.);float x=abs(vUv.x-.5)*2.;
float edge=1.-smoothstep(.08,1.,x);float core=1.-smoothstep(0.,.32,x);
float alpha=edge*pow(1.-age,1.65)*opacity;
if(alpha<.005)discard;gl_FragColor=vec4(mix(color,coreColor,core),alpha);
#include <colorspace_fragment>
}`
function makeMesh() {
  const positions = new Float32Array(MAX_BALL_TRAIL_POINTS * 6),
    uv = new Float32Array(MAX_BALL_TRAIL_POINTS * 4),
    indices = new Uint16Array((MAX_BALL_TRAIL_POINTS - 1) * 6)
  for (let i = 0; i < MAX_BALL_TRAIL_POINTS - 1; i++) {
    const b = i * 2
    indices.set([b, b + 1, b + 2, b + 1, b + 3, b + 2], i * 6)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3).setUsage(DynamicDrawUsage))
  geometry.setAttribute('uv', new BufferAttribute(uv, 2).setUsage(DynamicDrawUsage))
  geometry.setIndex(new BufferAttribute(indices, 1))
  geometry.setDrawRange(0, 0)
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      color: { value: new Color(FX.color) },
      coreColor: { value: new Color(FX.coreColor) },
      opacity: { value: FX.opacity },
    },
    side: DoubleSide,
    transparent: true,
    depthWrite: false,
    forceSinglePass: true,
    toneMapped: false,
  })
  return { geometry, material, positions, uv }
}
export function BallSpeedTrailEffect({
  ballRef,
  runtime,
  radius,
  running,
}: {
  ballRef: RefObject<Group | null>
  runtime: BallRuntime
  radius: number
  running: boolean
}) {
  const trail = useMemo(() => new BallSpeedTrail(), []),
    mesh = useMemo(() => makeMesh(), [])
  const s = useMemo(
    () => ({
      p: new Vector3(),
      a: new Vector3(),
      b: new Vector3(),
      tangent: new Vector3(),
      view: new Vector3(),
      side: new Vector3(),
      lastSide: new Vector3(),
      camera: new Vector3(),
      up: new Vector3(0, 1, 0),
      axis: new Vector3(1, 0, 0),
    }),
    [],
  )
  useEffect(
    () => () => {
      mesh.geometry.dispose()
      mesh.material.dispose()
    },
    [mesh],
  )
  useFrame(({ camera }, dt) => {
    const ready = running && runtime.enabled && runtime.physicsReady && ballRef.current
    if (ready) ballRef.current!.getWorldPosition(s.p)
    trail.advance(
      dt,
      ready ? [s.p.x, s.p.y, s.p.z] : null,
      ballSpeedKmh(runtime.velocity.length(), UU_TO_SCENE),
      runtime.respawnId,
    )
    const points = trail.points().slice(0, MAX_BALL_TRAIL_POINTS)
    camera.getWorldPosition(s.camera)
    s.lastSide.set(0, 0, 0)
    for (let i = 0; i < points.length; i++) {
      const p = points[i]!
      s.p.fromArray(p.position)
      s.a.fromArray(points[Math.max(0, i - 1)]!.position)
      s.b.fromArray(points[Math.min(points.length - 1, i + 1)]!.position)
      s.tangent.copy(s.b).sub(s.a).normalize()
      s.view.copy(s.camera).sub(s.p)
      s.side.crossVectors(s.tangent, s.view)
      if (s.side.lengthSq() < 1e-10)
        s.side.crossVectors(s.tangent, Math.abs(s.tangent.y) > 0.9 ? s.axis : s.up)
      if (s.side.lengthSq() < 1e-10) s.side.copy(s.lastSide.lengthSq() > 0 ? s.lastSide : s.axis)
      s.side.normalize()
      if (s.side.dot(s.lastSide) < 0) s.side.negate()
      s.lastSide.copy(s.side)
      const width = radius * FX.widthInRadii * 0.5 * (1 - 0.88 * p.age)
      for (let j = 0; j < 2; j++) {
        const v = i * 2 + j,
          k = v * 3,
          sign = j === 0 ? -1 : 1
        mesh.positions[k] = s.p.x + sign * s.side.x * width
        mesh.positions[k + 1] = s.p.y + sign * s.side.y * width
        mesh.positions[k + 2] = s.p.z + sign * s.side.z * width
        mesh.uv[v * 2] = j
        mesh.uv[v * 2 + 1] = p.age
      }
    }
    mesh.geometry.setDrawRange(0, Math.max(0, points.length - 1) * 6)
    mesh.geometry.attributes.position!.needsUpdate = true
    mesh.geometry.attributes.uv!.needsUpdate = true
  }, FRAME_PRIORITIES.EFFECTS)
  return (
    <mesh
      name="ball-speed-trail"
      geometry={mesh.geometry}
      material={mesh.material}
      renderOrder={3}
      frustumCulled={false}
      dispose={null}
    />
  )
}
