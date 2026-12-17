import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  DynamicDrawUsage,
  ShaderMaterial,
  Vector3,
} from 'three'
import { FRAME_PRIORITIES } from '../framePriorities'
import type { BoostFrame } from '../BoostEffect'
import { FlameTrail, FLAME_TRAIL, type FlamePoint } from './boostFlameTrail'

const VERTEX = `varying vec2 vUv;
void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`
const FRAGMENT = `varying vec2 vUv;uniform float time;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1.,0.)),f.x),mix(hash(i+vec2(0.,1.)),hash(i+vec2(1.,1.)),f.x),f.y);}
void main(){
 float age=clamp(vUv.y,0.,1.),x=abs(vUv.x-.5)*2.;
 float n=noise(vec2(vUv.x*6.,age*14.-time*18.));
 float turbulent=noise(vec2(vUv.x*13.+time*3.,age*25.-time*29.));
 float edge=clamp(1.02-(.30*n+.12*turbulent)*smoothstep(.05,.4,age),.45,1.);
 float body=1.-smoothstep(edge*.52,edge,x);
 float tail=1.-smoothstep(.58,1.,age);
 float hot=(1.-smoothstep(.10,.52,x))*(1.-smoothstep(.16,.76,age));
 vec3 red=vec3(1.,.11,.008),orange=vec3(1.,.48,.025),gold=vec3(1.,.82,.22),white=vec3(1.,.98,.79);
 vec3 c=mix(red,orange,clamp((1.-age)*.7+n*.5,0.,1.));c=mix(c,gold,hot);c=mix(c,white,hot*hot);
 float a=body*tail*(.63+.37*turbulent)*.88;if(a<.006)discard;gl_FragColor=vec4(c,a);
}`
const SIDES = 3
const MAX_SEGMENTS = Math.ceil(FLAME_TRAIL.lifetime / FLAME_TRAIL.sampleInterval) + 4
const UP = new Vector3(0, 1, 0),
  RIGHT = new Vector3(1, 0, 0)

function createMesh() {
  const positions = new Float32Array(MAX_SEGMENTS * SIDES * 4 * 3)
  const uv = new Float32Array(MAX_SEGMENTS * SIDES * 4 * 2)
  const indices = new Uint16Array(MAX_SEGMENTS * SIDES * 6)
  for (let i = 0; i < MAX_SEGMENTS * SIDES; i++) {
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
    fragmentShader: FRAGMENT,
    uniforms: { time: { value: 0 } },
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    forceSinglePass: true,
    toneMapped: false,
  })
  return { geometry, material, positions, uv }
}

/** Three intersecting ribbons, built from historic world-space exhaust samples.
 * Mount at scene root, never as a child of the car. */
export function BoostFlameEffect({
  readFrame,
  readEpoch,
  enabled = true,
  running = true,
}: {
  readFrame: (out: BoostFrame) => boolean
  readEpoch: () => number
  enabled?: boolean
  running?: boolean
}) {
  const mesh = useMemo(() => createMesh(), [])
  const trail = useMemo(() => new FlameTrail(), [])
  const frame = useMemo<BoostFrame>(
    () => ({
      active: false,
      position: new Vector3(),
      direction: new Vector3(),
      velocity: new Vector3(),
    }),
    [],
  )
  const tmp = useMemo(
    () => ({
      a: new Vector3(),
      b: new Vector3(),
      tangent: new Vector3(),
      side: new Vector3(),
      other: new Vector3(),
      previousSide: new Vector3(),
      previousOther: new Vector3(),
      offset: new Vector3(),
      previousOffset: new Vector3(),
    }),
    [],
  )
  const lastEpoch = useRef<number | undefined>(undefined)
  useEffect(
    () => () => {
      mesh.material.dispose()
      mesh.geometry.dispose()
    },
    [mesh],
  )
  useFrame((_, dt) => {
    const epoch = readEpoch()
    if (lastEpoch.current !== epoch || !enabled) {
      trail.reset()
      mesh.geometry.setDrawRange(0, 0)
      lastEpoch.current = epoch
    }
    if (!enabled || !running) return
    const valid = readFrame(frame)
    trail.advance(
      dt,
      valid
        ? {
            active: frame.active,
            position: [frame.position.x, frame.position.y, frame.position.z],
            direction: [frame.direction.x, frame.direction.y, frame.direction.z],
            velocity: frame.velocity
              ? [frame.velocity.x, frame.velocity.y, frame.velocity.z]
              : [0, 0, 0],
          }
        : null,
      epoch,
    )
    const points = trail.points()
    let segments = 0
    const { a, b, tangent, side, other, previousSide, previousOther, offset, previousOffset } = tmp
    // Each run is a single boost burst. Parallel-transport the cross-section to avoid
    // flipping its axes on vertical flight / air rolls. Never join separate bursts.
    let previous: FlamePoint | undefined
    for (let i = 0; i < points.length; i++) {
      const p = points[i]!,
        next = points[i + 1],
        samePrev = previous?.stream === p.stream,
        sameNext = next?.stream === p.stream
      b.fromArray(p.position)
      if (sameNext && samePrev)
        tangent.fromArray(next!.position).sub(a.fromArray(previous!.position))
      else if (sameNext) tangent.fromArray(next!.position).sub(b)
      else if (samePrev) tangent.copy(b).sub(a.fromArray(previous!.position))
      else {
        previous = p
        continue
      }
      if (tangent.lengthSq() < 1e-10) {
        if (!samePrev) {
          previous = undefined
          continue
        }
        tangent.crossVectors(previousSide, previousOther)
      }
      tangent.normalize()
      if (samePrev) side.copy(previousSide).addScaledVector(tangent, -previousSide.dot(tangent))
      else side.crossVectors(tangent, Math.abs(tangent.y) > 0.9 ? RIGHT : UP)
      if (side.lengthSq() < 1e-8) side.crossVectors(tangent, Math.abs(tangent.y) > 0.9 ? RIGHT : UP)
      side.normalize()
      other.crossVectors(tangent, side).normalize()
      if (samePrev && segments < MAX_SEGMENTS) {
        a.fromArray(previous!.position)
        if (a.distanceToSquared(b) > 1e-10) {
          for (let plane = 0; plane < SIDES; plane++) {
            const angle = (plane * Math.PI) / SIDES,
              c = Math.cos(angle),
              s = Math.sin(angle)
            offset.copy(side).multiplyScalar(c).addScaledVector(other, s).multiplyScalar(p.radius)
            previousOffset
              .copy(previousSide)
              .multiplyScalar(c)
              .addScaledVector(previousOther, s)
              .multiplyScalar(previous!.radius)
            const base = (segments * SIDES + plane) * 4
            for (let vertex = 0; vertex < 4; vertex++) {
              const head = vertex < 2,
                center = head ? a : b,
                o = head ? previousOffset : offset,
                sign = vertex % 2 === 0 ? -1 : 1,
                j = (base + vertex) * 3,
                k = (base + vertex) * 2
              mesh.positions[j] = center.x + sign * o.x
              mesh.positions[j + 1] = center.y + sign * o.y
              mesh.positions[j + 2] = center.z + sign * o.z
              mesh.uv[k] = vertex % 2
              mesh.uv[k + 1] = head ? previous!.age : p.age
            }
          }
          segments++
        }
      }
      previousSide.copy(side)
      previousOther.copy(other)
      previous = p
    }
    mesh.geometry.setDrawRange(0, segments * SIDES * 6)
    mesh.geometry.attributes.position!.needsUpdate = true
    mesh.geometry.attributes.uv!.needsUpdate = true
    mesh.material.uniforms.time!.value = trail.clock
  }, FRAME_PRIORITIES.EFFECTS)

  return (
    <mesh
      name="boost-flamethrower-trail"
      geometry={mesh.geometry}
      material={mesh.material}
      renderOrder={3}
      frustumCulled={false}
      dispose={null}
    />
  )
}
