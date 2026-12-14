// Checkpoint progression and recovery are gameplay rules, separate from physical collisions.

import { DEFAULT_ANGULAR_TOLERANCE_DEG } from '@/engine/conventions'
import type { Orientation, Vector3Tuple } from '@/engine/types'
import { prepareTriggerVolumeTest, segmentCrossesTriggerVolume } from '@/maps/checkpointGeometry'
import {
  checkpointOrientationErrorDeg,
  checkpointRespawnTransform,
  spawnPointToThree,
} from '@/maps/componentTransform'
import type {
  CheckpointDefinition,
  NativeMapComponent,
  NativeMapDefinitionV1,
  TriggerVolumeComponent,
} from '@/maps/types'
import { UU_TO_SCENE } from './coordinates'

export type NativeMapRuntimeEvent =
  | {
      kind: 'checkpoint-crossed'
      checkpointId: string
      order: number
    }
  | {
      kind: 'orientation-rejected'
      checkpointId: string
      order: number
      errorDeg: number
      toleranceDeg: number
    }
  | { kind: 'fell' }
  | { kind: 'respawned' }
  | {
      kind: 'completed'
      elapsedSec: number
      withinTime: boolean | null
    }

export interface RespawnTarget {
  position: Vector3Tuple
  orientation: Orientation
}

export interface NativeMapRuntimeTickResult {
  /** Every event that happened this tick, in order (usually 0, occasionally 2 — e.g. the final checkpoint crossing also completes the course). */
  events: NativeMapRuntimeEvent[]
  /** Non-null exactly when the driver should call `engine.setCarState` to teleport the car back. */
  respawnTo: RespawnTarget | null
}

export interface NativeMapRuntimeStatus {
  checkpointsPassed: number
  /** Ring order from which a platform retry resumes (zero means the start). */
  safeCheckpointOrder: number
  /** Platform courses start the clock on the first successful ring crossing. */
  started: boolean
  totalCheckpoints: number
  elapsedSec: number
  completed: boolean
  /** Only meaningful for `completion.kind === 'all-checkpoints-within-time'`; null otherwise/until completed. */
  withinTime: boolean | null
}

export interface NativeMapRuntime {
  tick(
    carPosition: Vector3Tuple,
    carOrientation: Orientation,
    dtSec: number,
    fallDetectionEnabled?: boolean,
  ): NativeMapRuntimeTickResult
  getStatus(): NativeMapRuntimeStatus
  /** Full restart: resets progress/timer and returns the spawn transform the driver should apply. */
  restart(): RespawnTarget

  requestRespawn(): RespawnTarget
}

function findComponent(
  componentsById: ReadonlyMap<string, NativeMapComponent>,
  id: string,
): NativeMapComponent {
  const component = componentsById.get(id)
  if (!component) {
    throw new Error(
      `nativeMapRuntime: component "${id}" not found — should have been caught by validateNativeMapDefinition()`,
    )
  }
  return component
}

function asTriggerVolume(component: NativeMapComponent): TriggerVolumeComponent {
  if (component.type !== 'trigger-volume') {
    throw new Error(`nativeMapRuntime: component "${component.id}" is not a trigger-volume`)
  }
  return component
}

function orientationToleranceDeg(
  checkpoint: CheckpointDefinition,
  map: NativeMapDefinitionV1,
): number {
  return (
    checkpoint.requiredOrientation?.toleranceDeg ??
    map.settings.orientationTolerance?.defaultDeg ??
    DEFAULT_ANGULAR_TOLERANCE_DEG
  )
}

export function createNativeMapRuntime(map: NativeMapDefinitionV1): NativeMapRuntime {
  const orderedCheckpoints = [...map.checkpoints].sort((a, b) => a.order - b.order)
  const componentsById = new Map(map.components.map((component) => [component.id, component]))
  const movingIds = new Set(map.movingObjects.map((mover) => mover.componentId))
  // Lazily prepare only triggers actually visited. Map definitions are immutable for this runtime;
  // keep the uncached transform path for moving objects to avoid baking a potentially changing pose.
  const triggerTests = new Map<string, ReturnType<typeof prepareTriggerVolumeTest>>()
  function crossesTrigger(
    trigger: TriggerVolumeComponent,
    prev: Vector3Tuple,
    curr: Vector3Tuple,
  ): boolean {
    if (movingIds.has(trigger.id)) return segmentCrossesTriggerVolume(trigger, prev, curr)
    let test = triggerTests.get(trigger.id)
    if (!test) {
      test = prepareTriggerVolumeTest(trigger)
      triggerTests.set(trigger.id, test)
    }
    return test(prev, curr)
  }
  const spawnTransform = spawnPointToThree(map.spawnPoints[0]!)
  const platformRecovery = map.settings.respawn.platformRecovery === true
  const respawnSpawns = new Map(map.spawnPoints.map((spawn) => [spawn.id, spawn]))

  let checkpointsPassed = 0
  let safeCheckpointOrder = 0
  let started = !platformRecovery
  let elapsedSec = 0
  let completed = false
  let withinTime: boolean | null = null
  let prevPosition: Vector3Tuple | null = null
  let lastCheckpointTransform: RespawnTarget = spawnTransform

  function fallThresholdSceneY(): number | null {
    return map.settings.fallDetection.kind === 'z-threshold'
      ? map.settings.fallDetection.z * UU_TO_SCENE
      : null
  }

  function hazardTrigger(): TriggerVolumeComponent | null {
    return map.settings.fallDetection.kind === 'hazard-volume'
      ? asTriggerVolume(
          findComponent(componentsById, map.settings.fallDetection.triggerComponentId),
        )
      : null
  }

  function respawnTarget(): RespawnTarget {
    return map.settings.respawn.mode === 'spawn' ? spawnTransform : lastCheckpointTransform
  }

  function restart(): RespawnTarget {
    checkpointsPassed = 0
    safeCheckpointOrder = 0
    started = !platformRecovery
    elapsedSec = 0
    completed = false
    withinTime = null
    prevPosition = null
    lastCheckpointTransform = spawnTransform
    return spawnTransform
  }

  function tick(
    carPosition: Vector3Tuple,
    carOrientation: Orientation,
    dtSec: number,
    fallDetectionEnabled = true,
  ): NativeMapRuntimeTickResult {
    const events: NativeMapRuntimeEvent[] = []
    let respawnTo: RespawnTarget | null = null

    if (!completed && started) elapsedSec += dtSec

    const prev = prevPosition
    prevPosition = carPosition

    if (!completed && prev) {
      const nextCheckpoint = orderedCheckpoints[checkpointsPassed]
      if (nextCheckpoint) {
        const trigger = asTriggerVolume(
          findComponent(componentsById, nextCheckpoint.triggerComponentId),
        )
        if (crossesTrigger(trigger, prev, carPosition)) {
          const requiredOrientation = nextCheckpoint.requiredOrientation
          const orientationErrorDeg = requiredOrientation
            ? checkpointOrientationErrorDeg(trigger, carOrientation, requiredOrientation.axis)
            : null
          const toleranceDeg = requiredOrientation
            ? orientationToleranceDeg(nextCheckpoint, map)
            : null

          if (
            orientationErrorDeg !== null &&
            toleranceDeg !== null &&
            orientationErrorDeg > toleranceDeg
          ) {
            events.push({
              kind: 'orientation-rejected',
              checkpointId: nextCheckpoint.id,
              order: nextCheckpoint.order,
              errorDeg: orientationErrorDeg,
              toleranceDeg,
            })
          } else {
            checkpointsPassed += 1
            started = true
            if (platformRecovery) {
              const safeSpawn = nextCheckpoint.respawnSpawnId
                ? respawnSpawns.get(nextCheckpoint.respawnSpawnId)
                : undefined
              if (safeSpawn) {
                lastCheckpointTransform = spawnPointToThree(safeSpawn)
                safeCheckpointOrder = checkpointsPassed
              }
            } else {
              lastCheckpointTransform = checkpointRespawnTransform(
                trigger,
                map.settings.respawn.clearanceUU,
              )
              safeCheckpointOrder = checkpointsPassed
            }
            events.push({
              kind: 'checkpoint-crossed',
              checkpointId: nextCheckpoint.id,
              order: nextCheckpoint.order,
            })
            if (checkpointsPassed === orderedCheckpoints.length) {
              completed = true
              if (map.completion.kind === 'all-checkpoints-within-time') {
                withinTime = elapsedSec <= map.completion.parTimeSec
              }
              events.push({ kind: 'completed', elapsedSec, withinTime })
            }
          }
        }
      }

      if (!completed && fallDetectionEnabled) {
        const threshold = fallThresholdSceneY()
        const hazard = hazardTrigger()
        const fell =
          (threshold !== null && carPosition[1] < threshold) ||
          (hazard !== null && crossesTrigger(hazard, prev, carPosition))

        if (fell) {
          events.push({ kind: 'fell' })
          respawnTo = requestRespawn()
          events.push({ kind: 'respawned' })
          // Avoid testing a spurious crossing next tick using the pre-respawn segment.
          prevPosition = respawnTo.position
        }
      }
    }

    return { events, respawnTo }
  }

  function requestRespawn(): RespawnTarget {
    const target = respawnTarget()
    if (platformRecovery && !completed) {
      checkpointsPassed = map.settings.respawn.mode === 'spawn' ? 0 : safeCheckpointOrder
    }
    prevPosition = target.position
    return target
  }

  function getStatus(): NativeMapRuntimeStatus {
    return {
      checkpointsPassed,
      safeCheckpointOrder: map.settings.respawn.mode === 'spawn' ? 0 : safeCheckpointOrder,
      started,
      totalCheckpoints: orderedCheckpoints.length,
      elapsedSec,
      completed,
      withinTime,
    }
  }

  return { tick, getStatus, restart, requestRespawn }
}
