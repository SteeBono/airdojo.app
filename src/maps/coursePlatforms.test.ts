import { describe, expect, it } from 'vitest'
import { CURATED_COURSES } from './courses/registry'
import {
  recoveryPlatformInterval,
  platformSurfaceZUU,
  withCoursePlatforms,
} from './coursePlatforms'
import { generateProceduralCourse } from './proceduralGeneration'
import type { PlatformComponent } from './types'

const EXPECTED_PLATFORM_COUNTS: Record<string, number> = {
  'first-flight': 5,
  slalom: 7,
  elevation: 5,
  spiral: 6,
  'air-roll-mastery': 4,
  'precision-nightmare': 1,
  'lava-rings-reconstructed-preview': 20,
}

describe('Rings course platforms', () => {
  it('uses the intended recovery intervals and only a start platform for Expert', () => {
    expect([0, 0.33, 0.5, 0.7, 0.95, 1].map(recoveryPlatformInterval)).toEqual([3, 3, 5, 10, 0, 0])
  })

  for (const { map } of CURATED_COURSES) {
    it(`${map.metadata.name}: every spawn is supported by a level platform`, () => {
      expect(map.settings.respawn.platformRecovery).toBe(true)
      const expectedCount = EXPECTED_PLATFORM_COUNTS[map.metadata.id]!

      expect(expectedCount).toBeDefined()
      expect(map.spawnPoints).toHaveLength(expectedCount)
      expect(map.checkpoints.filter((cp) => cp.respawnSpawnId)).toHaveLength(
        map.spawnPoints.length - 1,
      )
      const platforms = map.components.filter((c): c is PlatformComponent => c.type === 'platform')
      for (const spawn of map.spawnPoints) {
        const platform = platforms.find((c) => c.id === spawn.platformComponentId)!
        const top = platform.transform.position[2] + platform.halfExtents[2]
        expect(top).toBeGreaterThanOrEqual(120)
        expect(platformSurfaceZUU(platforms, spawn.position)).toBeCloseTo(top, 5)
        expect(spawn.position[2] - top).toBeCloseTo(20, 5)
      }
      expect(withCoursePlatforms(map, 3)).toBe(map)
    })
  }

  it('places procedural platforms deterministically without changing ring count', () => {
    const a = generateProceduralCourse(42).map
    const b = generateProceduralCourse(42).map
    expect(a.spawnPoints).toEqual(b.spawnPoints)
    expect(a.components.filter((c) => c.type === 'platform')).toEqual(
      b.components.filter((c) => c.type === 'platform'),
    )
    expect(a.components.filter((c) => c.type === 'ring')).toHaveLength(a.checkpoints.length)
  })
})
