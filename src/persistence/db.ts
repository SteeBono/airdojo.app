import Dexie, { type Table } from 'dexie'
import { DATABASE_NAME } from './storageKeys'
import type { AssistLevel, DifficultyLevel, ExerciseCategory } from '@/engine/types'

/** Which cardinal target the exercise asked for — 'other' covers future diagonal/arbitrary targets. */
export type TargetLabel = 'up' | 'down' | 'left' | 'right' | 'other'

export interface StoredAttempt {
  id?: number
  exerciseId: string
  sessionId: string
  timestampMs: number
  difficulty: DifficultyLevel
  category: ExerciseCategory
  assistLevel: AssistLevel
  targetLabel: TargetLabel
  /** Effective roll angle (degrees, 0-360) at exercise start — see src/analytics/classify.ts. */
  rollDeg: number
  angularErrorDeg: number
  withinTolerance: boolean
  reactionTimeMs: number
  correctionCount: number
}

class AirDojoDB extends Dexie {
  attempts!: Table<StoredAttempt, number>

  constructor() {
    super(DATABASE_NAME)
    this.version(1).stores({
      attempts:
        '++id, sessionId, difficulty, assistLevel, targetLabel, rollDeg, withinTolerance, timestampMs',
    })
  }
}

export const db = new AirDojoDB()
