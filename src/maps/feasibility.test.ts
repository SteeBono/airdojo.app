import { describe, expect, it } from 'vitest'
import type { NativeMapDefinitionV1 } from './types'
import { checkCourseFeasibility } from './feasibility'

const BASE_SETTINGS = {
  gravity: { z: -650 },
  boost: { unlimited: true },
  respawn: {
    mode: 'last-checkpoint' as const,
    clearanceUU: 30,
  },
  fallDetection: {
    kind: 'z-threshold' as const,
    z: -2000,
  },
}

function identityYawTrigger(id: string, x: number): NativeMapDefinitionV1['components'][number] {
  return {
    id,
    type: 'trigger-volume',
    shape: 'gate',
    halfExtents: [10, 300, 300],
    transform: {
      position: [x, 0, 300],
      rotation: [0, 0, 0, 1],
    },
  }
}

/** A trigger rotated `yawDeg` about world-up (RS's own +Z axis). */
function yawedTrigger(
  id: string,
  position: [number, number, number],
  yawDeg: number,
): NativeMapDefinitionV1['components'][number] {
  const half = (yawDeg * Math.PI) / 360
  const sin = Math.sin(half)
  const cos = Math.cos(half)
  return {
    id,
    type: 'trigger-volume',
    shape: 'gate',
    halfExtents: [10, 300, 300],
    transform: { position, rotation: [0, 0, sin, cos] },
  }
}

function buildMap(
  components: NativeMapDefinitionV1['components'],
  checkpoints: NativeMapDefinitionV1['checkpoints'],
): NativeMapDefinitionV1 {
  return {
    schemaVersion: 1,
    metadata: {
      id: 'feasibility-test',
      name: 'Feasibility test',
      createdAt: '2026-11-30T00:00:00.000Z',
    },
    settings: BASE_SETTINGS,
    spawnPoints: [
      {
        id: 'spawn-1',
        position: [0, 0, 300],
        yawDeg: 0,
      },
    ],
    components,
    checkpoints,
    movingObjects: [],
    completion: { kind: 'all-checkpoints' },
  }
}

describe('checkCourseFeasibility', () => {
  it('accepts a straight, generously-spaced course with no required turn', () => {
    const map = buildMap(
      [identityYawTrigger('trigger-1', 0), identityYawTrigger('trigger-2', 5000)],
      [
        {
          id: 'cp-1',
          order: 1,
          triggerComponentId: 'trigger-1',
        },
        {
          id: 'cp-2',
          order: 2,
          triggerComponentId: 'trigger-2',
        },
      ],
    )

    const result = checkCourseFeasibility(map)

    expect(result.feasible).toBe(true)
    expect(result.issues).toEqual([])
  })

  it('rejects a near-180° reversal packed into a tiny distance (physically impossible even at max speed/turn-rate)', () => {
    const map = buildMap(
      [identityYawTrigger('trigger-1', 0), yawedTrigger('trigger-2', [10, 0, 300], 170)],
      [
        {
          id: 'cp-1',
          order: 1,
          triggerComponentId: 'trigger-1',
        },
        {
          id: 'cp-2',
          order: 2,
          triggerComponentId: 'trigger-2',
        },
      ],
    )

    const result = checkCourseFeasibility(map)

    expect(result.feasible).toBe(false)
    expect(result.issues).toHaveLength(1)
    expect(result.issues[0]).toMatchObject({ checkpointOrderA: 1, checkpointOrderB: 2 })
    expect(result.issues[0]!.requiredTurnDeg).toBeGreaterThan(
      result.issues[0]!.maxAchievableTurnDeg,
    )
  })

  it('reports one issue per infeasible consecutive pair, not just the first', () => {
    const map = buildMap(
      [
        identityYawTrigger('trigger-1', 0),
        yawedTrigger('trigger-2', [10, 0, 300], 170),
        yawedTrigger('trigger-3', [20, 0, 300], 0), // back to straight — this leg (2->3) is the mirror of leg 1->2, also infeasible
      ],
      [
        {
          id: 'cp-1',
          order: 1,
          triggerComponentId: 'trigger-1',
        },
        {
          id: 'cp-2',
          order: 2,
          triggerComponentId: 'trigger-2',
        },
        {
          id: 'cp-3',
          order: 3,
          triggerComponentId: 'trigger-3',
        },
      ],
    )

    const result = checkCourseFeasibility(map)

    expect(result.feasible).toBe(false)
    expect(result.issues.map((i) => [i.checkpointOrderA, i.checkpointOrderB])).toEqual([
      [1, 2],
      [2, 3],
    ])
  })
})
