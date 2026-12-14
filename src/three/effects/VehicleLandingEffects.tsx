import { useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, Object3D, Vector3, type InstancedMesh } from 'three'
import type { VehicleRuntime } from '@/vehicle/vehicleRuntime'
import { UU_TO_SCENE } from '@/physics/coordinates'
import { classifyImpact } from '../arena/arenaBallImpacts'
import { FRAME_PRIORITIES } from '../framePriorities'
import { VEHICLE_FX as FX, type WheelLandingTracker } from './vehicleFxState'
export function VehicleLandingEffects({
  tracker,
  runtime,
  running,
}: {
  tracker: WheelLandingTracker
  runtime: VehicleRuntime
  running: boolean
}) {
  const mesh = useRef<InstancedMesh>(null)
  const pool = useMemo(
    () => ({
      epoch: -1,
      cursor: 0,
      o: new Object3D(),
      colors: ['#52643a', '#748249', '#8e8058', '#394e2e'].map((c) => new Color(c)),
      particles: Array.from({ length: FX.landingCapacity }, () => ({
        age: Infinity,
        life: 0.3,
        size: 0,
        p: new Vector3(),
        v: new Vector3(),
      })),
    }),
    [],
  )
  useFrame((_, rawDt) => {
    const inst = mesh.current
    if (!inst) return
    const dt = Math.max(0, Math.min(0.05, rawDt))
    if (pool.epoch !== runtime.respawnId || !runtime.physicsReady || !running) {
      pool.epoch = runtime.respawnId
      pool.particles.forEach((p) => (p.age = Infinity))
      pool.cursor = 0
      if (!running || !runtime.physicsReady) tracker.reset(runtime.respawnId)
    }
    const events = tracker.drain(runtime.respawnId)
    if (running && runtime.physicsReady)
      for (const e of events) {
        const [x, , z] = e.position
        if (classifyImpact([x / UU_TO_SCENE, -z / UU_TO_SCENE, 0], [0, 0, 1]) !== 'grass') continue
        for (let i = 0; i < FX.landingParticlesPerWheel; i++) {
          const id = pool.cursor++ % FX.landingCapacity,
            p = pool.particles[id]!,
            a = Math.random() * Math.PI * 2,
            s = 0.5 + Math.random() * 1.7 * e.strength
          p.age = 0
          p.life = 0.23 + Math.random() * 0.15
          p.size = 0.045 + Math.random() * 0.08
          p.p.set(x, 0.035, z)
          p.v.set(Math.cos(a) * s, 1 + Math.random() * 2.2 * e.strength, Math.sin(a) * s)
          inst.setColorAt(id, pool.colors[i % pool.colors.length]!)
        }
      }
    for (let i = 0; i < pool.particles.length; i++) {
      const p = pool.particles[i]!,
        o = pool.o
      if (p.age < p.life) {
        o.position.copy(p.p)
        o.scale.setScalar(p.size * (1 - p.age / p.life))
        o.rotation.set(i + p.age * 7, p.age * 11 + i, 0)
        p.p.addScaledVector(p.v, dt)
        p.v.y -= 9 * dt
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
  }, FRAME_PRIORITIES.EFFECTS)
  return (
    <instancedMesh
      ref={mesh}
      args={[undefined, undefined, FX.landingCapacity]}
      frustumCulled={false}
      name="wheel-landing-turf"
    >
      <boxGeometry args={[1, 0.65, 0.75]} />
      <meshBasicMaterial color="#ffffff" toneMapped={false} />
    </instancedMesh>
  )
}
