import { generateExercise, mulberry32 } from '@/engine/exerciseGenerator'
import type { AssistLevel, DifficultyLevel, Exercise } from '@/engine/types'
import type { StoredAttempt, TargetLabel } from '@/persistence/db'
import { bucketRollDeg, classifyTarget, rollDegFor } from './classify'

export interface MasteryScore {
  attempts: number
  accuracy: number
}

function masteryKey(
  difficulty: DifficultyLevel,
  rollBucketDeg: number,
  targetLabel: TargetLabel,
): string {
  return `${difficulty}:${rollBucketDeg}:${targetLabel}`
}

export function computeMasteryScores(attempts: StoredAttempt[]): Map<string, MasteryScore> {
  const byKey = new Map<string, StoredAttempt[]>()
  for (const attempt of attempts) {
    const key = masteryKey(attempt.difficulty, bucketRollDeg(attempt.rollDeg), attempt.targetLabel)
    const group = byKey.get(key) ?? []
    group.push(attempt)
    byKey.set(key, group)
  }
  const scores = new Map<string, MasteryScore>()
  for (const [key, group] of byKey) {
    const correct = group.filter((a) => a.withinTolerance).length
    scores.set(key, { attempts: group.length, accuracy: correct / group.length })
  }
  return scores
}

function keyForExercise(exercise: Exercise): string {
  return masteryKey(
    exercise.difficulty,
    bucketRollDeg(rollDegFor(exercise.startOrientation)),
    classifyTarget(exercise.target),
  )
}

/** Unseen combinations get a moderate priority — worth sampling, but not assumed to be the worst case. */
function effectiveAccuracy(mastery: Map<string, MasteryScore>, exercise: Exercise): number {
  const score = mastery.get(keyForExercise(exercise))
  if (!score || score.attempts === 0) return 0.5
  return score.accuracy
}

const CANDIDATE_POOL_SIZE = 4
const WEAKEST_PICK_PROBABILITY = 0.7
const SEED_STRIDE = 7919 // arbitrary prime, just to spread candidate seeds apart

export interface SelectAdaptiveExerciseOptions {
  seed: number
  difficulty: DifficultyLevel
  assistLevel: AssistLevel
  mastery: Map<string, MasteryScore>
}

/**
 * Generates `CANDIDATE_POOL_SIZE` candidates from the existing deterministic
 * generator (no new orientation/target math — reuses the already-tested
 * `generateExercise`) and picks the weakest-scoring one most of the time,
 * occasionally picking a random candidate instead so mastered combinations
 * still recur.
 */
export function selectAdaptiveExercise(options: SelectAdaptiveExerciseOptions): Exercise {
  const rand = mulberry32(options.seed)
  const candidates = Array.from({ length: CANDIDATE_POOL_SIZE }, (_, i) =>
    generateExercise({
      seed: options.seed + i * SEED_STRIDE,
      difficulty: options.difficulty,
      category: 'single-input',
      assistLevel: options.assistLevel,
    }),
  )

  const weakestFirst = [...candidates].sort(
    (a, b) => effectiveAccuracy(options.mastery, a) - effectiveAccuracy(options.mastery, b),
  )

  if (rand() < WEAKEST_PICK_PROBABILITY) return weakestFirst[0]!
  const randomIndex = Math.floor(rand() * candidates.length)
  return candidates[randomIndex]!
}

const PROMOTION_ACCURACY = 0.85
const DEMOTION_ACCURACY = 0.5
const MIN_ATTEMPTS_FOR_PROGRESSION = 8
const DIFFICULTY_ORDER: DifficultyLevel[] = ['cardinal', 'diagonal', 'arbitrary']

export function suggestNextDifficulty(
  recentAttemptsAtCurrentDifficulty: StoredAttempt[],
  currentDifficulty: DifficultyLevel,
): DifficultyLevel {
  if (recentAttemptsAtCurrentDifficulty.length < MIN_ATTEMPTS_FOR_PROGRESSION)
    return currentDifficulty

  const correct = recentAttemptsAtCurrentDifficulty.filter((a) => a.withinTolerance).length
  const accuracy = correct / recentAttemptsAtCurrentDifficulty.length
  const currentIndex = DIFFICULTY_ORDER.indexOf(currentDifficulty)

  if (accuracy >= PROMOTION_ACCURACY && currentIndex < DIFFICULTY_ORDER.length - 1) {
    return DIFFICULTY_ORDER[currentIndex + 1]!
  }
  if (accuracy < DEMOTION_ACCURACY && currentIndex > 0) {
    return DIFFICULTY_ORDER[currentIndex - 1]!
  }
  return currentDifficulty
}
