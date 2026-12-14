import { mulberry32 } from '@/engine/exerciseGenerator'
import { IDENTITY_ORIENTATION } from '@/engine/orientation'
import { computeAngularErrorDeg } from '@/engine/validation'
import type {
  AssistLevel,
  DifficultyLevel,
  Exercise,
  ExerciseResult,
  Vector3Tuple,
} from '@/engine/types'
import type { CarControlsInput, CarTelemetry } from './engine'

const DODGE_CARDINAL_DEG = [0, 90, 180, 270]
const DODGE_DIAGONAL_DEG = [45, 135, 225, 315]

const DODGE_ANGULAR_TOLERANCE_DEG: Record<DifficultyLevel, number> = {
  cardinal: 25,
  diagonal: 20,
  arbitrary: 15,
}

/** 0deg = forward (scene -Z), clockwise-positive — same stick-space convention `computeAngularErrorDeg` already uses. */
function directionForAngleDeg(angleDeg: number): Vector3Tuple {
  const rad = (angleDeg * Math.PI) / 180
  return [Math.sin(rad), 0, -Math.cos(rad)]
}

function angleDegFor(difficulty: DifficultyLevel, rand: () => number): number {
  switch (difficulty) {
    case 'cardinal':
      return DODGE_CARDINAL_DEG[Math.floor(rand() * DODGE_CARDINAL_DEG.length)] ?? 0
    case 'diagonal':
      return (
        [...DODGE_CARDINAL_DEG, ...DODGE_DIAGONAL_DEG][
          Math.floor(rand() * (DODGE_CARDINAL_DEG.length + DODGE_DIAGONAL_DEG.length))
        ] ?? 0
      )
    case 'arbitrary':
      return rand() * 360
  }
}

export interface GenerateDodgeExerciseOptions {
  seed: number
  difficulty: DifficultyLevel
  assistLevel?: AssistLevel
  timeLimitMs?: number
}

const DEFAULT_DODGE_TIME_LIMIT_MS = 2500

/** Deterministically generates one dodge-direction exercise from a seed — same reproducibility guarantee as `generateExercise`. */
export function generateDodgeExercise(options: GenerateDodgeExerciseOptions): Exercise {
  const rand = mulberry32(options.seed)
  const angleDeg = angleDegFor(options.difficulty, rand)
  const direction = directionForAngleDeg(angleDeg)

  return {
    id: `${options.seed}:double-input:${options.difficulty}`,
    seed: options.seed,
    category: 'double-input',
    startOrientation: IDENTITY_ORIENTATION,
    target: {
      kind: 'world-space',
      vector: direction,
    },
    expectedInput: { x: direction[0], y: direction[2] },
    difficulty: options.difficulty,
    angularToleranceDeg: DODGE_ANGULAR_TOLERANCE_DEG[options.difficulty],
    assistLevel: options.assistLevel ?? 'full',
    timeLimitMs: options.timeLimitMs ?? DEFAULT_DODGE_TIME_LIMIT_MS,
  }
}

/** What actually happened, for UI feedback — richer than `ExerciseResult`'s generic shape alone can say. */
export type DodgeOutcomeDetail = 'dodged' | 'plain-double-jump' | 'landed-early' | 'timeout'

export interface DodgeOutcome {
  result: ExerciseResult
  detail: DodgeOutcomeDetail
}

export interface DodgeTrackingState {
  resolved: boolean
  firstJumpAtMs: number | null
  prevTelemetry: CarTelemetry | null
  prevJump: boolean
}

export const INITIAL_DODGE_TRACKING: DodgeTrackingState = {
  resolved: false,
  firstJumpAtMs: null,
  prevTelemetry: null,
  prevJump: false,
}

function horizontal(v: Vector3Tuple): { x: number; y: number } {
  return { x: v[0], y: v[2] }
}

/** Shared `ExerciseResult` builder — used both by `advanceDodgeTracking`'s own resolutions and `buildDodgeTimeoutOutcome`'s externally-forced one. */
function buildDodgeResult(
  exercise: Exercise,
  sessionId: string,
  nowMs: number,
  firstJumpAtMs: number | null,
  angularErrorDeg: number,
  firstInputXZ: Vector3Tuple,
): ExerciseResult {
  return {
    exerciseId: exercise.id,
    sessionId,
    timestampMs: nowMs,
    firstInput: {
      x: firstInputXZ[0],
      y: firstInputXZ[2],
      atMs: nowMs,
    },
    corrections: [],
    angularErrorDeg,
    withinTolerance: angularErrorDeg <= exercise.angularToleranceDeg,
    reactionTimeMs: nowMs - (firstJumpAtMs ?? nowMs),
    assistLevel: exercise.assistLevel,
  }
}

/**
 * Forces a `'timeout'` outcome once `exercise.timeLimitMs` has elapsed with
 * no resolution yet — `advanceDodgeTracking` itself never times out on its
 * own (see its doc comment on why), so the caller (`DodgeExerciseDriver.tsx`)
 * calls this once it notices the deadline has passed.
 */
export function buildDodgeTimeoutOutcome(
  state: DodgeTrackingState,
  exercise: Exercise,
  sessionId: string,
  nowMs: number,
): DodgeOutcome {
  return {
    result: buildDodgeResult(exercise, sessionId, nowMs, state.firstJumpAtMs, 180, [0, 0, 0]),
    detail: 'timeout',
  }
}

/**
 * Advances the dodge-tracking state machine by one physics tick — called
 * from `DodgeExerciseDriver.tsx`'s frame loop with the just-stepped
 * telemetry and the controls that produced it. Returns the same state
 * (no-op) once already resolved; a caller should stop calling this and
 * start a new exercise instead.
 *
 * Deliberately does NOT special-case RocketSim's own `DOUBLEJUMP_MAX_DELAY`
 * window — if the player waits too long, the real engine simply never sets
 * `hasDoubleJumped`/`isFlipping` for their press (silently ignored, matching
 * real Rocket League), so this state machine just keeps waiting until the
 * exercise's own `timeLimitMs` expires. No reimplementation of a timing rule
 * the engine itself already enforces.
 */
export function advanceDodgeTracking(
  state: DodgeTrackingState,
  exercise: Exercise,
  telemetry: CarTelemetry,
  controls: CarControlsInput,
  nowMs: number,
  sessionId: string,
): {
  state: DodgeTrackingState
  outcome: DodgeOutcome | null
} {
  if (state.resolved) return { state, outcome: null }

  const prev = state.prevTelemetry
  const jumpPressedEdge = controls.jump && !state.prevJump
  const nextState: DodgeTrackingState = {
    ...state,
    prevTelemetry: telemetry,
    prevJump: controls.jump,
  }

  function resolve(
    angularErrorDeg: number,
    firstInputXZ: Vector3Tuple,
    detail: DodgeOutcomeDetail,
  ) {
    const result = buildDodgeResult(
      exercise,
      sessionId,
      nowMs,
      state.firstJumpAtMs,
      angularErrorDeg,
      firstInputXZ,
    )
    return { state: { ...nextState, resolved: true }, outcome: { result, detail } }
  }

  // Landed before ever completing a dodge attempt — a clear, honest miss
  // rather than letting the state machine keep waiting on solid ground.
  if (prev && !prev.isOnGround && telemetry.isOnGround && telemetry.hasDoubleJumped === false) {
    return resolve(180, [0, 0, 0], 'landed-early')
  }

  if (state.firstJumpAtMs == null) {
    if (jumpPressedEdge) nextState.firstJumpAtMs = nowMs
    return { state: nextState, outcome: null }
  }

  // A dodge was just triggered this tick: compare the real resulting
  // horizontal velocity change against the target direction.
  if (prev && !prev.isFlipping && telemetry.isFlipping) {
    const before = horizontal(prev.linearVelocity)
    const after = horizontal(telemetry.linearVelocity)
    const delta: Vector3Tuple = [after.x - before.x, 0, after.y - before.y]
    const mag = Math.hypot(delta[0], delta[2])
    if (mag < 1e-3) {
      // Degenerate (shouldn't normally happen if isFlipping just became
      // true), but avoid feeding a zero vector into the angle formula.
      return resolve(180, [0, 0, 0], 'dodged')
    }
    const normalized: Vector3Tuple = [delta[0] / mag, 0, delta[2] / mag]
    const angularErrorDeg = computeAngularErrorDeg(exercise.expectedInput, {
      x: normalized[0],
      y: normalized[2],
    })
    return resolve(angularErrorDeg, normalized, 'dodged')
  }

  // A second jump registered but stayed a plain double jump — the player's
  // combined stick deflection never reached RocketSim's dodge deadzone.
  if (prev && !prev.hasDoubleJumped && telemetry.hasDoubleJumped && !telemetry.isFlipping) {
    return resolve(180, [0, 0, 0], 'plain-double-jump')
  }

  return { state: nextState, outcome: null }
}
