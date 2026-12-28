import { DEFAULT_DEADZONE } from '@/constants/inputDefaults'
import { DEFAULT_BINDINGS } from '@/input/bindings'
import { DEFAULT_VEHICLE_SKIN } from '@/constants/vehicleSkins'
import { DEFAULT_VIDEO_SETTINGS } from './videoSettings'
import type {
  AudioSettings,
  CameraSettings,
  ControlSettings,
  PracticeSettings,
  SettingsPreferences,
  VehicleModelId,
} from './settingsTypes'

export const DEFAULT_VEHICLE_MODEL: VehicleModelId = 'brixen'

export const DEFAULT_CONTROL_SETTINGS: ControlSettings = {
  steeringSensitivity: 1,
  aerialSensitivity: 1,
  analogThrottle: true,
  deadzoneMode: 'radial',
  dodgeDeadzone: 0.5,
}

export const DEFAULT_CAMERA_SETTINGS: CameraSettings = {
  fov: 110,
  distance: 270,
  height: 100,
  angle: -3,
  stiffness: 0.4,
  swivelSpeed: 5,
  transitionSpeed: 1.2,
  cameraShake: false,
  invertSwivel: false,
}

export const DEFAULT_PRACTICE_SETTINGS: PracticeSettings = {
  infiniteBoost: true,
  restoreBoostOnRespawn: true,
  autoRespawnOnFall: true,
  fallRecoveryMode: 'ask',
  fallRecoveryDelaySec: 1,
  showTimer: true,
  showCheckpoints: true,
  showTrajectory: false,
  goalReplayEnabled: true,
  goalReplayDelay: 2,
  goalReplaySeconds: 5,
  simulationSpeed: 1,
}

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  masterVolume: 1,
  engineVolume: 1,
  boostVolume: 1,
  windVolume: 1,
  movementVolume: 1,
  menuVolume: 0.45,
  musicVolume: 0.25,
  musicEnabled: true,
  shuffleMusic: true,
}

export const DEFAULT_TRAINING_ASSISTS: SettingsPreferences['trainingAssists'] = {
  enabled: false,
  ball: false,
  vehicle: 'off',
  interception: false,
  shot: false,
  ballSeconds: 3,
  vehicleSeconds: 2,
  opacity: 1,
  size: 1,
}

export const DEFAULT_GENERAL_SETTINGS = {
  assistLevel: 'full',
  deadzone: DEFAULT_DEADZONE,
  reducedMotion: false,
  environmentQuality: 'enhanced',
  showHitbox: false,
  showTriggerVolumes: false,
  antialiasing: true,
  physicsInterpolation: true,
} as const

/** Each store initialization and reset owns fresh nested objects. */
export function createDefaultSettings(): SettingsPreferences {
  return {
    ...DEFAULT_GENERAL_SETTINGS,
    trainingAssists: { ...DEFAULT_TRAINING_ASSISTS },
    bindings: {
      ...DEFAULT_BINDINGS,
      buttons: { ...DEFAULT_BINDINGS.buttons },
      keyboardButtons: { ...DEFAULT_BINDINGS.keyboardButtons },
    },
    vehicleModel: DEFAULT_VEHICLE_MODEL,
    vehicleSkin: DEFAULT_VEHICLE_SKIN,
    controlSettings: { ...DEFAULT_CONTROL_SETTINGS },
    cameraSettings: { ...DEFAULT_CAMERA_SETTINGS },
    practiceSettings: { ...DEFAULT_PRACTICE_SETTINGS },
    audioSettings: { ...DEFAULT_AUDIO_SETTINGS },
    videoSettings: { ...DEFAULT_VIDEO_SETTINGS },
  }
}
