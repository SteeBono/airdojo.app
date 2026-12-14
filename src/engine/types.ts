export interface Orientation {
  quaternion: readonly [x: number, y: number, z: number, w: number]
}

export type Vector3Tuple = readonly [x: number, y: number, z: number]

export type TargetDirection =
  | {
      kind: 'world-space'
      vector: Vector3Tuple
    }
  | {
      kind: 'screen-space'
      vector: Vector3Tuple
    }

export type DifficultyLevel = 'cardinal' | 'diagonal' | 'arbitrary'

export type ExerciseCategory =
  'static-orientation' | 'single-input' | 'double-input' | 'triple-input'

export type AssistLevel = 'full' | 'direction-only' | 'on-error' | 'delayed' | 'none'

export interface StickInput {
  x: number
  y: number
}

export interface Exercise {
  id: string
  seed: number
  category: ExerciseCategory
  startOrientation: Orientation
  target: TargetDirection
  expectedInput: StickInput
  difficulty: DifficultyLevel
  angularToleranceDeg: number
  assistLevel: AssistLevel
  timeLimitMs?: number
}

export interface TimedInput extends StickInput {
  atMs: number
}

export interface ExerciseResult {
  exerciseId: string
  sessionId: string
  timestampMs: number
  firstInput: TimedInput
  corrections: TimedInput[]
  angularErrorDeg: number
  withinTolerance: boolean
  reactionTimeMs: number
  assistLevel: AssistLevel
}

export interface SessionConfig {
  durationMs?: number
  exerciseCount?: number
  difficulty?: DifficultyLevel
  assistLevel: AssistLevel
}

export interface TrainingSession {
  id: string
  startedAtMs: number
  config: SessionConfig
  exerciseIds: string[]
}
