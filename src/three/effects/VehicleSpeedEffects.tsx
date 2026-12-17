import { useEffect, useMemo, useRef, type RefObject } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  DynamicDrawUsage,
  Group,
  Mesh,
  ShaderMaterial,
  Vector3,
  Quaternion,
  type PerspectiveCamera,
} from 'three'
import { FRAME_PRIORITIES } from '../framePriorities'
import type { VehicleRuntime } from '@/vehicle/vehicleRuntime'
import { VEHICLE_FX as FX, activeSpeedFx } from './vehicleFxState'
import { MAX_TRAIL_POINTS, SupersonicTrail, windSample, type TrailPair } from './supersonicTrail'

const VERTEX = `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`
const TRAIL_FRAGMENT = `varying vec2 vUv;uniform vec3 color;uniform vec3 coreColor;
void main(){float age=clamp(vUv.y,0.,1.);float x=abs(vUv.x-.5)*2.;
float edge=1.-smoothstep(.35,1.,x);float core=1.-smoothstep(.05,.4,x);
float alpha=edge*pow(1.-age,1.45)*.92;
if(alpha<.005)discard;gl_FragColor=vec4(mix(color,coreColor,core),alpha);
#include <colorspace_fragment>
}`
const WIND_FRAGMENT = `varying vec2 vUv;uniform vec3 color;uniform float opacity;
void main(){float x=abs(vUv.x-.5)*2.;float y=vUv.y;
float edge=(1.-smoothstep(.1,1.,x))*smoothstep(0.,.24,y)*(1.-smoothstep(.58,1.,y));
gl_FragColor=vec4(color,edge*opacity);
#include <colorspace_fragment>
}`
const MAX_SEGMENTS = (MAX_TRAIL_POINTS - 1) * 2
function createTrailMesh() {
  const positions = new Float32Array(MAX_SEGMENTS * 4 * 3),
    uv = new Float32Array(MAX_SEGMENTS * 4 * 2),
    indices = new Uint16Array(MAX_SEGMENTS * 6)
  for (let i = 0; i < MAX_SEGMENTS; i++) {
    const b = i * 4
    indices.set([b, b + 1, b + 2, b + 1, b + 3, b + 2], i * 6)
  }
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3).setUsage(DynamicDrawUsage))
  geometry.setAttribute('uv', new BufferAttribute(uv, 2).setUsage(DynamicDrawUsage))
  geometry.setIndex(new BufferAttribute(indices, 1))
  geometry.setDrawRange(0, 0)
  const material = new ShaderMaterial({
    vertexShader: VERTEX,
    fragmentShader: TRAIL_FRAGMENT,
    uniforms: {
      color: { value: new Color(FX.trailColor) },
      coreColor: { value: new Color(FX.trailCoreColor) },
    },
    side: DoubleSide,
    transparent: true,
    depthWrite: false,
    forceSinglePass: true,
    toneMapped: false,
  })
  return { geometry, material, positions, uv }
}
export function VehicleSpeedEffects({
  vehicleRef,
  runtimeRef,
  running,
  wind,
}: {
  vehicleRef: RefObject<Group | null>
  runtimeRef: RefObject<VehicleRuntime>
  running: boolean
  wind: boolean
}) {
  const streaks = useRef<Group>(null),
    windRefs = useRef<Array<Mesh | null>>([])
  const trail = useMemo(() => new SupersonicTrail(), []),
    mesh = useMemo(() => createTrailMesh(), [])
  const state = useMemo(
    () => ({
      epoch: -1,
      alpha: 0,
      windTime: 0,
      position: new Vector3(),
      quaternion: new Quaternion(),
      left: new Vector3(),
      right: new Vector3(),
      cameraPosition: new Vector3(),
      a: new Vector3(),
      b: new Vector3(),
      tangent: new Vector3(),
      view: new Vector3(),
      side: new Vector3(),
      previousSide: new Vector3(),
      offset: new Vector3(),
      previousOffset: new Vector3(),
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
  useFrame(({ camera }, rawDt) => {
    const dt = Math.min(0.05, Math.max(0, rawDt)),
      rt = runtimeRef.current,
      vehicle = vehicleRef.current
    if (state.epoch !== rt.respawnId) {
      state.epoch = rt.respawnId
      state.alpha = 0
      state.windTime = 0
      trail.reset()
    }
    const ready = !!vehicle && rt.physicsReady && running
    const active = ready && activeSpeedFx(rt.physicsReady, running, rt.isSupersonic)
    state.alpha = active ? Math.min(1, state.alpha + dt * 9) : Math.max(0, state.alpha - dt * 7)
    if (!ready) state.alpha = 0
    let pair: TrailPair | null = null
    if (ready && vehicle && FX.supersonic) {
      vehicle.getWorldPosition(state.position)
      vehicle.getWorldQuaternion(state.quaternion)
      state.left
        .set(-FX.trailHalfWidth, FX.trailHeight, FX.trailStart)
        .applyQuaternion(state.quaternion)
        .add(state.position)
      state.right
        .set(FX.trailHalfWidth, FX.trailHeight, FX.trailStart)
        .applyQuaternion(state.quaternion)
        .add(state.position)
      pair = [
        [state.left.x, state.left.y, state.left.z],
        [state.right.x, state.right.y, state.right.z],
      ]
    }
    trail.advance(rawDt, pair, active, rt.respawnId)
    const points = trail.points()
    let segments = 0
    camera.getWorldPosition(state.cameraPosition)
    const { a, b, tangent, view, side, previousSide, offset, previousOffset, up, axis } = state
    for (let strip = 0; strip < 2; strip++) {
      for (let i = 0; i < points.length; i++) {
        const p = points[i]!,
          prev = points[i - 1],
          next = points[i + 1]
        b.fromArray(p.pair[strip]!)
        if (next && prev) tangent.fromArray(next.pair[strip]!).sub(a.fromArray(prev.pair[strip]!))
        else if (next) tangent.fromArray(next.pair[strip]!).sub(b)
        else if (prev) tangent.copy(b).sub(a.fromArray(prev.pair[strip]!))
        else continue
        if (tangent.lengthSq() < 1e-10) {
          if (!prev) side.copy(axis)
          else side.copy(previousSide)
        } else {
          tangent.normalize()
          view.copy(state.cameraPosition).sub(b)
          side.crossVectors(tangent, view)
          if (side.lengthSq() < 1e-10)
            side.crossVectors(tangent, Math.abs(tangent.y) > 0.9 ? axis : up)
          side.normalize()
          if (prev && side.dot(previousSide) < 0) side.negate()
        }
        if (!prev) {
          if (side.lengthSq() < 1e-10) side.copy(axis)
          previousSide.copy(side)
          continue
        }
        a.fromArray(prev.pair[strip]!)
        if (a.distanceToSquared(b) > 1e-10 && segments < MAX_SEGMENTS) {
          offset.copy(side).multiplyScalar(FX.trailWidth * 0.5 * (1 - 0.82 * p.age))
          previousOffset
            .copy(previousSide)
            .multiplyScalar(FX.trailWidth * 0.5 * (1 - 0.82 * prev.age))
          const base = segments * 4
          for (let v = 0; v < 4; v++) {
            const head = v < 2,
              center = head ? a : b,
              o = head ? previousOffset : offset,
              sign = v % 2 === 0 ? -1 : 1,
              j = (base + v) * 3,
              k = (base + v) * 2
            mesh.positions[j] = center.x + sign * o.x
            mesh.positions[j + 1] = center.y + sign * o.y
            mesh.positions[j + 2] = center.z + sign * o.z
            mesh.uv[k] = v % 2
            mesh.uv[k + 1] = head ? prev.age : p.age
          }
          segments++
        }
        previousSide.copy(side)
      }
    }
    mesh.geometry.setDrawRange(0, segments * 6)
    mesh.geometry.attributes.position!.needsUpdate = true
    mesh.geometry.attributes.uv!.needsUpdate = true
    if (streaks.current) {
      const cam = camera as PerspectiveCamera
      streaks.current.visible = wind && FX.wind && state.alpha > 0 && cam.isPerspectiveCamera
      if (!streaks.current.visible) return
      camera.getWorldPosition(streaks.current.position)
      camera.getWorldQuaternion(streaks.current.quaternion)
      const depth = 3,
        h = Math.tan((cam.getEffectiveFOV() * Math.PI) / 360) * depth,
        w = h * cam.aspect
      state.windTime += dt
      for (let i = 0; i < FX.windCount; i++) {
        const m = windRefs.current[i]
        if (!m) continue
        const p = windSample(i, state.windTime),
          x = p.x * w,
          y = p.y * h
        m.position.set(x, y, -depth)
        m.rotation.z = Math.atan2(y, x) - Math.PI / 2 + p.tilt
        m.scale.set(p.width * h, p.length * h, 1)
        ;(m.material as ShaderMaterial).uniforms.opacity!.value =
          FX.windOpacity * state.alpha * p.alpha
      }
    }
  }, FRAME_PRIORITIES.EFFECTS)
  return (
    <>
      <mesh
        name="supersonic-continuous-trails"
        geometry={mesh.geometry}
        material={mesh.material}
        renderOrder={2}
        frustumCulled={false}
        dispose={null}
      />
      {wind && (
        <group ref={streaks} visible={false} name="supersonic-camera-wind">
          {Array.from({ length: FX.windCount }, (_, i) => (
            <mesh
              key={i}
              ref={(m) => {
                windRefs.current[i] = m
              }}
              frustumCulled={false}
              renderOrder={20}
            >
              <planeGeometry args={[1, 1]} />
              <shaderMaterial
                vertexShader={VERTEX}
                fragmentShader={WIND_FRAGMENT}
                uniforms={{ color: { value: new Color(FX.windColor) }, opacity: { value: 0 } }}
                transparent
                depthTest={false}
                depthWrite={false}
                toneMapped={false}
              />
            </mesh>
          ))}
        </group>
      )}
    </>
  )
}
