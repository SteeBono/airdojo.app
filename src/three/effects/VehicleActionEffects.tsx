import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { DoubleSide, Vector3, type Mesh, type ShaderMaterial } from 'three'
import type { VehicleRuntime } from '@/vehicle/vehicleRuntime'
import { UU_TO_SCENE } from '@/physics/coordinates'
import { classifyImpact } from '../arena/arenaBallImpacts'
import { FRAME_PRIORITIES } from '../framePriorities'
import { ACTION_FX as FX, type VehicleActionTracker } from './vehicleActionFx'
const vertexShader = `varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`
const skidShader = `varying vec2 vUv;uniform float uAlpha;
void main(){vec2 p=vUv*2.-1.;float side=abs(abs(p.x)-.68);
float track=1.-smoothstep(.055,.15,side);
float end=smoothstep(-1.,-.66,p.y)*(1.-smoothstep(.35,1.,p.y));
float grain=.76+.24*sin(p.y*134.+p.x*61.);gl_FragColor=vec4(.075,.085,.075,track*end*grain*uAlpha);}`
const smokeShader = `varying vec2 vUv;uniform float uAlpha;uniform float uAge;
float puff(vec2 p,vec2 c,float r){return 1.-smoothstep(r*.48,r,length(p-c));}
void main(){vec2 p=vUv*2.-1.;float a=atan(p.y,p.x);float r=length(p);
float burst=smoothstep(0.,.34,uAge);
float edge=.56+.10*sin(a*5.+uAge*2.)+.07*sin(a*9.-uAge*3.);
float smoke=1.-smoothstep(edge-.23,edge,r);
for(int i=0;i<7;i++){
  float fi=float(i);float theta=fi*2.399963;
  vec2 dir=vec2(cos(theta),sin(theta));
  float spread=.24+.36*burst+.045*sin(fi*3.);
  smoke=max(smoke,puff(p,dir*spread,.23+.06*sin(fi*5.+1.))*(.92-.22*uAge));
}
float detail=.68+.32*sin(p.x*19.+sin(p.y*17.))*sin(p.y*13.+uAge*3.);
float flash=(1.-smoothstep(.0,.48,r))*(1.-smoothstep(0.,.14,uAge));
vec3 c=mix(vec3(.045,.05,.058)*detail,vec3(.30,.31,.32),flash*.55);
gl_FragColor=vec4(c,smoke*uAlpha*(1.-smoothstep(.90,1.,r)));}`
const axis = new Vector3(0, 1, 0)
type Slot = { age: number; strength: number }
export function VehicleActionEffects({
  tracker,
  runtime,
  running,
  arena,
}: {
  tracker: VehicleActionTracker
  runtime: VehicleRuntime
  running: boolean
  arena: boolean
}) {
  const skids = useRef<Array<Mesh | null>>([]),
    smoke = useRef<Array<Mesh | null>>([])
  const state = useMemo(
    () => ({
      epoch: -1,
      skidCursor: 0,
      smokeCursor: 0,
      skid: Array.from({ length: FX.skidCapacity }, (): Slot => ({ age: Infinity, strength: 0 })),
      smoke: Array.from({ length: FX.smokeCapacity }, (): Slot => ({ age: Infinity, strength: 0 })),
      direction: new Vector3(),
    }),
    [],
  )
  const skidUniforms = useMemo(() => state.skid.map(() => ({ uAlpha: { value: 0 } })), [state])
  const smokeUniforms = useMemo(
    () => state.smoke.map(() => ({ uAlpha: { value: 0 }, uAge: { value: 0 } })),
    [state],
  )
  useFrame(({ camera }, rawDt) => {
    const dt = Math.max(0, Math.min(0.1, rawDt))
    if (state.epoch !== runtime.respawnId || !running || !runtime.physicsReady) {
      state.epoch = runtime.respawnId
      state.skid.forEach((s) => (s.age = Infinity))
      state.smoke.forEach((s) => (s.age = Infinity))
      state.skidCursor = state.smokeCursor = 0
      if (!running || !runtime.physicsReady) tracker.reset(runtime.respawnId)
    }
    const events = tracker.drain(runtime.respawnId)
    if (running && runtime.physicsReady)
      for (const e of events) {
        if (e.kind === 'waveDash') {
          if (!arena) continue
          const [x, , z] = e.position
          const surface = classifyImpact([x / UU_TO_SCENE, -z / UU_TO_SCENE, 0], [0, 0, 1])
          if (surface !== 'grass' && surface !== 'goalFloor') continue
          const i = state.skidCursor++ % FX.skidCapacity,
            m = skids.current[i]
          if (!m) continue
          const length = FX.skidLength * (0.7 + 0.3 * e.strength)
          state.skid[i] = { age: 0, strength: e.strength }
          m.position.set(
            x - e.direction[0] * length * 0.42,
            0.026,
            z - e.direction[2] * length * 0.42,
          )
          // Plane's local Y is the forward direction after rotation onto the ground.
          m.rotation.set(-Math.PI / 2, 0, 0)
          m.rotateOnWorldAxis(axis, Math.atan2(-e.direction[0], -e.direction[2]))
          m.scale.set((FX.skidHalfSpacing * 2) / 0.68 + FX.skidWidth, length, 1)
        } else {
          const i = state.smokeCursor++ % FX.smokeCapacity,
            m = smoke.current[i]
          if (!m) continue
          state.smoke[i] = { age: 0, strength: 1 }
          m.position.set(...e.position)
        }
      }
    for (let i = 0; i < state.skid.length; i++) {
      const s = state.skid[i]!,
        m = skids.current[i]
      if (!m) continue
      m.visible = s.age < FX.skidLifetime
      if (!m.visible) continue
      ;(m.material as ShaderMaterial).uniforms.uAlpha!.value =
        0.55 * (0.65 + 0.35 * s.strength) * (1 - s.age / FX.skidLifetime)
      s.age += dt
    }
    for (let i = 0; i < state.smoke.length; i++) {
      const s = state.smoke[i]!,
        m = smoke.current[i]
      if (!m) continue
      m.visible = s.age < FX.smokeLifetime
      if (!m.visible) continue
      const t = s.age / FX.smokeLifetime,
        r = FX.smokeStartRadius + (FX.smokeEndRadius - FX.smokeStartRadius) * (1 - (1 - t) ** 2)
      m.quaternion.copy(camera.quaternion)
      m.scale.set(r * 2, r * 1.72, 1)
      const u = (m.material as ShaderMaterial).uniforms
      u.uAlpha!.value = 0.92 * (1 - t) ** 1.25
      u.uAge!.value = t
      s.age += dt
    }
  }, FRAME_PRIORITIES.EFFECTS)
  return (
    <group name="vehicle-action-fx">
      {arena &&
        state.skid.map((_, i) => (
          <mesh
            key={`skid-${i}`}
            ref={(m) => {
              skids.current[i] = m
            }}
            visible={false}
            renderOrder={2}
          >
            <planeGeometry args={[1, 1]} />
            <shaderMaterial
              vertexShader={vertexShader}
              fragmentShader={skidShader}
              uniforms={skidUniforms[i]}
              transparent
              depthWrite={false}
              side={DoubleSide}
              toneMapped={false}
              polygonOffset
              polygonOffsetFactor={-1}
              polygonOffsetUnits={-2}
            />
          </mesh>
        ))}
      {state.smoke.map((_, i) => (
        <mesh
          key={`smoke-${i}`}
          ref={(m) => {
            smoke.current[i] = m
          }}
          visible={false}
          renderOrder={4}
        >
          <planeGeometry args={[1, 1]} />
          <shaderMaterial
            vertexShader={vertexShader}
            fragmentShader={smokeShader}
            uniforms={smokeUniforms[i]}
            transparent
            depthWrite={false}
            toneMapped={false}
          />
        </mesh>
      ))}
    </group>
  )
}
