// @vitest-environment node
//
// Loads the real Emscripten/Embind WASM module — breaks under jsdom's fake origin, same root
// cause as src/physics/freeFall.goldenFixture.test.ts / nativeGeometryBridge.test.ts /
// nativeMapGeometry.test.ts.
import { describe, expect, it } from 'vitest'
import { CURATED_COURSES } from '@/maps/courses/registry'
import { spawnPointToThree } from '@/maps/componentTransform'
import type { PlatformComponent } from '@/maps/types'
import { UU_TO_SCENE } from './coordinates'
import { createPhysicsEngine, ZERO_CAR_CONTROLS } from './engine'

/** Exercises the supplied RocketSim WASM with the entire map geometry loaded. */
describe('Rings platform collisions', () => {
  for (const { map } of CURATED_COURSES) {
    it(`${map.metadata.name}: all start and recovery spawns settle on four wheels`, async () => {
      const engine = await createPhysicsEngine(120, map.settings.worldBounds)
      try {
        const id = engine.spawnCarOctane()
        engine.loadNativeMapGeometry(map)
        const platforms = map.components.filter(
          (c): c is PlatformComponent => c.type === 'platform',
        )
        for (const spawn of map.spawnPoints) {
          const platform = platforms.find((p) => p.id === spawn.platformComponentId)!
          engine.setCarState(
            id,
            {
              ...spawnPointToThree(spawn),
              linearVelocity: [0, 0, 0],
              angularVelocity: [0, 0, 0],
            },
            100,
          )
          engine.setCarControls(id, ZERO_CAR_CONTROLS)
          engine.step(120)
          const telemetry = engine.getCarTelemetry(id)
          expect(telemetry.isOnGround).toBe(true)
          expect(telemetry.wheelsWithContact.every(Boolean)).toBe(true)
          const surfaceY = (platform.transform.position[2] + platform.halfExtents[2]) * UU_TO_SCENE
          expect(Math.abs(telemetry.position[1] - surfaceY - 17 * UU_TO_SCENE)).toBeLessThan(
            2 * UU_TO_SCENE,
          )
        }
      } finally {
        engine.dispose()
      }
    }, 20_000)
  }
})
