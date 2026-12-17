import { DEFAULT_DEADZONE } from '@/constants/inputDefaults'
import type { Exercise, ExerciseResult, TimedInput } from './types'

function magnitude(input: { x: number; y: number }): number {
  return Math.hypot(input.x, input.y)
}

function angleDeg(input: { x: number; y: number }): number {
  return (Math.atan2(input.x, input.y) * 180) / Math.PI
}

function angularDifferenceDeg(a: number, b: number): number {
  let diff = Math.abs(a - b) % 360
  if (diff > 180) diff = 360 - diff
  return diff
}

/**
 * Angular distance (degrees) between two stick vectors, in stick space (0°
 * = straight up, clockwise-positive). Shared by `validateAttempt` and the
 * live Stick Guidance overlay (`src/pages/Practice/modes/air-roll/StickGuidance.tsx`) so
 * both report the exact same number instead of two slightly different
 * implementations of the same formula.
 */
export function computeAngularErrorDeg(
  a: { x: number; y: number },
  b: { x: number; y: number },
): number {
  return angularDifferenceDeg(angleDeg(a), angleDeg(b))
}

export interface ValidationOptions {
  deadzone?: number
  /** Minimum ms the stick must stay past the deadzone before counting as the first intentional input. */
  minHoldMs?: number
}

/**
 * Pure validation: given an exercise and a stream of raw, timestamped stick
 * samples (already deadzone/Y-flip-adjusted by the input layer), determines
 * the player's first intentional input, subsequent corrections, angular
 * error, and whether the attempt is within tolerance.
 *
 * Does not know about Dexie, React, or Three.js.
 */
export function validateAttempt(
  exercise: Exercise,
  samples: TimedInput[],
  sessionId: string,
  options: ValidationOptions = {},
): ExerciseResult | null {
  const deadzone = options.deadzone ?? DEFAULT_DEADZONE
  const minHoldMs = options.minHoldMs ?? 50

  const intentional = samples.filter((s) => magnitude(s) >= deadzone)
  if (intentional.length === 0) return null

  const firstSample = intentional[0]
  if (!firstSample) return null

  // Require the deflection to be sustained for minHoldMs to avoid counting a
  // single noisy sample as the player's deliberate first input.
  let firstInput = firstSample
  for (let i = 0; i < intentional.length; i++) {
    const candidate = intentional[i]
    if (!candidate) continue
    const sustainedUntil = candidate.atMs + minHoldMs
    const stillAboveDeadzone = intentional
      .slice(i)
      .every((s) => s.atMs > sustainedUntil || magnitude(s) >= deadzone)
    if (stillAboveDeadzone) {
      firstInput = candidate
      break
    }
  }

  const corrections = intentional.filter((s) => s.atMs > firstInput.atMs)
  const angularErrorDeg = computeAngularErrorDeg(exercise.expectedInput, firstInput)

  const exerciseStartMs = samples[0]?.atMs ?? firstInput.atMs

  return {
    exerciseId: exercise.id,
    sessionId,
    timestampMs: firstInput.atMs,
    firstInput,
    corrections,
    angularErrorDeg,
    withinTolerance: angularErrorDeg <= exercise.angularToleranceDeg,
    reactionTimeMs: firstInput.atMs - exerciseStartMs,
    assistLevel: exercise.assistLevel,
  }
}
