import { Suspense, useEffect, useMemo, useRef, type RefObject } from 'react'
import type { Group } from 'three'
import { useSettingsStore } from '@/state/settingsStore'
import { BallSpeedTrailEffect } from '@/three/effects/BallSpeedTrailEffect'
import { BallModel } from '@/three/BallModel'
import { createBallRuntime, type BallRuntime } from './ballRuntime'
import type { PhysicsWorldHandle } from './PhysicsWorld'
import { BallModelGltf } from '@/three/BallModelGltf'
import { BallGroundIndicator } from '@/three/BallGroundIndicator'
import { ArenaBallImpactEffects } from '@/three/arena/ArenaBallImpactEffects'
import { ArenaBallImpactTracker } from '@/three/arena/arenaBallImpacts'

export interface PhysicsBallProps {
  onCarContact?: () => void
  onTick?: (ball: import('@/physics/engine').BallTelemetry, respawnId: number) => void
  world: PhysicsWorldHandle
  ballRef?: RefObject<Group | null>
  runtimeRef?: RefObject<BallRuntime>
  /** Only ArenaScene has the projection shader and arena collision geometry. */
  arenaVisualEffects?: boolean
  running?: boolean
  /** Throttled to `hudUpdateIntervalMs` (~8Hz default), matching `PhysicsVehicle`'s identical
   *  convention — NOT called every render frame. Force-published immediately on a respawnId change. */
  onFrame?: (
    runtime: import('./ballRuntime').BallRuntime,
    telemetry: import('@/physics/engine').BallTelemetry | null,
  ) => void
  hudUpdateIntervalMs?: number
}

export function PhysicsBall({
  world,
  ballRef,
  onCarContact,
  onTick,
  onFrame,
  hudUpdateIntervalMs,
  arenaVisualEffects = false,
  running = true,
  runtimeRef: externalRuntimeRef,
}: PhysicsBallProps) {
  const ultraLight = useSettingsStore((s) => s.videoSettings.ultraLight)
  const ownGroupRef = useRef<Group | null>(null)
  const groupRef = ballRef ?? ownGroupRef
  const ownRuntimeRef = useRef(createBallRuntime())
  const runtimeRef = externalRuntimeRef ?? ownRuntimeRef
  const tracker = useMemo(
    () => (arenaVisualEffects ? new ArenaBallImpactTracker() : null),
    // Do not carry impact history into a new native world.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [arenaVisualEffects, world.generation],
  )

  // Refreshed every render (not every frame) — the single world-owned `PhysicsWorldDriver` is what
  // actually advances the simulation and calls into this via `PhysicsWorldController.tickFrame()`'s
  // own internal ball capture/synchronize passes; this just keeps the options those passes read up
  // to date with the latest props, the same "always read the latest" pattern `PhysicsVehicle` uses.
  useEffect(() => {
    world.setBallFrameOptions({
      onTick,
      groupRef,
      runtime: runtimeRef.current,
      onFrame,
      hudUpdateIntervalMs,
      ...(tracker || onCarContact
        ? {
            onBallImpacts: (
              impacts: import('@/physics/ballImpactTelemetry').NativeBallImpact[],
              respawnId: number,
            ) => {
              tracker?.sample(impacts, respawnId)
              if (onCarContact && impacts.some((hit) => hit.nativeCarId !== undefined))
                onCarContact()
            },
          }
        : {}),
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

      {!arenaVisualEffects && <BallGroundIndicator ballRef={groupRef} radius={radius} />}
      {tracker && (
        <ArenaBallImpactEffects
          key={world.generation}
          tracker={tracker}
          runtime={runtimeRef.current}
          running={running}
        />
      )}
      {arenaVisualEffects && !ultraLight && (
        <BallSpeedTrailEffect
          key={`trail:${world.generation}`}
          ballRef={groupRef}
          runtime={runtimeRef.current}
          radius={radius}
          running={running}
        />
      )}
    </>
  )
}
