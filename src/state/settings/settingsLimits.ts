import type {
  AudioSettings,
  CameraSettings,
  ControlSettings,
  PracticeSettings,
  TrainingAssists,
} from './settingsTypes'

export interface NumericLimit {
  min: number
  max: number
  step: number
}

export type KeysOfType<T, V> = {
  [K in keyof T]-?: T[K] extends V ? K : never
}[keyof T]

type NumericLimits<T> = Record<KeysOfType<T, number>, NumericLimit>

export const TRAINING_ASSIST_LIMITS = {
  ballSeconds: { min: 1, max: 3, step: 0.5 },
  vehicleSeconds: { min: 1, max: 3, step: 0.5 },
  opacity: { min: 0.15, max: 1, step: 0.05 },
  size: { min: 0.5, max: 2, step: 0.1 },
} as const satisfies NumericLimits<TrainingAssists>

export const DEADZONE_LIMIT = { min: 0, max: 0.5, step: 0.01 } as const
export const CONTROL_LIMITS = {
  steeringSensitivity: { min: 0.5, max: 2, step: 0.05 },
  aerialSensitivity: { min: 0.5, max: 2, step: 0.05 },
  dodgeDeadzone: { min: 0, max: 1, step: 0.05 },
} as const satisfies NumericLimits<ControlSettings>
export const CAMERA_LIMITS = {
  fov: { min: 60, max: 130, step: 1 },
  distance: { min: 100, max: 400, step: 5 },
  height: { min: 0, max: 250, step: 5 },
  angle: { min: -20, max: 10, step: 0.5 },
  stiffness: { min: 0, max: 1, step: 0.05 },
  swivelSpeed: { min: 1, max: 10, step: 0.5 },
  transitionSpeed: { min: 0.1, max: 3, step: 0.1 },
} as const satisfies NumericLimits<CameraSettings>
export const PRACTICE_LIMITS = {
  goalReplayDelay: { min: 0, max: 4, step: 0.5 },
  goalReplaySeconds: { min: 1, max: 10, step: 1 },
  fallRecoveryDelaySec: { min: 0, max: 10, step: 0.5 },
  simulationSpeed: { min: 0.25, max: 2, step: 0.05 },
} as const satisfies NumericLimits<PracticeSettings>
export const VOLUME_LIMIT = { min: 0, max: 1, step: 0.01 } as const
export const AUDIO_LIMITS = {
  masterVolume: VOLUME_LIMIT,
  engineVolume: VOLUME_LIMIT,
  boostVolume: VOLUME_LIMIT,
  windVolume: VOLUME_LIMIT,
  movementVolume: VOLUME_LIMIT,
  menuVolume: VOLUME_LIMIT,
  musicVolume: VOLUME_LIMIT,
} as const satisfies NumericLimits<AudioSettings>

export const ASSIST_LEVELS = ['full', 'direction-only', 'on-error', 'delayed', 'none'] as const
export const ENVIRONMENT_QUALITIES = ['minimal', 'standard', 'enhanced'] as const
export const DEADZONE_MODES = ['axial', 'radial'] as const
export const FALL_RECOVERY_MODES = ['ask', 'automatic', 'manual'] as const
