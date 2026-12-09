import { describe, expect, it } from 'vitest'
import { checkCourseFeasibility } from './feasibility'
import {
  DEFAULT_PROCEDURAL_PARAMS,
  ENABLED_BANK_CHANCE,
  generateProceduralCourse,
  MIN_PATH_Z_UU,
  type ProceduralGenerationParams,
} from './proceduralGeneration'

describe('generateProceduralCourse', () => {

  it('produces a feasible, schema-valid course for 20 distinct seeds', () => {
    for (let seed = 0; seed < 20; seed++) {
      const { map, attemptsUsed } = generateProceduralCourse(seed)

      expect(attemptsUsed).toBeGreaterThanOrEqual(1)
      expect(map.checkpoints).toHaveLength(DEFAULT_PROCEDURAL_PARAMS.ringCount)
      expect(map.generation).toMatchObject({ seed, generatorVersion: 'mn7-v2-platforms' })

      expect(checkCourseFeasibility(map).feasible).toBe(true)
    }
  })

  it('is deterministic — the same seed produces the same gameplay-relevant content every time', () => {
    const first = generateProceduralCourse(42)
    const second = generateProceduralCourse(42)

    // metadata.createdAt is a real generation timestamp, deliberately not part of the deterministic
    // content (see proceduralGeneration.ts's own doc comment) — strip it before comparing.
    const strip = (m: typeof first.map) => ({ ...m, metadata: { ...m.metadata, createdAt: '' } })

    expect(strip(first.map)).toEqual(strip(second.map))
    expect(first.attemptsUsed).toBe(second.attemptsUsed)
  })

  it('spawns the player on a solid launch platform, level and facing checkpoint 1', () => {
    const { map } = generateProceduralCourse(7)
    const spawn = map.spawnPoints[0]!
    const ring1 = map.components.find((c) => c.id === 'ring-1')!

    const platform = map.components.find((component) => component.id === spawn.platformComponentId)
    expect(platform?.type).toBe('platform')
    if (!platform || platform.type !== 'platform') throw new Error('Missing start platform')
    const dx = ring1.transform.position[0] - spawn.position[0]
    const dy = ring1.transform.position[1] - spawn.position[1]
    expect(dx).toBeGreaterThan(0)
    expect(spawn.yawDeg).toBeCloseTo((Math.atan2(dy, dx) * 180) / Math.PI, 5)
    expect(
      spawn.position[2] - platform.transform.position[2] - platform.halfExtents[2],
    ).toBeCloseTo(20, 5)
  })

  it('defaults to no banked/required-orientation rings (opt-in only, per the user playtest finding)', () => {
    for (let seed = 0; seed < 5; seed++) {
      const { map } = generateProceduralCourse(seed)
      expect(map.checkpoints.some((c) => c.requiredOrientation)).toBe(false)
    }
  })

  it('marks banked rings (and only banked rings) as required-orientation checkpoints when enabled', () => {
    const params: ProceduralGenerationParams = {
      ...DEFAULT_PROCEDURAL_PARAMS,
      bankChance: ENABLED_BANK_CHANCE,
    }
    // Scan a handful of seeds — bankChance is probabilistic, not every single seed necessarily banks
    // a ring, but at least one of these should (20% chance per ring × 15 rings × 5 seeds).
    let sawRequiredOrientation = false
    for (let seed = 0; seed < 5; seed++) {
      const { map } = generateProceduralCourse(seed, params)
      for (const checkpoint of map.checkpoints) {
        if (checkpoint.requiredOrientation) {
          sawRequiredOrientation = true
          expect(checkpoint.requiredOrientation.axis).toBe('up')
          expect(checkpoint.requiredOrientation.toleranceDeg).toBe(params.orientationToleranceDeg)
        }
      }
    }
    expect(sawRequiredOrientation).toBe(true)
  })

  // Regression: the default physics world's own boundary walls sit at a fixed ±4096uu/2048uu — a
  // generated course's path can easily wander past that within a handful of rings, and every
  // component's position must stay within the declared `worldBounds` or the car gets stuck on an
  // invisible wall long before reaching the later rings (user-reported, 2026-11-30 — seed 1 in
  // particular only seemed to produce "one ring" because the car could never get past the first wall
  // hit to reach the rest).
  it('declares worldBounds wide enough to contain every generated component, with no default walls', () => {
    for (const seed of [1, 0, 5, 12]) {
      const { map } = generateProceduralCourse(seed)
      const worldBounds = map.settings.worldBounds
      expect(worldBounds).toBeDefined()
      expect(worldBounds!.includeDefaultWalls).toBe(false)

      for (const component of map.components) {
        const [x, y, z] = component.transform.position
        expect(x).toBeGreaterThanOrEqual(worldBounds!.min[0])
        expect(x).toBeLessThanOrEqual(worldBounds!.max[0])
        expect(y).toBeGreaterThanOrEqual(worldBounds!.min[1])
        expect(y).toBeLessThanOrEqual(worldBounds!.max[1])
        expect(z).toBeGreaterThanOrEqual(worldBounds!.min[2])
        expect(z).toBeLessThanOrEqual(worldBounds!.max[2])
      }
    }
  })

  // Regression: RocketSim's floor plane (z=0) is always present regardless of a map's custom
  // `worldBounds` — a ring whose altitude drifted to/below it would be embedded in solid ground,
  // unreachable (user-reported, 2026-11-30: seed 1 "the others are all below the floor," after the
  // worldBounds fix alone didn't fully resolve the "only one ring" symptom). Scans many seeds with
  // generous vertical curvature specifically to try to provoke the downward-drift case.
  it('never places a ring at or below the floor, regardless of vertical curvature drift', () => {
    const params: ProceduralGenerationParams = {
      ...DEFAULT_PROCEDURAL_PARAMS,
      ringCount: 30,
      verticalCurvatureDegPerRing: 60, // deliberately aggressive — real default is 15
    }
    for (let seed = 0; seed < 15; seed++) {
      const { map } = generateProceduralCourse(seed, params)
      for (const component of map.components) {
        // Recovery platforms are deliberately below the aerial route, but never below the floor.
        if (component.type === 'ring' || component.type === 'trigger-volume') {
          expect(component.transform.position[2]).toBeGreaterThanOrEqual(MIN_PATH_Z_UU)
        } else if (component.type === 'platform') {
          expect(component.transform.position[2] - component.halfExtents[2]).toBeGreaterThanOrEqual(
            0,
          )
        }
      }
    }
  })

  it('keeps the average ring altitude well clear of the floor clamp, not hugging it', () => {
    for (let seed = 0; seed < 10; seed++) {
      const { map } = generateProceduralCourse(seed, {
        ...DEFAULT_PROCEDURAL_PARAMS,
        ringCount: 20,
      })
      const altitudes = map.components
        .filter((c) => c.type === 'ring')
        .map((c) => c.transform.position[2])
      const avgAltitude = altitudes.reduce((a, b) => a + b, 0) / altitudes.length
      expect(avgAltitude).toBeGreaterThan(MIN_PATH_Z_UU + 300)
    }
  })

  it('honors a configurable ring count', () => {
    for (const ringCount of [3, 8, 25]) {
      const { map } = generateProceduralCourse(2, { ...DEFAULT_PROCEDURAL_PARAMS, ringCount })
      expect(map.checkpoints).toHaveLength(ringCount)
      expect(map.components.filter((c) => c.type === 'ring')).toHaveLength(ringCount)
    }
  })

  // "Easier, rings farther apart. Harder, rings closer together" (2026-11-30) — difficulty
  // should bias inter-ring distance, not just add noise. Compares the *average* distance across many
  // rings at each extreme (individual pairs are jittered, so only the average is expected to differ).
  it('makes rings farther apart at low difficulty and closer together at high difficulty', () => {
    function averageRingSpacing(difficulty: number): number {
      const { map } = generateProceduralCourse(5, {
        ...DEFAULT_PROCEDURAL_PARAMS,
        ringCount: 20,
        difficulty,
      })
      const rings = map.checkpoints
        .sort((a, b) => a.order - b.order)
        .map((c) => map.components.find((comp) => comp.id === c.ringComponentId)!)
      let total = 0
      for (let i = 1; i < rings.length; i++) {
        const [ax, ay, az] = rings[i - 1]!.transform.position
        const [bx, by, bz] = rings[i]!.transform.position
        total += Math.hypot(bx - ax, by - ay, bz - az)
      }
      return total / (rings.length - 1)
    }

    expect(averageRingSpacing(0)).toBeGreaterThan(averageRingSpacing(1))
  })

  // "I'd also try different ring sizes based on difficulty... start big and shrink and then grow
  // back again" (2026-11-30) — ring size should both (a) scale down as difficulty
  // rises, and (b) oscillate across the course rather than staying constant.
  it('scales ring size down with difficulty and oscillates it across the course', () => {
    const { map: easy } = generateProceduralCourse(9, {
      ...DEFAULT_PROCEDURAL_PARAMS,
      difficulty: 0,
    })
    const { map: hard } = generateProceduralCourse(9, {
      ...DEFAULT_PROCEDURAL_PARAMS,
      difficulty: 1,
    })
    const avgMajorRadius = (map: typeof easy) => {
      const radii = map.components.filter((c) => c.type === 'ring').map((c) => c.majorRadius)
      return radii.reduce((a, b) => a + b, 0) / radii.length
    }
    expect(avgMajorRadius(easy)).toBeGreaterThan(avgMajorRadius(hard))

    const radii = easy.components.filter((c) => c.type === 'ring').map((c) => c.majorRadius)
    expect(new Set(radii).size).toBeGreaterThan(1) // not every ring the same size
  })

  it('throws rather than silently returning an infeasible course when feasibility is unreachable', () => {
    // Huge per-step turns packed into a tiny inter-ring distance — every candidate attempt should be
    // infeasible (even the best case, max speed + max turn rate, can't execute a ~170° turn in ~1uu).
    const impossibleParams: ProceduralGenerationParams = {
      ...DEFAULT_PROCEDURAL_PARAMS,
      ringCount: 3,
      distanceBetweenRingsUU: 1,
      horizontalCurvatureDegPerRing: 170,
      verticalCurvatureDegPerRing: 0,
      directionChangeChance: 1,
      bankChance: 0,
    }

    expect(() => generateProceduralCourse(1, impossibleParams)).toThrow(/no feasible course found/)
  })
})
