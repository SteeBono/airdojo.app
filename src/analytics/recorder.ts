import type { Exercise, ExerciseResult } from '@/engine/types'
import { addAttempt } from '@/persistence/repository'
import { classifyTarget, rollDegFor } from './classify'

export async function recordAttempt(exercise: Exercise, result: ExerciseResult): Promise<void> {
  await addAttempt({
    exerciseId: result.exerciseId,
    sessionId: result.sessionId,
    timestampMs: result.timestampMs,
    difficulty: exercise.difficulty,
    category: exercise.category,
    assistLevel: result.assistLevel,
    targetLabel: classifyTarget(exercise.target),
    rollDeg: rollDegFor(exercise.startOrientation),
    angularErrorDeg: result.angularErrorDeg,
    withinTolerance: result.withinTolerance,
    reactionTimeMs: result.reactionTimeMs,
    correctionCount: result.corrections.length,
  })
}
