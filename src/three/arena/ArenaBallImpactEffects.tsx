import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import {
  Color,
  DoubleSide,
  Object3D,
  Vector3,
  type Mesh,
  type MeshBasicMaterial,
  type InstancedMesh,
} from 'three'
import { useImpactAudio } from '@/audio/useImpactAudio'
import { UU_TO_SCENE } from '@/physics/coordinates'
import { FRAME_PRIORITIES } from '../framePriorities'
import { BALL_IMPACT_FX as FX, type ArenaBallImpactTracker } from './arenaBallImpacts'
import type { BallImpactVector } from '@/physics/ballImpactTelemetry'
import type { BallRuntime } from '@/vehicle/ballRuntime'

const u = (v: number) => v * UU_TO_SCENE
const toScene = (v: BallImpactVector) => new Vector3(v[0], v[2], -v[1])
const Z = new Vector3(0, 0, 1)
interface Ring {
  age: number
  life: number
  strength: number
  car: boolean
}
interface Particle {
  age: number
  life: number
  size: number
  p: Vector3
  v: Vector3
}

/** Bounded reusable visual pools. Every contact is consumed once, even when
 * several fixed simulation ticks occur within the same render frame. */
export function ArenaBallImpactEffects({
  tracker,
  runtime,
  running = true,
}: {
  tracker: ArenaBallImpactTracker
  runtime: BallRuntime
  running?: boolean
}) {
  const audio = useImpactAudio()
  const rings = useRef<Array<Mesh | null>>([])
  const debris = useRef<InstancedMesh | null>(null)
  const state = useMemo(
    () => ({
      epoch: -1,
      nextRing: 0,
      nextParticle: 0,
      rings: Array.from({ length: FX.maxRings }, (): Ring => ({
        age: Infinity,
        life: FX.ringLifetimeSec,
        strength: 0,
        car: false,
      })),
      particles: Array.from({ length: FX.maxDebris }, (): Particle => ({
        age: Infinity,
        life: FX.debrisLifetimeSec,
        size: 0,
        p: new Vector3(),
        v: new Vector3(),
      })),
      object: new Object3D(),
      colors: ['#52643a', '#748249', '#8e8058', '#394e2e'].map((c) => new Color(c)),
    }),
    [],
  )
  useFrame((_, rawDt) => {
    const dt = Math.max(0, Math.min(rawDt, 0.1)),
      inst = debris.current
    if (state.epoch !== runtime.respawnId || !runtime.physicsReady || !running) {
      state.epoch = runtime.respawnId
      state.rings.forEach((r) => (r.age = Infinity))
      state.particles.forEach((p) => (p.age = Infinity))
      state.nextRing = 0
      state.nextParticle = 0
      audio.current?.reset()
    }
    const events = tracker.drain(runtime.respawnId)
    const sounds = tracker.drainAudio(runtime.respawnId)
    if (runtime.physicsReady && running)
      for (const e of sounds) {
        audio.current?.play(e.surface === 'car' ? 'carBall' : 'ballSurface', e.point, e.strength)
      }
    if (runtime.physicsReady && running)
      for (const e of events) {
        const id = state.nextRing++ % FX.maxRings,
          ring = state.rings[id]!,
          mesh = rings.current[id]
        const strength = Math.max(0.35, Math.min(1, e.strength / 1300))
        ring.age = 0
        ring.strength = strength
        ring.car = e.surface === 'car'
        ring.life = ring.car ? FX.carRingLifetimeSec : FX.ringLifetimeSec
        if (mesh) {
          const n = toScene(e.normal)
          // Static normal points out of world; car hit normal points INTO the ball.
          if (ring.car) n.negate()
          ;(mesh.material as MeshBasicMaterial).color.set(ring.car ? '#bfeeff' : '#f3f6f7')
          mesh.position.copy(toScene(e.point).multiplyScalar(UU_TO_SCENE)).addScaledVector(n, u(4))
          mesh.quaternion.setFromUnitVectors(Z, n)
        }
        if (e.surface === 'grass' && inst)
          for (let i = 0; i < FX.debrisCount; i++) {
            const index = state.nextParticle++ % FX.maxDebris,
              p = state.particles[index]!
            const theta = Math.random() * Math.PI * 2,
              speed = 30 + 90 * Math.random() * strength
            p.age = 0
            p.life = FX.debrisLifetimeSec * (0.75 + 0.5 * Math.random())
            p.size = u(3 + 5 * Math.random())
            p.p.copy(toScene(e.point).multiplyScalar(UU_TO_SCENE))
            p.p.y += u(5)
            p.v.set(
              u(Math.cos(theta) * speed),
              u(65 + 100 * Math.random() * strength),
              u(Math.sin(theta) * speed),
            )
            inst.setColorAt(index, state.colors[i % state.colors.length]!)
          }
      }
    for (let i = 0; i < state.rings.length; i++) {
      const r = state.rings[i]!,
        mesh = rings.current[i]
      if (!mesh) continue
      mesh.visible = r.age < r.life
      if (!mesh.visible) continue
      const t = r.age / r.life,
        start = r.car ? FX.carRingStartUU : FX.ringStartUU,
        end = r.car ? FX.carRingEndUU : FX.ringEndUU
      const size = u(start + (end - start) * (1 - (1 - t) ** 2) * (0.65 + 0.35 * r.strength))
      mesh.scale.setScalar(size)
      ;(mesh.material as MeshBasicMaterial).opacity =
        (r.car ? FX.carRingOpacity : FX.ringOpacity) * (0.55 + 0.45 * r.strength) * (1 - t) ** 2
      r.age += dt
    }
    if (inst) {
      for (let i = 0; i < state.particles.length; i++) {
        const p = state.particles[i]!,
          o = state.object
        if (p.age < p.life) {
          o.position.copy(p.p)
          o.scale.setScalar(p.size * Math.max(0, 1 - p.age / p.life))
          o.rotation.set(p.age * 8 + i, p.age * 12 + i, 0)
          p.p.addScaledVector(p.v, dt)
          p.v.y -= u(420) * dt
          p.age += dt
          if (p.p.y < 0) p.age = Infinity
        } else {
          o.position.set(0, 0, 0)
          o.scale.setScalar(0)
        }
        o.updateMatrix()
        inst.setMatrixAt(i, o.matrix)
      }
      inst.instanceMatrix.needsUpdate = true
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true
    }
  }, FRAME_PRIORITIES.EFFECTS)
  return (
    <group name="arena-ball-impact-fx">
      {Array.from({ length: FX.maxRings }, (_, i) => (
        <mesh
          key={i}
          ref={(m) => {
            rings.current[i] = m
          }}
          visible={false}
          renderOrder={4}
        >
          <ringGeometry args={[0.83, 1, 32]} />
          <meshBasicMaterial
            color="#f3f6f7"
            transparent
            opacity={0}
            depthWrite={false}
            side={DoubleSide}
            toneMapped={false}
            polygonOffset
            polygonOffsetFactor={-1}
            polygonOffsetUnits={-2}
          />
        </mesh>
      ))}
      <instancedMesh ref={debris} args={[undefined, undefined, FX.maxDebris]} frustumCulled={false}>
        <boxGeometry args={[1, 0.65, 0.75]} />
        <meshBasicMaterial color="#ffffff" toneMapped={false} />
      </instancedMesh>
    </group>
  )
}
