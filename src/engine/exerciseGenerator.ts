import { Quaternion } from 'three'
import { ROLL_AXIS } from './conventions'
import { computeRecommendedInput } from './targeting'
import { fromQuaternion, IDENTITY_ORIENTATION } from './orientation'
import type { DifficultyLevel, Exercise, ExerciseCategory, TargetDirection } from './types'

/**
 * mulberry32 — tiny, dependency-free seeded PRNG. Same seed → same sequence,
 * always. Exported so `src/analytics/adaptiveSelector.ts` can derive its own
 * independent deterministic stream (candidate seeds, weakest-vs-random pick)
 * without reimplementing it.
 */
export function mulberry32(seed: number): () => number {
  let a = seed
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const CARDINAL_ROLL_DEGREES = [0, 90, 180, 270]
const DIAGONAL_ROLL_DEGREES = [45, 135, 225, 315]

const CARDINAL_TARGETS: TargetDirection[] = [
  { kind: 'world-space', vector: [0, 1, 0] },
  { kind: 'world-space', vector: [0, -1, 0] },
  { kind: 'world-space', vector: [-1, 0, 0] },
  { kind: 'world-space', vector: [1, 0, 0] },
]

function rollDegreesFor(difficulty: DifficultyLevel, rand: () => number): number {
  switch (difficulty) {
    case 'cardinal': {
      const options = CARDINAL_ROLL_DEGREES
      return options[Math.floor(rand() * options.length)] ?? 0
    }
    case 'diagonal': {
      const options = [...CARDINAL_ROLL_DEGREES, ...DIAGONAL_ROLL_DEGREES]
      return options[Math.floor(rand() * options.length)] ?? 0
    }
    case 'arbitrary':
      return rand() * 360
  }
}

const ANGULAR_TOLERANCE_DEG_BY_DIFFICULTY: Record<DifficultyLevel, number> = {
  cardinal: 22.5,
  diagonal: 18,
  arbitrary: 12,
}

export interface GenerateExerciseOptions {
  seed: number
  difficulty: DifficultyLevel
  category: ExerciseCategory
  assistLevel?: Exercise['assistLevel']
  timeLimitMs?: number
}

export function generateExercise(options: GenerateExerciseOptions): Exercise {
  const rand = mulberry32(options.seed)

  const rollDegrees = rollDegreesFor(options.difficulty, rand)
  const startOrientation =
    rollDegrees === 0
      ? IDENTITY_ORIENTATION
      : fromQuaternion(new Quaternion().setFromAxisAngle(ROLL_AXIS, (rollDegrees * Math.PI) / 180))

  const target =
    CARDINAL_TARGETS[Math.floor(rand() * CARDINAL_TARGETS.length)] ?? CARDINAL_TARGETS[0]!

  const recommended = computeRecommendedInput(startOrientation, target)

  return {
    id: `${options.seed}:${options.category}:${options.difficulty}`,
    seed: options.seed,
    category: options.category,
    startOrientation,
    target,
    expectedInput: { x: recommended.x, y: recommended.y },
    difficulty: options.difficulty,
    angularToleranceDeg: ANGULAR_TOLERANCE_DEG_BY_DIFFICULTY[options.difficulty],
    assistLevel: options.assistLevel ?? 'full',
    timeLimitMs: options.timeLimitMs,
  }
}

/** Generates `count` exercises from a single base seed via derived sub-seeds. */
export function generateExerciseSet(
  baseSeed: number,
  count: number,
  options: Omit<GenerateExerciseOptions, 'seed'>,
): Exercise[] {
  const rand = mulberry32(baseSeed)
  return Array.from({ length: count }, () =>
    generateExercise({ ...options, seed: Math.floor(rand() * 2 ** 31) }),
  )
}
