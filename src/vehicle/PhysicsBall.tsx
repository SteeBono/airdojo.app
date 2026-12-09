import { Suspense, useEffect, useRef, type RefObject } from 'react'
import type { Group } from 'three'
import { BallModel } from '@/three/BallModel'
import { createBallRuntime } from './ballRuntime'
import type { PhysicsWorldHandle } from './PhysicsWorld'
import { BallModelGltf } from '@/three/BallModelGltf'
import { BallGroundIndicator } from '@/three/BallGroundIndicator'

export interface PhysicsBallProps {
  world: PhysicsWorldHandle
  ballRef?: RefObject<Group | null>
  /** Throttled to `hudUpdateIntervalMs` (~8Hz default), matching `PhysicsVehicle`'s identical
   *  convention — NOT called every render frame. Force-published immediately on a respawnId change. */
  onFrame?: (
    runtime: import('./ballRuntime').BallRuntime,
    telemetry: import('@/physics/engine').BallTelemetry | null,
  ) => void
  hudUpdateIntervalMs?: number
}

export function PhysicsBall({ world, ballRef, onFrame, hudUpdateIntervalMs }: PhysicsBallProps) {
  const ownGroupRef = useRef<Group | null>(null)
  const groupRef = ballRef ?? ownGroupRef
  const runtimeRef = useRef(createBallRuntime())

  // Refreshed every render (not every frame) — the single world-owned `PhysicsWorldDriver` is what
  // actually advances the simulation and calls into this via `PhysicsWorldController.tickFrame()`'s
  // own internal ball capture/synchronize passes; this just keeps the options those passes read up
  // to date with the latest props, the same "always read the latest" pattern `PhysicsVehicle` uses.
  useEffect(() => {
    world.setBallFrameOptions({
      groupRef,
      runtime: runtimeRef.current,
      onFrame,
      hudUpdateIntervalMs,
    })
    return () => world.setBallFrameOptions(null)
  })

  if (!world.isBallEnabled) return null

  const radius = world.getBallRadius()

  if (radius <= 0) return null

  return (
    <>
      <group ref={groupRef}>
        <Suspense fallback={<BallModel radius={radius} />}>
          <BallModelGltf radius={radius} />
        </Suspense>
      </group>

      <BallGroundIndicator
        ballRef={groupRef}
        radius={radius}
      />
    </>
  )
}
