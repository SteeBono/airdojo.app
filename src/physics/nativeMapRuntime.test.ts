import { Quaternion, Vector3 } from 'three'
import { describe, expect, it } from 'vitest'
import { validateNativeMapDefinition } from '@/maps/schema'
import { nativeTransformToThree } from '@/maps/componentTransform'
import type { NativeMapDefinitionV1, Vec3 } from '@/maps/types'
import { fromQuaternion, IDENTITY_ORIENTATION } from '@/engine/orientation'
import type { Orientation, Vector3Tuple } from '@/engine/types'
import { createNativeMapRuntime } from './nativeMapRuntime'

/** Converts an RS-space (uu) point into the scene-space Vector3Tuple `tick()` expects — reuses the
 * real, tested conversion rather than hand-computing expected scene coordinates. */
function uuToScenePos(pos: Vec3): Vector3Tuple {
  return nativeTransformToThree({ position: pos, rotation: [0, 0, 0, 1] }).position
}

function upsideDownOrientation(): Orientation {
  const q = new Quaternion().setFromAxisAngle(new Vector3(0, 0, -1), Math.PI)
  return fromQuaternion(q)
}

const BASE_SETTINGS = {
  gravity: { z: -650 },
  boost: { unlimited: true },
  respawn: {
    mode: 'last-checkpoint' as const,
    clearanceUU: 30,
  },
  fallDetection: {
    kind: 'z-threshold' as const,
    z: -500,
  },
}

/** Two gate checkpoints along the car's RS+X path at x=500 and x=1000 (thin along forward=X). */
function buildTestMap(
  overrides: Partial<NativeMapDefinitionV1['settings']> = {},
  checkpointOverrides: Partial<NativeMapDefinitionV1['checkpoints'][number]> = {},
): NativeMapDefinitionV1 {
  const map = {
    schemaVersion: 1,
    metadata: {
      id: 'mn4-test-map',
      name: 'runtime test map',
      createdAt: '2026-11-29T00:00:00.000Z',
    },
    settings: { ...BASE_SETTINGS, ...overrides },
    spawnPoints: [
      {
        id: 'spawn-1',
        position: [0, 0, 100],
        yawDeg: 0,
      },
    ],
    components: [
      {
        id: 'trigger-1',
        type: 'trigger-volume',
        shape: 'gate',
        halfExtents: [10, 300, 300],
        transform: {
          position: [500, 0, 100],
          rotation: [0, 0, 0, 1],
        },
      },
      {
        id: 'trigger-2',
        type: 'trigger-volume',
        shape: 'gate',
        halfExtents: [10, 300, 300],
        transform: {
          position: [1000, 0, 100],
          rotation: [0, 0, 0, 1],
        },
      },
    ],
    checkpoints: [
      {
        id: 'cp-1',
        order: 1,
        triggerComponentId: 'trigger-1',
        ...checkpointOverrides,
      },
      {
        id: 'cp-2',
        order: 2,
        triggerComponentId: 'trigger-2',
      },
    ],
    movingObjects: [],
    completion: { kind: 'all-checkpoints' },
  }
  return validateNativeMapDefinition(map)
}

describe('createNativeMapRuntime', () => {
  it('crosses checkpoints in order and completes', () => {
    const runtime = createNativeMapRuntime(buildTestMap())

    runtime.tick(uuToScenePos([0, 0, 100]), IDENTITY_ORIENTATION, 1 / 120) // establish baseline (no prior position yet)
    const crossFirst = runtime.tick(uuToScenePos([520, 0, 100]), IDENTITY_ORIENTATION, 1 / 120)
    expect(crossFirst.events).toContainEqual({
      kind: 'checkpoint-crossed',
      checkpointId: 'cp-1',
      order: 1,
    })
    expect(runtime.getStatus().checkpointsPassed).toBe(1)
    expect(runtime.getStatus().completed).toBe(false)

    runtime.tick(uuToScenePos([700, 0, 100]), IDENTITY_ORIENTATION, 1 / 120)
    const crossSecond = runtime.tick(uuToScenePos([1020, 0, 100]), IDENTITY_ORIENTATION, 1 / 120)
    expect(crossSecond.events).toContainEqual({
      kind: 'checkpoint-crossed',
      checkpointId: 'cp-2',
      order: 2,
    })
    expect(crossSecond.events).toContainEqual({
      kind: 'completed',
      elapsedSec: expect.any(Number),
      withinTime: null,
    })
    expect(runtime.getStatus().completed).toBe(true)
    expect(runtime.getStatus().checkpointsPassed).toBe(2)
  })

  it('ignores the second checkpoint entirely until the first has been crossed (strict order)', () => {
    const runtime = createNativeMapRuntime(buildTestMap())

    runtime.tick(uuToScenePos([700, 0, 100]), IDENTITY_ORIENTATION, 1 / 120) // spawn between the two gates
    const result = runtime.tick(uuToScenePos([1020, 0, 100]), IDENTITY_ORIENTATION, 1 / 120) // crosses trigger-2's plane only

    expect(result.events).toEqual([])
    expect(runtime.getStatus().checkpointsPassed).toBe(0)
  })

  it('respawns at the spawn point on fall before any checkpoint is crossed', () => {
    const runtime = createNativeMapRuntime(buildTestMap())
    const spawnTransform = runtime.restart()

    runtime.tick(uuToScenePos([0, 0, 100]), IDENTITY_ORIENTATION, 1 / 120)
    const fellTick = runtime.tick(uuToScenePos([0, 0, -1000]), IDENTITY_ORIENTATION, 1 / 120)

    expect(fellTick.events).toContainEqual({ kind: 'fell' })
    expect(fellTick.events).toContainEqual({ kind: 'respawned' })
    expect(fellTick.respawnTo).not.toBeNull()
    expect(fellTick.respawnTo!.position).toEqual(spawnTransform.position)
  })

  it('respawns at the last crossed checkpoint (not the original spawn) after falling', () => {
    const runtime = createNativeMapRuntime(buildTestMap())

    runtime.tick(uuToScenePos([0, 0, 100]), IDENTITY_ORIENTATION, 1 / 120)
    runtime.tick(uuToScenePos([520, 0, 100]), IDENTITY_ORIENTATION, 1 / 120) // crosses checkpoint 1
    const fellTick = runtime.tick(uuToScenePos([520, 0, -1000]), IDENTITY_ORIENTATION, 1 / 120)

    expect(fellTick.respawnTo).not.toBeNull()
    // Respawn should be near trigger-1's position (x=500uu), not the spawn point (x=0uu).
    const trigger1Scene = uuToScenePos([500, 0, 100])
    expect(fellTick.respawnTo!.position[0]).toBeCloseTo(trigger1Scene[0], 2)
  })

  it('restart() resets progress/timer and returns the spawn transform', () => {
    const runtime = createNativeMapRuntime(buildTestMap())
    runtime.tick(uuToScenePos([0, 0, 100]), IDENTITY_ORIENTATION, 1 / 120)
    runtime.tick(uuToScenePos([520, 0, 100]), IDENTITY_ORIENTATION, 1 / 120)
    expect(runtime.getStatus().checkpointsPassed).toBe(1)

    const spawnTransform = runtime.restart()

    const status = runtime.getStatus()
    expect(status.checkpointsPassed).toBe(0)
    expect(status.elapsedSec).toBe(0)
    expect(status.completed).toBe(false)
    expect(spawnTransform.position).toEqual(uuToScenePos([0, 0, 100]))
  })

  it('requestRespawn() teleports to the last checkpoint without resetting progress/timer', () => {
    const runtime = createNativeMapRuntime(buildTestMap())

    runtime.tick(uuToScenePos([0, 0, 100]), IDENTITY_ORIENTATION, 1 / 120)
    runtime.tick(uuToScenePos([520, 0, 100]), IDENTITY_ORIENTATION, 1 / 120) // crosses checkpoint 1
    runtime.tick(uuToScenePos([700, 0, 100]), IDENTITY_ORIENTATION, 10) // elapsedSec advances

    const beforeStatus = runtime.getStatus()
    const target = runtime.requestRespawn()
    const trigger1Scene = uuToScenePos([500, 0, 100])

    expect(target.position[0]).toBeCloseTo(trigger1Scene[0], 2)
    expect(runtime.getStatus().checkpointsPassed).toBe(beforeStatus.checkpointsPassed)
    expect(runtime.getStatus().elapsedSec).toBe(beforeStatus.elapsedSec)
    expect(runtime.getStatus().completed).toBe(false)
  })

  it('requestRespawn() before any checkpoint is crossed returns the spawn point', () => {
    const runtime = createNativeMapRuntime(buildTestMap())
    const spawnTransform = runtime.restart()

    const target = runtime.requestRespawn()

    expect(target.position).toEqual(spawnTransform.position)
  })

  it('does not auto-respawn on fall when fallDetectionEnabled is false', () => {
    const runtime = createNativeMapRuntime(buildTestMap())

    runtime.tick(uuToScenePos([0, 0, 100]), IDENTITY_ORIENTATION, 1 / 120, false)
    const fellTick = runtime.tick(uuToScenePos([0, 0, -1000]), IDENTITY_ORIENTATION, 1 / 120, false)

    expect(fellTick.events).toEqual([])
    expect(fellTick.respawnTo).toBeNull()
  })

  it('tracks withinTime for the all-checkpoints-within-time completion kind', () => {
    const map = buildTestMap()
    const timedMap: NativeMapDefinitionV1 = {
      ...map,
      completion: {
        kind: 'all-checkpoints-within-time',
        parTimeSec: 1,
      },
    }
    const runtime = createNativeMapRuntime(timedMap)

    runtime.tick(uuToScenePos([0, 0, 100]), IDENTITY_ORIENTATION, 0.5)
    runtime.tick(uuToScenePos([520, 0, 100]), IDENTITY_ORIENTATION, 0.5) // crosses checkpoint 1 at elapsedSec=1
    const result = runtime.tick(uuToScenePos([1020, 0, 100]), IDENTITY_ORIENTATION, 10) // crosses checkpoint 2 well past parTimeSec

    const completedEvent = result.events.find((e) => e.kind === 'completed')
    expect(completedEvent).toMatchObject({ kind: 'completed', withinTime: false })
  })

  describe('required-orientation checkpoints', () => {
    it('rejects a geometrically-correct crossing when the car is upside-down, without advancing progress', () => {
      const runtime = createNativeMapRuntime(
        buildTestMap({}, { requiredOrientation: { axis: 'up', toleranceDeg: 10 } }),
      )

      runtime.tick(uuToScenePos([0, 0, 100]), upsideDownOrientation(), 1 / 120)
      const result = runtime.tick(uuToScenePos([520, 0, 100]), upsideDownOrientation(), 1 / 120)

      expect(result.events).toContainEqual({
        kind: 'orientation-rejected',
        checkpointId: 'cp-1',
        order: 1,
        errorDeg: expect.any(Number),
        toleranceDeg: 10,
      })
      expect(result.events).not.toContainEqual(
        expect.objectContaining({ kind: 'checkpoint-crossed' }),
      )
      expect(runtime.getStatus().checkpointsPassed).toBe(0)
    })

    it('lets the player re-cross correctly oriented after an orientation-rejected crossing', () => {
      const runtime = createNativeMapRuntime(
        buildTestMap({}, { requiredOrientation: { axis: 'up', toleranceDeg: 10 } }),
      )

      runtime.tick(uuToScenePos([0, 0, 100]), upsideDownOrientation(), 1 / 120)
      runtime.tick(uuToScenePos([520, 0, 100]), upsideDownOrientation(), 1 / 120) // rejected
      // Back away from the gate — still upside-down, so this backward replay of the same plane
      // crossing (gate detection is direction-agnostic, like real swept-trigger checks) is ALSO
      // rejected, not silently counted as the real crossing a tick early.
      runtime.tick(uuToScenePos([480, 0, 100]), upsideDownOrientation(), 1 / 120)
      const result = runtime.tick(uuToScenePos([520, 0, 100]), IDENTITY_ORIENTATION, 1 / 120)

      expect(result.events).toContainEqual({
        kind: 'checkpoint-crossed',
        checkpointId: 'cp-1',
        order: 1,
      })
      expect(runtime.getStatus().checkpointsPassed).toBe(1)
    })

    it('counts a correctly-oriented crossing normally', () => {
      const runtime = createNativeMapRuntime(
        buildTestMap({}, { requiredOrientation: { axis: 'up', toleranceDeg: 10 } }),
      )

      runtime.tick(uuToScenePos([0, 0, 100]), IDENTITY_ORIENTATION, 1 / 120)
      const result = runtime.tick(uuToScenePos([520, 0, 100]), IDENTITY_ORIENTATION, 1 / 120)

      expect(result.events).toContainEqual({
        kind: 'checkpoint-crossed',
        checkpointId: 'cp-1',
        order: 1,
      })
      expect(runtime.getStatus().checkpointsPassed).toBe(1)
    })

    it('falls back to settings.orientationTolerance.defaultDeg when toleranceDeg is omitted', () => {
      const runtime = createNativeMapRuntime(
        buildTestMap(
          { orientationTolerance: { defaultDeg: 200 } }, // generous enough that upside-down still passes
          { requiredOrientation: { axis: 'up' } },
        ),
      )

      runtime.tick(uuToScenePos([0, 0, 100]), upsideDownOrientation(), 1 / 120)
      const result = runtime.tick(uuToScenePos([520, 0, 100]), upsideDownOrientation(), 1 / 120)

      expect(result.events).toContainEqual({
        kind: 'checkpoint-crossed',
        checkpointId: 'cp-1',
        order: 1,
      })
    })
  })
})

describe('platform recovery runtime', () => {
  function platformMap(): NativeMapDefinitionV1 {
    const base = buildTestMap()
    return validateNativeMapDefinition({
      ...base,
      settings: {
        ...base.settings,
        respawn: {
          ...base.settings.respawn,
          platformRecovery: true,
        },
      },
      spawnPoints: [
        {
          id: 'spawn-1',
          position: [0, 0, 720],
          yawDeg: 0,
          platformComponentId: 'start-platform',
        },
        {
          id: 'safe-1',
          position: [500, 300, 720],
          yawDeg: 0,
          platformComponentId: 'safe-platform',
        },
      ],
      components: [
        ...base.components,
        {
          id: 'trigger-3',
          type: 'trigger-volume',
          shape: 'gate',
          halfExtents: [10, 300, 300],
          transform: {
            position: [1500, 0, 100],
            rotation: [0, 0, 0, 1],
          },
        },
        {
          id: 'start-platform',
          type: 'platform',
          halfExtents: [200, 200, 50],
          transform: {
            position: [0, 0, 650],
            rotation: [0, 0, 0, 1],
          },
        },
        {
          id: 'safe-platform',
          type: 'platform',
          halfExtents: [200, 200, 50],
          transform: {
            position: [500, 300, 650],
            rotation: [0, 0, 0, 1],
          },
        },
      ],
      checkpoints: [
        { ...base.checkpoints[0]!, respawnSpawnId: 'safe-1' },
        base.checkpoints[1]!,
        {
          id: 'cp-3',
          order: 3,
          triggerComponentId: 'trigger-3',
        },
      ],
    })
  }

  it('keeps the timer at zero until the first ring, then rolls back to the last safe platform on retry', () => {
    const runtime = createNativeMapRuntime(platformMap())
    runtime.tick(uuToScenePos([0, 0, 720]), IDENTITY_ORIENTATION, 5, false)
    expect(runtime.getStatus().started).toBe(false)
    expect(runtime.getStatus().elapsedSec).toBe(0)
    runtime.tick(uuToScenePos([0, 0, 100]), IDENTITY_ORIENTATION, 3, false)
    runtime.tick(uuToScenePos([520, 0, 100]), IDENTITY_ORIENTATION, 1, false)
    expect(runtime.getStatus().started).toBe(true)
    expect(runtime.getStatus().elapsedSec).toBe(0)
    expect(runtime.getStatus().safeCheckpointOrder).toBe(1)
    runtime.tick(uuToScenePos([1020, 0, 100]), IDENTITY_ORIENTATION, 4, false)
    expect(runtime.getStatus().checkpointsPassed).toBe(2)
    const before = runtime.getStatus().elapsedSec
    expect(runtime.requestRespawn().position).toEqual(uuToScenePos([500, 300, 720]))
    expect(runtime.getStatus().checkpointsPassed).toBe(1)
    expect(runtime.getStatus().elapsedSec).toBe(before)
    expect(runtime.getStatus().started).toBe(true)
    // Teleporting back does not cross the intervening ring. It must be flown again.
    runtime.tick(uuToScenePos([500, 300, 720]), IDENTITY_ORIENTATION, 0.1, false)
    expect(runtime.getStatus().checkpointsPassed).toBe(1)
    runtime.restart()
    expect(runtime.getStatus().started).toBe(false)
    expect(runtime.getStatus().elapsedSec).toBe(0)
    expect(runtime.getStatus().safeCheckpointOrder).toBe(0)
  })

  it('rejects a recovery checkpoint linked to a missing spawn', () => {
    const map = platformMap()
    expect(() =>
      validateNativeMapDefinition({
        ...map,
        checkpoints: map.checkpoints.map((cp, i) =>
          i === 0 ? { ...cp, respawnSpawnId: 'missing' } : cp,
        ),
      }),
    ).toThrow(/respawnSpawnId/)
  })
})
