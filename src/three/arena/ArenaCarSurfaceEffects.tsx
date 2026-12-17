import { useEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { DoubleSide, Vector3, type Mesh, type MeshBasicMaterial } from 'three'
import type { PhysicsWorldHandle } from '@/vehicle/PhysicsWorld'
import { useImpactAudio } from '@/audio/useImpactAudio'
import { UU_TO_SCENE } from '@/physics/coordinates'
import { FRAME_PRIORITIES } from '../framePriorities'
import {
  CAR_SURFACE_FX as FX,
  CarSurfaceImpactTracker,
  isFlatFloorImpact,
} from './carSurfaceImpacts'
const normalAxis = new Vector3(0, 0, 1)
export function ArenaCarSurfaceEffects({
  world,
  running,
}: {
  world: PhysicsWorldHandle
  running: boolean
}) {
  const audio = useImpactAudio()
  // A new native world must start with an empty impact tracker.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const tracker = useMemo(() => new CarSurfaceImpactTracker(true), [world.generation]),
    meshes = useRef<Array<Mesh | null>>([])
  const pool = useMemo(
    () => ({
      cursor: 0,
      normal: new Vector3(),
      rings: Array.from({ length: FX.capacity }, () => ({ age: Infinity, strength: 0 })),
    }),
    // Reset the effect pool together with its tracker.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tracker],
  )
  useEffect(() => {
    if (!running || !world.isReady) return
    world.setCarSurfaceImpactObserver?.((events) => tracker.sample(events))
    return () => {
      world.setCarSurfaceImpactObserver?.(null)
      tracker.reset()
    }
  }, [world, world.generation, world.isReady, running, tracker])
  useFrame((_, rawDt) => {
    const dt = Math.max(0, Math.min(0.1, rawDt))
    if (!running || !world.isReady) {
      audio.current?.reset()
      tracker.reset()
      pool.rings.forEach((r) => (r.age = Infinity))
      pool.cursor = 0
    }
    for (const e of tracker.drain()) {
      audio.current?.play('carSurface', e.point, Math.max(e.approachSpeedUU, e.normalDeltaSpeedUU))
      if (isFlatFloorImpact(e)) continue // Audio only for an actual chassis/floor collision.
      const i = pool.cursor++ % FX.capacity,
        m = meshes.current[i]
      if (!m) continue
      const strength = Math.max(
        0.35,
        Math.min(1, Math.max(e.approachSpeedUU, e.normalDeltaSpeedUU) / 1300),
      )
      pool.rings[i] = { age: 0, strength }
      const n = pool.normal.set(e.normal[0], e.normal[2], -e.normal[1]).normalize()
      m.position
        .set(e.point[0], e.point[2], -e.point[1])
        .multiplyScalar(UU_TO_SCENE)
        .addScaledVector(n, 4 * UU_TO_SCENE)
      m.quaternion.setFromUnitVectors(normalAxis, n)
    }
    for (let i = 0; i < pool.rings.length; i++) {
      const r = pool.rings[i]!,
        m = meshes.current[i]
      if (!m) continue
      m.visible = r.age < FX.lifetime
      if (!m.visible) continue
      const t = r.age / FX.lifetime,
        size =
          FX.startRadiusUU +
          (FX.endRadiusUU - FX.startRadiusUU) * (1 - (1 - t) ** 2) * (0.65 + 0.35 * r.strength)
      m.scale.setScalar(size * UU_TO_SCENE)
      ;(m.material as MeshBasicMaterial).opacity =
        FX.opacity * (0.55 + 0.45 * r.strength) * (1 - t) ** 2
      r.age += dt
    }
  }, FRAME_PRIORITIES.EFFECTS)
  return (
    <group name="arena-car-surface-fx">
      {pool.rings.map((_, i) => (
        <mesh
          key={i}
          ref={(m) => {
            meshes.current[i] = m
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
    </group>
  )
}
