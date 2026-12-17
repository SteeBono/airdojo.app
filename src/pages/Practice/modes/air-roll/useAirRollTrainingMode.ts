import { useCallback, useEffect, useMemo, useState } from 'react'
import { create, type StoreApi, type UseBoundStore } from 'zustand'
import { useSettingsStore } from '@/state/settingsStore'
import { generateExercise } from '@/engine/exerciseGenerator'
import { validateAttempt } from '@/engine/validation'
import { IDENTITY_ORIENTATION } from '@/engine/orientation'
import type {
  AssistLevel,
  DifficultyLevel,
  Exercise,
  Orientation,
  TargetDirection,
  TimedInput,
} from '@/engine/types'
import { recordAttempt } from '@/analytics/recorder'
import {
  computeMasteryScores,
  selectAdaptiveExercise,
  suggestNextDifficulty,
} from '@/analytics/adaptiveSelector'
import { getAllAttempts } from '@/persistence/repository'
import type { StoredAttempt } from '@/persistence/db'
import { TARGET_OPTIONS } from '@/engine/targetOptions'
import type { ExerciseOutcome } from './FeedbackPanel'
import type { TargetMode } from './DynamicControls'
import type { RotationMode, SpeedMode } from '@/three/DynamicRotationDriver'

const EXERCISE_TIME_LIMIT_MS = 4000
/** How many recent attempts at the current difficulty the promote/demote rule looks at. */
const RECENT_ATTEMPTS_WINDOW = 10
/** Fixed step size for `rotationMode: 'step'`. */
export const AIR_ROLL_STEP_DEGREES = 45
/** Seconds between automatic target changes for `targetMode: 'changing'`. */
export const AIR_ROLL_TARGET_CHANGE_INTERVAL_SEC = 4

export type AirRollSubMode = 'static' | 'dynamic'

/**
 * Dynamic sub-mode's per-tick telemetry (orientation/elapsed/within-tolerance
 * time), published to an isolated per-mount zustand store rather than
 * PracticePage-level React state. Static mode has no per-frame telemetry at
 * all (`ExerciseSampler` already reports once per exercise via refs), so only
 * Dynamic needs this.
 */
export interface DynamicFrameStoreState {
  orientation: Orientation
  elapsedMs: number
  withinToleranceMs: number
}

const INITIAL_DYNAMIC_FRAME: DynamicFrameStoreState = {
  orientation: IDENTITY_ORIENTATION,
  elapsedMs: 0,
  withinToleranceMs: 0,
}

export interface AirRollTrainingModeState {
  subMode: AirRollSubMode
  setSubMode: (next: AirRollSubMode) => void
  /** Global setting (`useSettingsStore`), passed through for convenience so
   * consumers don't need their own subscription. */
  assistLevel: AssistLevel

  // --- Static Orientation Training ---
  difficulty: DifficultyLevel
  adaptiveMode: boolean
  setAdaptiveMode: (value: boolean) => void
  exercise: Exercise
  outcome: ExerciseOutcome | null
  history: ExerciseOutcome[]
  exerciseIndex: number
  handleResolved: (samples: TimedInput[]) => void
  handleNext: () => void
  handleDifficultyChange: (next: DifficultyLevel) => void

  // --- Dynamic Orientation Training ---
  dynamicRunning: boolean
  toggleDynamicRunning: () => void
  rotationMode: RotationMode
  handleRotationModeChange: (next: RotationMode) => void
  speedMode: SpeedMode
  setSpeedMode: (next: SpeedMode) => void
  rollRateDegPerSec: number
  setRollRateDegPerSec: (next: number) => void
  rollDirection: 1 | -1
  setRollDirection: (next: 1 | -1) => void
  stepTrigger: number
  requestStep: () => void
  targetMode: TargetMode
  setTargetMode: (next: TargetMode) => void
  dynamicTargetIndex: number
  setDynamicTargetIndex: (updater: number | ((index: number) => number)) => void
  dynamicTarget: TargetDirection
  dynamicResetKey: number
  handleDynamicReset: () => void

  useDynamicFrame: UseBoundStore<StoreApi<DynamicFrameStoreState>>
  publishDynamicFrame: (frame: DynamicFrameStoreState) => void
}

export function useAirRollTrainingMode(): AirRollTrainingModeState {
  const deadzone = useSettingsStore((s) => s.deadzone)
  const assistLevel = useSettingsStore((s) => s.assistLevel)
  const [sessionId] = useState(() => crypto.randomUUID())
  const [baseSeed] = useState(() => Math.floor(Date.now() % 2 ** 31))

  const [subMode, setSubMode] = useState<AirRollSubMode>('static')

  // --- Static ---
  const [difficulty, setDifficulty] = useState<DifficultyLevel>('cardinal')
  const [adaptiveMode, setAdaptiveMode] = useState(false)
  const [exerciseIndex, setExerciseIndex] = useState(0)
  const [outcome, setOutcome] = useState<ExerciseOutcome | null>(null)
  const [history, setHistory] = useState<ExerciseOutcome[]>([])
  const [attempts, setAttempts] = useState<StoredAttempt[]>([])

  useEffect(() => {
    let active = true
    void getAllAttempts()
      .then((savedAttempts) => {
        if (active) setAttempts(savedAttempts)
      })
      .catch((error: unknown) => {
        if (active) console.warn('Could not load previous training attempts', error)
      })
    return () => {
      active = false
    }
  }, [])

  const mastery = useMemo(() => computeMasteryScores(attempts), [attempts])

  useEffect(() => {
    if (!adaptiveMode) return
    const recent = attempts
      .filter((a) => a.difficulty === difficulty)
      .slice(-RECENT_ATTEMPTS_WINDOW)
    const next = suggestNextDifficulty(recent, difficulty)
    // eslint-disable-next-line react-hooks/set-state-in-effect -- converging promote/demote loop driven by async attempts/difficulty; next===difficulty guard already prevents re-firing once stable
    if (next !== difficulty) setDifficulty(next)
  }, [adaptiveMode, attempts, difficulty])

  const exercise = useMemo((): Exercise => {
    const base = adaptiveMode
      ? selectAdaptiveExercise({
          seed: baseSeed + exerciseIndex,
          difficulty,
          assistLevel,
          mastery,
        })
      : generateExercise({
          seed: baseSeed + exerciseIndex,
          difficulty,
          category: 'single-input',
          assistLevel,
        })
    return { ...base, timeLimitMs: EXERCISE_TIME_LIMIT_MS }
  }, [baseSeed, exerciseIndex, difficulty, adaptiveMode, mastery, assistLevel])

  const handleResolved = useCallback(
    (samples: TimedInput[]) => {
      const result = validateAttempt(exercise, samples, sessionId, { deadzone })
      const next: ExerciseOutcome = result ?? 'timeout'
      setOutcome(next)
      setHistory((h) => [...h, next])
      if (result) {
        void recordAttempt(exercise, result)
          .then(() => getAllAttempts())
          .then(setAttempts)
          .catch((error: unknown) => {
            console.error('Failed to record attempt', error)
          })
      }
    },
    [exercise, deadzone, sessionId],
  )

  const handleNext = useCallback(() => {
    setOutcome(null)
    setExerciseIndex((i) => i + 1)
  }, [])

  const handleDifficultyChange = useCallback((next: DifficultyLevel) => {
    setDifficulty(next)
    setOutcome(null)
    setExerciseIndex((i) => i + 1)
  }, [])

  // --- Dynamic ---
  const [dynamicRunning, setDynamicRunning] = useState(true)
  const [rotationMode, setRotationMode] = useState<RotationMode>('continuous')
  const [speedMode, setSpeedMode] = useState<SpeedMode>('constant')
  const [rollRateDegPerSec, setRollRateDegPerSec] = useState(20)
  const [rollDirection, setRollDirection] = useState<1 | -1>(1)
  const [stepTrigger, setStepTrigger] = useState(0)
  const [targetMode, setTargetMode] = useState<TargetMode>('fixed')
  const [dynamicTargetIndex, setDynamicTargetIndex] = useState(0)
  const [dynamicResetKey, setDynamicResetKey] = useState(0)
  const dynamicTarget = TARGET_OPTIONS[dynamicTargetIndex]!.target

  const [useDynamicFrame] = useState(() =>
    create<DynamicFrameStoreState>(() => INITIAL_DYNAMIC_FRAME),
  )
  const publishDynamicFrame = useCallback(
    (frame: DynamicFrameStoreState) => useDynamicFrame.setState(frame),
    [useDynamicFrame],
  )

  const handleDynamicReset = useCallback(() => {
    publishDynamicFrame(INITIAL_DYNAMIC_FRAME)
    setDynamicRunning(true)
    setDynamicResetKey((k) => k + 1)
  }, [publishDynamicFrame])

  // rollRateDegPerSec is reused as "jump interval (seconds)" under
  // 'random-jumps'; reset it to a sensible default for the new unit when the
  // mode changes, instead of carrying over a degrees/sec value.
  const handleRotationModeChange = useCallback((next: RotationMode) => {
    setRotationMode(next)
    setRollRateDegPerSec(next === 'random-jumps' ? 3 : 20)
  }, [])

  const requestStep = useCallback(() => setStepTrigger((t) => t + 1), [])

  return {
    subMode,
    setSubMode,
    assistLevel,
    difficulty,
    adaptiveMode,
    setAdaptiveMode,
    exercise,
    outcome,
    history,
    exerciseIndex,
    handleResolved,
    handleNext,
    handleDifficultyChange,
    dynamicRunning,
    toggleDynamicRunning: () => setDynamicRunning((r) => !r),
    rotationMode,
    handleRotationModeChange,
    speedMode,
    setSpeedMode,
    rollRateDegPerSec,
    setRollRateDegPerSec,
    rollDirection,
    setRollDirection,
    stepTrigger,
    requestStep,
    targetMode,
    setTargetMode,
    dynamicTargetIndex,
    setDynamicTargetIndex,
    dynamicTarget,
    dynamicResetKey,
    handleDynamicReset,
    useDynamicFrame,
    publishDynamicFrame,
  }
}
