import { usePauseMenu } from '@/input/usePauseMenu'
import { controllerOptions, useControllerId } from '@/input/gamepadIdentity'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useSettingsStore } from '@/state/settingsStore'
import { generateExercise } from '@/engine/exerciseGenerator'
import { validateAttempt } from '@/engine/validation'
import { computeRecommendedInput } from '@/engine/targeting'
import { DEFAULT_ANGULAR_TOLERANCE_DEG } from '@/engine/conventions'
import { IDENTITY_ORIENTATION } from '@/engine/orientation'
import type { DifficultyLevel, Exercise, TimedInput } from '@/engine/types'
import { Scene } from '@/three/Scene'
import { Vehicle } from '@/three/Vehicle'
import { TargetIndicator } from '@/three/TargetIndicator'
import { AxesHelpers } from '@/three/AxesHelpers'
import { ExerciseSampler } from '@/three/ExerciseSampler'
import {
  DynamicRotationDriver,
  type DynamicFrameState,
  type RotationMode,
  type SpeedMode,
} from '@/three/DynamicRotationDriver'
import { recordAttempt } from '@/analytics/recorder'
import {
  computeMasteryScores,
  selectAdaptiveExercise,
  suggestNextDifficulty,
} from '@/analytics/adaptiveSelector'
import { getAllAttempts } from '@/persistence/repository'
import type { StoredAttempt } from '@/persistence/db'
import { TARGET_OPTIONS } from '@/pages/Learn/targetOptions'
import { DifficultySelector } from './DifficultySelector'
import { StickGuidance } from './StickGuidance'
import { FeedbackPanel, type ExerciseOutcome } from './FeedbackPanel'
import { SessionSummary } from './SessionSummary'
import { DynamicControls, type TargetMode } from './DynamicControls'
import { DynamicStats } from './DynamicStats'

const EXERCISE_TIME_LIMIT_MS = 4000
/** How many recent attempts at the current difficulty the promote/demote rule looks at. */
const RECENT_ATTEMPTS_WINDOW = 10

const OVERLAY_CARD =
  'pointer-events-auto rounded-2xl border border-neutral-200 bg-white/90 shadow-lg shadow-neutral-900/5'

type TrainingMode = 'static' | 'dynamic'

const STEP_DEGREES = 45
/** Seconds between automatic target changes for `targetMode: 'changing'`. */
const TARGET_CHANGE_INTERVAL_SEC = 4

const INITIAL_DYNAMIC_FRAME: DynamicFrameState = {
  orientation: IDENTITY_ORIENTATION,
  elapsedMs: 0,
  withinToleranceMs: 0,
}

export function TrainingPage() {
  const bindings = useSettingsStore((s) => s.bindings)
  const deadzone = useSettingsStore((s) => s.deadzone)
  const assistLevel = useSettingsStore((s) => s.assistLevel)
  const vehicleModel = useSettingsStore((s) => s.vehicleModel)

  const [sessionId] = useState(() => crypto.randomUUID())
  const [baseSeed] = useState(() => Math.floor(Date.now() % 2 ** 31))

  const pauseMenu = usePauseMenu()
  const controllerId = useControllerId()
  const [mode, setMode] = useState<TrainingMode>('static')

  const [difficulty, setDifficulty] = useState<DifficultyLevel>('cardinal')
  const [adaptiveMode, setAdaptiveMode] = useState(false)
  const [exerciseIndex, setExerciseIndex] = useState(0)
  const [outcome, setOutcome] = useState<ExerciseOutcome | null>(null)
  const [history, setHistory] = useState<ExerciseOutcome[]>([])
  const [attempts, setAttempts] = useState<StoredAttempt[]>([])

  const [dynamicRunning, setDynamicRunning] = useState(true)
  const [rotationMode, setRotationMode] = useState<RotationMode>('continuous')
  const [speedMode, setSpeedMode] = useState<SpeedMode>('constant')
  const [rollRateDegPerSec, setRollRateDegPerSec] = useState(20)
  const [rollDirection, setRollDirection] = useState<1 | -1>(1)
  const [stepTrigger, setStepTrigger] = useState(0)
  const [targetMode, setTargetMode] = useState<TargetMode>('fixed')
  const [dynamicTargetIndex, setDynamicTargetIndex] = useState(0)
  const [dynamicResetKey, setDynamicResetKey] = useState(0)
  const [dynamicFrame, setDynamicFrame] = useState<DynamicFrameState>(INITIAL_DYNAMIC_FRAME)
  const dynamicTarget = TARGET_OPTIONS[dynamicTargetIndex]!.target
  const dynamicRecommended = computeRecommendedInput(dynamicFrame.orientation, dynamicTarget)

  const handleDynamicReset = () => {
    setDynamicFrame(INITIAL_DYNAMIC_FRAME)
    setDynamicRunning(true)
    setDynamicResetKey((k) => k + 1)
  }

  // rollRateDegPerSec is reused as "jump interval (seconds)" under
  // 'random-jumps': reset it to a sensible default for the new unit when
  // the mode changes, instead of carrying over a degrees/sec value.
  const handleRotationModeChange = (next: RotationMode) => {
    setRotationMode(next)
    setRollRateDegPerSec(next === 'random-jumps' ? 3 : 20)
  }

  useEffect(() => {
    if (mode !== 'dynamic' || targetMode !== 'changing' || !dynamicRunning || pauseMenu.isOpen)
      return
    const id = setInterval(() => {
      setDynamicTargetIndex((i) => (i + 1) % TARGET_OPTIONS.length)
    }, TARGET_CHANGE_INTERVAL_SEC * 1000)
    return () => clearInterval(id)
  }, [mode, targetMode, dynamicRunning, pauseMenu.isOpen])

  useEffect(() => {
    void getAllAttempts().then(setAttempts)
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
  }, [baseSeed, exerciseIndex, difficulty, assistLevel, adaptiveMode, mastery])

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

  const handleNext = () => {
    setOutcome(null)
    setExerciseIndex((i) => i + 1)
  }

  const handleDifficultyChange = (next: DifficultyLevel) => {
    setDifficulty(next)
    setOutcome(null)
    setExerciseIndex((i) => i + 1)
  }

  const correctedHistory = history.filter(
    (h): h is Exclude<ExerciseOutcome, 'timeout'> => h !== 'timeout',
  )

  return (
    <div className="absolute inset-0">
      <div className="absolute inset-0">
        <Scene cameraPreset="rear">
          {mode === 'static' ? (
            <>
              <Vehicle modelId={vehicleModel} orientation={exercise.startOrientation} />
              <TargetIndicator target={exercise.target} />
              <AxesHelpers
                world
                orientation={assistLevel === 'full' ? exercise.startOrientation : undefined}
              />
              <ExerciseSampler
                key={exerciseIndex}
                bindings={bindings}
                deadzone={deadzone}
                running={!pauseMenu.isOpen && outcome === null}
                timeLimitMs={exercise.timeLimitMs}
                onResolved={handleResolved}
              />
            </>
          ) : (
            <>
              <Vehicle modelId={vehicleModel} orientation={dynamicFrame.orientation} />
              <TargetIndicator target={dynamicTarget} />
              <DynamicRotationDriver
                key={dynamicResetKey}
                bindings={bindings}
                deadzone={deadzone}
                running={dynamicRunning && !pauseMenu.isOpen}
                rotationMode={rotationMode}
                speedMode={speedMode}
                rollRateDegPerSec={rollRateDegPerSec}
                rollDirection={rollDirection}
                jumpIntervalSec={rollRateDegPerSec}
                stepDegrees={STEP_DEGREES}
                stepTrigger={stepTrigger}
                target={dynamicTarget}
                angularToleranceDeg={DEFAULT_ANGULAR_TOLERANCE_DEG}
                onFrame={setDynamicFrame}
              />
            </>
          )}
        </Scene>
      </div>

      {pauseMenu.isOpen && (
        <div className="pointer-events-auto absolute inset-0 bg-black/40-[2px]" />
      )}
      {!pauseMenu.isOpen && mode === 'dynamic' && !dynamicRunning && (
        <div className="absolute bottom-4 left-4 rounded-lg bg-black/60 px-3 py-2 text-sm text-white">
          Rotation paused
        </div>
      )}
      {!pauseMenu.isOpen && (
        <button
          type="button"
          onClick={pauseMenu.open}
          className="pointer-events-auto absolute right-4 top-4 rounded-lg bg-black/60 px-4 py-2 text-sm text-white"
        >
          ☰ {controllerId ? controllerOptions(controllerId) : 'Options'}
        </button>
      )}
      <div className="pointer-events-none absolute inset-0">
        {pauseMenu.isOpen && (
          <div
            data-pad-scroll
            className={`${OVERLAY_CARD} absolute left-4 top-20 bottom-12 z-10 w-[calc(100%-2rem)] overflow-y-auto p-4 sm:left-6 sm:top-24 md:w-[min(26rem,calc(100%-24rem))]`}
          >
            <h1 className="text-lg font-semibold tracking-tight">
              Training: {mode === 'static' ? 'Static' : 'Dynamic'} Orientation
            </h1>
            <button
              data-pad-resume
              type="button"
              onClick={pauseMenu.close}
              className="mt-3 w-full rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white"
            >
              Resume training
            </button>
            <p className="mt-2 text-sm text-neutral-600">
              {mode === 'static'
                ? "Read the vehicle's orientation, then move the stick toward the highlighted target direction and release."
                : 'The vehicle keeps rolling; continuously adjust the stick to track the recommended input as the orientation changes.'}
            </p>

            <div data-pad-tabs className="mt-4 flex gap-2">
              {(['static', 'dynamic'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  aria-pressed={mode === m}
                  className={`rounded-md border px-3 py-1.5 text-sm capitalize ${
                    mode === m
                      ? 'border-neutral-900 bg-neutral-900 text-white'
                      : 'border-neutral-300 text-neutral-700'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>

            {mode === 'static' ? (
              <>
                <div className="mt-4 flex flex-wrap items-end gap-4">
                  <DifficultySelector value={difficulty} onChange={handleDifficultyChange} />
                  <label className="flex items-center gap-2 pb-0.5 text-sm text-neutral-700">
                    <input
                      type="checkbox"
                      checked={adaptiveMode}
                      onChange={(e) => setAdaptiveMode(e.target.checked)}
                    />
                    Adaptive mode
                  </label>
                </div>
                {adaptiveMode && (
                  <p className="mt-2 text-xs text-neutral-500">
                    Difficulty and target selection adjust automatically from your recent accuracy
                    (README §18); manual difficulty changes above still work as a starting point.
                  </p>
                )}
              </>
            ) : (
              <div className="mt-4">
                <DynamicControls
                  rotationMode={rotationMode}
                  onRotationModeChange={handleRotationModeChange}
                  rollRateDegPerSec={rollRateDegPerSec}
                  onRollRateChange={setRollRateDegPerSec}
                  rollDirection={rollDirection}
                  onRollDirectionChange={setRollDirection}
                  speedMode={speedMode}
                  onSpeedModeChange={setSpeedMode}
                  onStep={() => setStepTrigger((t) => t + 1)}
                  targetIndex={dynamicTargetIndex}
                  onTargetIndexChange={setDynamicTargetIndex}
                  targetMode={targetMode}
                  onTargetModeChange={setTargetMode}
                  running={dynamicRunning}
                  onToggleRunning={() => setDynamicRunning((r) => !r)}
                  onReset={handleDynamicReset}
                />
              </div>
            )}
          </div>
        )}

        <div
          data-pad-scroll
          className={`pointer-events-auto absolute right-4 top-20 bottom-12 w-[calc(100%-2rem)] max-w-xs flex-col gap-4 overflow-y-auto sm:right-6 sm:top-24 ${pauseMenu.isOpen ? 'hidden md:flex' : 'flex'}`}
        >
          {mode === 'static' ? (
            <>
              <div className={`${OVERLAY_CARD} shrink-0 p-4`}>
                <StickGuidance
                  assistLevel={assistLevel}
                  bindings={bindings}
                  deadzone={deadzone}
                  expected={exercise.expectedInput}
                  resolved={outcome !== null}
                  withinTolerance={
                    outcome !== null && outcome !== 'timeout' ? outcome.withinTolerance : undefined
                  }
                  onAdvance={handleNext}
                />

                {outcome ? (
                  <div data-pad-result className="mt-4">
                    <FeedbackPanel
                      outcome={outcome}
                      expected={exercise.expectedInput}
                      onNext={handleNext}
                    />
                  </div>
                ) : (
                  <p className="mt-4 text-center text-sm text-neutral-500">
                    Move the stick toward the target, then release.
                  </p>
                )}
              </div>

              <div className={`${OVERLAY_CARD} shrink-0`}>
                <SessionSummary history={correctedHistory} />
              </div>
            </>
          ) : (
            <div className={`${OVERLAY_CARD} shrink-0 p-4`}>
              <DynamicStats
                bindings={bindings}
                deadzone={deadzone}
                recommended={dynamicRecommended}
                elapsedMs={dynamicFrame.elapsedMs}
                withinToleranceMs={dynamicFrame.withinToleranceMs}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
