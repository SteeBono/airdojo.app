import {
  DEFAULT_VEHICLE_SKIN,
  VEHICLE_AVAILABLE_SKINS,
  type VehicleSkin,
} from '@/constants/vehicleSkins'
import { isValidKeyboardBinding } from '@/input/keyboardBinding'
import type { Bindings, KeyboardAction, LogicalButtonAction } from '@/input/bindings'
import {
  AUDIO_LIMITS,
  CAMERA_LIMITS,
  CONTROL_LIMITS,
  DEADZONE_MODES,
  FALL_RECOVERY_MODES,
  PRACTICE_LIMITS,
  TRAINING_ASSIST_LIMITS,
  type NumericLimit,
} from './settingsLimits'
import type {
  AudioSettings,
  CameraSettings,
  ControlSettings,
  PracticeSettings,
  TrainingAssists,
  VehicleModelId,
} from './settingsTypes'

export function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {}
}

/** Preserve in-range precision; the slider step is a UI affordance, not a migration rule. */
export function boundedNumber(
  value: unknown,
  fallback: number,
  { min, max }: NumericLimit,
): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.max(min, Math.min(max, value))
    : fallback
}

export function booleanValue(value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

export function choice<T extends string>(value: unknown, options: readonly T[], fallback: T): T {
  return options.find((option) => option === value) ?? fallback
}

/** Only known keys can enter a settings group. Strings require an explicit enum. */
function normalizeGroup<T extends object>(
  current: T,
  input: unknown,
  limits: Partial<Record<keyof T, NumericLimit>>,
  choices: Partial<Record<keyof T, readonly string[]>> = {},
): T {
  const saved = asRecord(input)
  const result = { ...current }
  for (const key of Object.keys(current) as (keyof T & string)[]) {
    if (!Object.hasOwn(saved, key)) continue
    const value = saved[key]
    const previous = current[key]
    const limit = limits[key]
    const options = choices[key]
    if (typeof previous === 'number' && limit) {
      Object.assign(result, { [key]: boundedNumber(value, previous, limit) })
    } else if (typeof previous === 'boolean') {
      Object.assign(result, { [key]: booleanValue(value, previous) })
    } else if (typeof previous === 'string' && options) {
      Object.assign(result, { [key]: choice(value, options, previous) })
    }
  }
  return result
}

export function normalizeTrainingAssists(
  current: TrainingAssists,
  input: unknown,
): TrainingAssists {
  const next = normalizeGroup(current, input, TRAINING_ASSIST_LIMITS, {
    vehicle: ['off', 'passive', 'current', 'comparison'],
  })
  for (const key of ['ballSeconds', 'vehicleSeconds'] as const) {
    next[key] = Math.round(next[key] * 2) / 2
  }
  if (!next.ball && !next.shot && !next.interception && next.vehicle === 'off') {
    if (asRecord(input).enabled === true) {
      next.ball = true
      next.vehicle = 'current'
    } else next.enabled = false
  }
  return next
}

export const normalizeControlSettings = (
  current: ControlSettings,
  input: unknown,
): ControlSettings =>
  normalizeGroup(current, input, CONTROL_LIMITS, { deadzoneMode: DEADZONE_MODES })
export const normalizeCameraSettings = (current: CameraSettings, input: unknown): CameraSettings =>
  normalizeGroup(current, input, CAMERA_LIMITS)
export const normalizePracticeSettings = (
  current: PracticeSettings,
  input: unknown,
): PracticeSettings => {
  const next = normalizeGroup(current, input, PRACTICE_LIMITS, {
    fallRecoveryMode: FALL_RECOVERY_MODES,
  })
  // Earlier profiles (and the training benchmark) used zero as the Off value.
  if (asRecord(input).goalReplaySeconds === 0) {
    next.goalReplayEnabled = false
    next.goalReplaySeconds = current.goalReplaySeconds
  }
  return next
}
export const normalizeAudioSettings = (current: AudioSettings, input: unknown): AudioSettings =>
  normalizeGroup(current, input, AUDIO_LIMITS)

export function isVehicleModel(value: unknown): value is VehicleModelId {
  return typeof value === 'string' && Object.hasOwn(VEHICLE_AVAILABLE_SKINS, value)
}

export function validVehicleSkin(model: VehicleModelId, value: unknown): VehicleSkin {
  const available: readonly VehicleSkin[] = VEHICLE_AVAILABLE_SKINS[model]
  return (
    available.find((skin) => skin === value) ??
    available.find((skin) => skin === DEFAULT_VEHICLE_SKIN) ??
    available[0] ??
    DEFAULT_VEHICLE_SKIN
  )
}

export function isButtonIndex(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0
}

export function isKeyboardBinding(value: unknown): value is string {
  return typeof value === 'string' && isValidKeyboardBinding(value)
}

export function normalizeBindings(current: Bindings, input: unknown): Bindings {
  const saved = asRecord(input)
  const buttons = { ...current.buttons }
  const keyboardButtons = { ...current.keyboardButtons }
  const savedButtons = asRecord(saved.buttons)
  const savedKeys = asRecord(saved.keyboardButtons)
  for (const action of Object.keys(buttons) as LogicalButtonAction[]) {
    const value = savedButtons[action]
    if (isButtonIndex(value)) buttons[action] = value
  }
  for (const action of Object.keys(keyboardButtons) as KeyboardAction[]) {
    const value = savedKeys[action]
    if (isKeyboardBinding(value)) keyboardButtons[action] = value
  }
  return { stick: choice(saved.stick, ['left', 'right'], current.stick), buttons, keyboardButtons }
}
