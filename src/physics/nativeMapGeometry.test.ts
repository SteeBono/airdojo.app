// @vitest-environment node
//
// Loads the real Emscripten/Embind WASM module — breaks under jsdom's fake origin, same root cause
// as src/physics/nativeGeometryBridge.test.ts / freeFall.goldenFixture.test.ts.

import { describe, expect, it } from 'vitest'
import { validateNativeMapDefinition } from '@/maps/schema'
import type { NativeMapDefinitionV1 } from '@/maps/types'
import { createPhysicsWorld } from './rocketSimBridge'
import { registerNativeMapGeometry } from './nativeMapGeometry'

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

function buildTestMap(): NativeMapDefinitionV1 {
  const map = {
    schemaVersion: 1,
    metadata: {
      id: 'mn3-test-map',
      name: 'Instancing test map',
      createdAt: '2026-11-29T00:00:00.000Z',
    },
    settings: BASE_SETTINGS,
    spawnPoints: [
      {
        id: 'spawn-1',
        position: [0, 0, 100],
        yawDeg: 0,
      },
    ],
    components: [
      {
        id: 'platform-1',
        type: 'platform',
        transform: {
          position: [0, 0, 0],
          rotation: [0, 0, 0, 1],
        },
        halfExtents: [300, 300, 50],
      },
      {
        id: 'platform-2',
        type: 'platform',
        transform: {
          position: [700, 0, 0],
          rotation: [0, 0, 0, 1],
        },
        halfExtents: [300, 300, 50],
      },
      {
        id: 'platform-3-kinematic',
        type: 'platform',
        transform: {
          position: [1400, 0, 0],
          rotation: [0, 0, 0, 1],
        },
        halfExtents: [300, 300, 50],
      },
      {
        id: 'platform-4-different',
        type: 'platform',
        transform: {
          position: [2100, 0, 0],
          rotation: [0, 0, 0, 1],
        },
        halfExtents: [150, 150, 25],
      },
      {
        id: 'ring-1',
        type: 'ring',
        transform: {
          position: [0, 0, 500],
          rotation: [0, 0, 0, 1],
        },
        majorRadius: 300,
        minorRadius: 40,
      },
      {
        id: 'trigger-1',
        type: 'trigger-volume',
        shape: 'gate',
        halfExtents: [10, 300, 300],
        transform: {
          position: [0, 0, 500],
          rotation: [0, 0, 0, 1],
        },
      },
    ],
    checkpoints: [],
    movingObjects: [
      {
        id: 'mover-1',
        componentId: 'platform-3-kinematic',
        keyframes: [
          {
            tSec: 0,
            position: [1400, 0, 0],
            rotation: [0, 0, 0, 1],
          },
          {
            tSec: 2,
            position: [1400, 600, 0],
            rotation: [0, 0, 0, 1],
          },
        ],
        loop: 'ping-pong',
      },
    ],
    completion: { kind: 'all-checkpoints' },
  }
  return validateNativeMapDefinition(map)
}

describe('registerNativeMapGeometry', () => {
  it('creates one shape per non-trigger component (no physics-side sharing) and excludes trigger-volumes from bodies', async () => {
    const { module, world } = await createPhysicsWorld(120)
    try {
      world.spawnCarOctane() // required before step() with custom geometry present — see nativeGeometryBridge.test.ts.
      const map = buildTestMap()
      const handle = registerNativeMapGeometry(module, world, map)

      // platform-1, platform-2, platform-3-kinematic, platform-4-different, ring-1 — one shape each = 5.
      expect(handle.shapeCount).toBe(5)

      expect(handle.bodyIdByComponentId.size).toBe(5) // every component except the trigger-volume
      expect(handle.bodyIdByComponentId.has('trigger-1')).toBe(false)
      for (const id of [
        'platform-1',
        'platform-2',
        'platform-3-kinematic',
        'platform-4-different',
        'ring-1',
      ]) {
        expect(handle.bodyIdByComponentId.get(id)).toBeGreaterThanOrEqual(0)
      }

      world.step(5)
    } finally {
      world.delete()
    }
  })

  it('moves a kinematic component body via setKinematicTransform without throwing', async () => {
    const { module, world } = await createPhysicsWorld(120)
    try {
      world.spawnCarOctane()
      const map = buildTestMap()
      const handle = registerNativeMapGeometry(module, world, map)
      const kinematicBodyId = handle.bodyIdByComponentId.get('platform-3-kinematic')!

      world.step(1)
      world.setKinematicTransform(kinematicBodyId, 1400, 300, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1)
      world.step(1)
    } finally {
      world.delete()
    }
  })
})
