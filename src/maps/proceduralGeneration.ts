// Generate courses deterministically from the seed and validate feasibility before returning them.

import { Vector3 } from 'three'
import { mulberry32 } from '@/engine/exerciseGenerator'
import { basisToNativeRotation } from './componentTransform'
import { checkCourseFeasibility } from './feasibility'
import { recoveryPlatformInterval, withCoursePlatforms } from './coursePlatforms'
import { validateNativeMapDefinition } from './schema'
import type { CheckpointDefinition, NativeMapComponent, NativeMapDefinitionV1, Vec3 } from './types'

export interface ProceduralGenerationParams {
  ringCount: number
  /**
   * 0 (easiest) .. 1 (hardest) — drives two things, per the user's own 2026-11-30 request: inter-ring
   * distance (far↔close, `DISTANCE_MAX_UU`↔`DISTANCE_MIN_UU`, with bounded per-ring random jitter
   * around that difficulty-set baseline — "half random... but giving priority to the level") and ring
   * size baseline (big↔small, `RING_MAJOR_RADIUS_MAX_UU`↔`RING_MAJOR_RADIUS_MIN_UU`), which is then
   * oscillated big→small→big across the course (`SIZE_OSCILLATION_*`, "start big and shrink and then
   * grow back again"). Clamped to [0, 1] defensively.
   */
  difficulty: number
  horizontalCurvatureDegPerRing: number
  verticalCurvatureDegPerRing: number
  /** 0..1 — chance, per ring, that the path's dominant horizontal turn direction flips. */
  directionChangeChance: number
  /** 0..1 — chance, per ring, that it's banked (rolled about the path tangent) and marked
   * `requiredOrientation`, per §7's "required vehicle orientations" generation parameter. */
  bankChance: number
  maxBankDeg: number
  orientationToleranceDeg: number
  /** Advanced/test-only override: when set, every ring uses exactly this distance — no difficulty
   * derivation, no per-ring jitter. The normal difficulty-driven path (including the Practice UI)
   * never sets this; it exists so a caller that needs a precise, literal distance (e.g. a feasibility
   * edge-case test) still can. */
  distanceBetweenRingsUU?: number
  /** Advanced/test-only override, same rationale as `distanceBetweenRingsUU` — when set, every ring
   * uses exactly this major radius (no difficulty derivation, no size oscillation). */
  ringMajorRadiusUU?: number
  /** Only consulted alongside `ringMajorRadiusUU` (ignored otherwise — the difficulty-driven path
   * always derives its own minor radius from `RING_MINOR_TO_MAJOR_RATIO`). */
  ringMinorRadiusUU?: number
}

/**
 * `bankChance: 0` — required-orientation rings off by default. Found via a user playtest (2026-11-30)
 * to be confusing without a clearer in-game indicator of *which way* to roll (the ring's own tilt is
 * the only cue); the user asked for it default-off with an explicit opt-in toggle rather than removing
 * the feature outright. `ENABLED_BANK_CHANCE` below is the value the Practice UI's toggle switches to
 * when the player opts in — kept next to the generator (not duplicated as a UI-layer magic number).
 */
export const DEFAULT_PROCEDURAL_PARAMS: ProceduralGenerationParams = {
  ringCount: 15,
  difficulty: 0.5,
  horizontalCurvatureDegPerRing: 25,
  verticalCurvatureDegPerRing: 15,
  directionChangeChance: 0.25,
  bankChance: 0,
  maxBankDeg: 45,
  orientationToleranceDeg: 20,
}

/** `bankChance` used when the Practice UI's "required orientation" toggle is on — the original v1
 * default, before it was made opt-in. */
export const ENABLED_BANK_CHANCE = 0.2

const GENERATOR_VERSION = 'mn7-v2-platforms'
/** Deterministic per (seed, attempt) — never falls back to an unseeded RNG. A large prime stride
 * keeps each retry's sub-seed well clear of the next integer seed's own sequence. */
const ATTEMPT_SEED_STRIDE = 7919
const MAX_FEASIBILITY_ATTEMPTS = 50

const START_Z_UU = 700

export const MIN_PATH_Z_UU = 450
const MAX_PATH_Z_UU = 3500

/** The altitude the vertical random walk gently springs back toward — not a hard target, just a bias
 * added on top of the genuine per-ring random pitch, strong enough to keep the course in a real aerial
 * band without flattening out the up/down variation the user explicitly wants to keep. */
const ALTITUDE_TARGET_Z_UU = 1400
/** Degrees of upward pitch bias per uu below `ALTITUDE_TARGET_Z_UU` (and downward bias per uu above
 * it) — deliberately gentle relative to `verticalCurvatureDegPerRing`'s own default (15°), so it reads
 * as "this course prefers staying airborne," not "every ring sits at the exact same height." */
const ALTITUDE_BIAS_STRENGTH = 1 / 120
const ALTITUDE_BIAS_MAX_DEG = 12

/** Difficulty↔distance mapping (uu) — difficulty=0 (easiest) → DISTANCE_MAX_UU, difficulty=1
 * (hardest) → DISTANCE_MIN_UU, linearly interpolated. */
const DISTANCE_MIN_UU = 700
const DISTANCE_MAX_UU = 2200
/** Bounded per-ring random variance around the difficulty-set baseline distance — "half random...
 * giving priority to the level": the jitter is a minority modifier on top of the difficulty baseline,
 * not a replacement for it. */
const DISTANCE_JITTER_FRACTION = 0.25
/** Absolute floor under the jittered distance regardless of difficulty, so two rings can never end up
 * unreasonably close together even at minimum difficulty × minimum jitter draw. */
const DISTANCE_ABSOLUTE_MIN_UU = 300

/** Difficulty↔ring-size mapping (uu) — same direction as distance: easier = bigger baseline rings. */
const RING_MAJOR_RADIUS_MIN_UU = 180
const RING_MAJOR_RADIUS_MAX_UU = 380

const RING_MINOR_TO_MAJOR_RATIO = 40 / 300
const RING_MAJOR_RADIUS_ABSOLUTE_MIN_UU = 100

/** "Start big and shrink and then grow back again etc." — ring size oscillates around the difficulty
 * baseline across the course, one full big→small→big cycle every `SIZE_OSCILLATION_PERIOD_RINGS`. */
const SIZE_OSCILLATION_AMPLITUDE = 0.35
const SIZE_OSCILLATION_PERIOD_RINGS = 6

function paramsToRecord(params: ProceduralGenerationParams): Record<string, number> {
  return { ...params }
}

/**
 * Builds a single candidate course for `rngSeed` — may or may not pass `checkCourseFeasibility`;
 * callers should go through `generateProceduralCourse`, which retries until a feasible one is found.
 * `reportedSeed` is recorded in the output's `generation.seed` (the seed the *caller* asked for — see
 * `generateProceduralCourse`'s own doc comment for why this can differ from `rngSeed`).
 */
function generateCandidateCourse(
  rngSeed: number,
  reportedSeed: number,
  params: ProceduralGenerationParams,
): NativeMapDefinitionV1 {
  const rand = mulberry32(rngSeed)
  const difficulty = Math.min(1, Math.max(0, params.difficulty))
  const baseDistanceUU = DISTANCE_MAX_UU + (DISTANCE_MIN_UU - DISTANCE_MAX_UU) * difficulty
  const baseMajorRadiusUU =
    RING_MAJOR_RADIUS_MAX_UU + (RING_MAJOR_RADIUS_MIN_UU - RING_MAJOR_RADIUS_MAX_UU) * difficulty

  const spawnPosition = new Vector3(0, 0, START_Z_UU)
  let position = spawnPosition.clone()
  let forward = new Vector3(1, 0, 0)
  let turnBiasSign = rand() < 0.5 ? -1 : 1

  const components: NativeMapComponent[] = []
  const checkpoints: CheckpointDefinition[] = []
  let minZ = START_Z_UU
  const boundsMin = spawnPosition.clone()
  const boundsMax = spawnPosition.clone()

  for (let i = 1; i <= params.ringCount; i++) {
    if (rand() < params.directionChangeChance) turnBiasSign *= -1
    const yawDeltaDeg = turnBiasSign * rand() * params.horizontalCurvatureDegPerRing

    const altitudeErrorUU = position.z - ALTITUDE_TARGET_Z_UU
    const altitudeBiasDeg = Math.max(
      -ALTITUDE_BIAS_MAX_DEG,
      Math.min(ALTITUDE_BIAS_MAX_DEG, altitudeErrorUU * ALTITUDE_BIAS_STRENGTH),
    )
    const pitchDeltaDeg = (rand() * 2 - 1) * params.verticalCurvatureDegPerRing + altitudeBiasDeg

    forward = forward.clone().applyAxisAngle(new Vector3(0, 0, 1), (yawDeltaDeg * Math.PI) / 180)
    // Pitch about the current local right axis, recomputed after yaw (forward×right=up convention,
    // same as `componentTransform.ts`'s `nativeRotationToRocketSimRotMat`) — a reference-up fallback
    // avoids a degenerate cross product on a near-vertical heading.
    const referenceUp = Math.abs(forward.z) > 0.98 ? new Vector3(0, 1, 0) : new Vector3(0, 0, 1)
    const pitchRight = new Vector3().crossVectors(referenceUp, forward).normalize()
    forward = forward
      .clone()
      .applyAxisAngle(pitchRight, (pitchDeltaDeg * Math.PI) / 180)
      .normalize()

    const distanceThisStepUU =
      params.distanceBetweenRingsUU ??
      Math.max(
        DISTANCE_ABSOLUTE_MIN_UU,
        baseDistanceUU * (1 + (rand() * 2 - 1) * DISTANCE_JITTER_FRACTION),
      )
    position = position.clone().add(forward.clone().multiplyScalar(distanceThisStepUU))
    // Hard floor/ceiling clamp — see MIN_PATH_Z_UU's own doc comment for why this must be a hard
    // clamp, not a soft bias (RocketSim's floor plane at z=0 is always present).
    position.z = Math.min(MAX_PATH_Z_UU, Math.max(MIN_PATH_Z_UU, position.z))
    minZ = Math.min(minZ, position.z)
    boundsMin.min(position)
    boundsMax.max(position)

    const refUp2 = Math.abs(forward.z) > 0.98 ? new Vector3(0, 1, 0) : new Vector3(0, 0, 1)
    let ringRight = new Vector3().crossVectors(refUp2, forward).normalize()
    let ringUp = new Vector3().crossVectors(forward, ringRight).normalize()

    const bankDeg = rand() < params.bankChance ? (rand() * 2 - 1) * params.maxBankDeg : 0
    if (bankDeg !== 0) {
      const bankRad = (bankDeg * Math.PI) / 180
      ringRight = ringRight.clone().applyAxisAngle(forward, bankRad)
      ringUp = ringUp.clone().applyAxisAngle(forward, bankRad)
    }

    const rotation = basisToNativeRotation(forward, ringRight, ringUp)
    const transform = {
      position: [position.x, position.y, position.z] as Vec3,
      rotation,
    }
    const ringId = `ring-${i}`
    const triggerId = `trigger-${i}`

    const sizeOscillation =
      1 + SIZE_OSCILLATION_AMPLITUDE * Math.sin((2 * Math.PI * i) / SIZE_OSCILLATION_PERIOD_RINGS)
    const majorRadiusUU =
      params.ringMajorRadiusUU ??
      Math.max(RING_MAJOR_RADIUS_ABSOLUTE_MIN_UU, baseMajorRadiusUU * sizeOscillation)
    const minorRadiusUU = params.ringMajorRadiusUU
      ? (params.ringMinorRadiusUU ?? params.ringMajorRadiusUU * RING_MINOR_TO_MAJOR_RATIO)
      : majorRadiusUU * RING_MINOR_TO_MAJOR_RATIO

    components.push({
      id: ringId,
      type: 'ring',
      transform,
      majorRadius: majorRadiusUU,
      minorRadius: minorRadiusUU,
    })
    components.push({
      id: triggerId,
      type: 'trigger-volume',
      shape: 'gate',
      halfExtents: [10, majorRadiusUU, majorRadiusUU],
      transform,
    })

    checkpoints.push({
      id: `cp-${i}`,
      order: i,
      triggerComponentId: triggerId,
      ringComponentId: ringId,
      ...(bankDeg !== 0
        ? {
            requiredOrientation: {
              axis: 'up' as const,
              toleranceDeg: params.orientationToleranceDeg,
            },
          }
        : {}),
    })
  }

  const fallDetectionZ = minZ - 1800

  const WORLD_BOUNDS_MARGIN_UU = 2000
  const worldBoundsMin: Vec3 = [
    boundsMin.x - WORLD_BOUNDS_MARGIN_UU,
    boundsMin.y - WORLD_BOUNDS_MARGIN_UU,
    fallDetectionZ - 200,
  ]
  const worldBoundsMax: Vec3 = [
    boundsMax.x + WORLD_BOUNDS_MARGIN_UU,
    boundsMax.y + WORLD_BOUNDS_MARGIN_UU,
    boundsMax.z + WORLD_BOUNDS_MARGIN_UU,
  ]

  const map: NativeMapDefinitionV1 = {
    schemaVersion: 1,
    metadata: {
      id: `procedural-${reportedSeed}`,
      name: `Procedural Course #${reportedSeed}`,
      description: 'procedurally generated course — seeded, deterministic, no map inspiration.',
      createdAt: new Date().toISOString(),
      tags: ['procedural', 'rings'],
    },
    settings: {
      gravity: { z: -650 },
      boost: { unlimited: true },
      respawn: {
        mode: 'last-checkpoint',
        clearanceUU: 30,
      },
      fallDetection: {
        kind: 'z-threshold',
        z: fallDetectionZ,
      },
      worldBounds: {
        useCustomBroadphase: false,
        min: worldBoundsMin,
        max: worldBoundsMax,
        includeDefaultWalls: false,
        // Only consulted when includeDefaultWalls is true (it isn't, here) — populated with real,
        // meaningful values anyway rather than an arbitrary placeholder.
        wallExtentX: Math.max(Math.abs(worldBoundsMin[0]), Math.abs(worldBoundsMax[0]), 1),
        wallHeight: Math.max(worldBoundsMax[2], 1),
      },
    },
    spawnPoints: [
      {
        id: 'spawn-1',
        position: [spawnPosition.x, spawnPosition.y, spawnPosition.z],
        yawDeg: 0,
      },
    ],
    components,
    checkpoints,

    movingObjects: [],
    completion: { kind: 'all-checkpoints' },
    generation: {
      seed: reportedSeed,
      generatorVersion: GENERATOR_VERSION,
      params: paramsToRecord(params),
    },
  }

  return map
}

export interface ProceduralGenerationResult {
  map: NativeMapDefinitionV1
  /** How many candidate attempts it took to find a feasible course (1 = first try). */
  attemptsUsed: number
}

/**
 * Generates a feasible, schema-valid procedural course for `seed`, retrying with deterministic
 * sub-seeds (never `Math.random()`) until `checkCourseFeasibility` passes — §7: "reject/retry a seed
 * whose consecutive-ring geometry would require an implausible turn... before ever presenting it to a
 * player." `seed`'s own sequence is tried first (`attempt=0` uses `rngSeed === seed` exactly, so the
 * common case — a feasible course on the first try — is literally what that seed's PRNG stream
 * produces, not an off-by-one variant); only on infeasibility does it step to a deterministic,
 * reproducible neighboring sub-seed. Throws (never silently returns an infeasible course) if no
 * feasible candidate is found within `MAX_FEASIBILITY_ATTEMPTS`.
 */
export function generateProceduralCourse(
  seed: number,
  params: ProceduralGenerationParams = DEFAULT_PROCEDURAL_PARAMS,
): ProceduralGenerationResult {
  for (let attempt = 0; attempt < MAX_FEASIBILITY_ATTEMPTS; attempt++) {
    const rngSeed = seed + attempt * ATTEMPT_SEED_STRIDE
    const candidate = generateCandidateCourse(rngSeed, seed, params)
    const feasibility = checkCourseFeasibility(candidate)
    if (feasibility.feasible) {
      let withPlatforms: NativeMapDefinitionV1
      try {
        withPlatforms = withCoursePlatforms(candidate, recoveryPlatformInterval(params.difficulty))
      } catch (error) {
        // Retry deterministically if the candidate cannot fit a safe launch platform.
        if (
          error instanceof Error &&
          error.message === 'withCoursePlatforms: no clear starting platform found'
        )
          continue
        throw error
      }
      return { map: validateNativeMapDefinition(withPlatforms), attemptsUsed: attempt + 1 }
    }
  }
  throw new Error(
    `generateProceduralCourse: no feasible course found for seed ${seed} after ${MAX_FEASIBILITY_ATTEMPTS} attempts`,
  )
}
