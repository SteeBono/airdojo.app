/** Compatibility entry point; settings implementation lives in ./settings. */
export { useSettingsStore } from './settings/settingsStore'
export {
  DEFAULT_AUDIO_SETTINGS,
  DEFAULT_CAMERA_SETTINGS,
  DEFAULT_CONTROL_SETTINGS,
  DEFAULT_PRACTICE_SETTINGS,
} from './settings/settingsDefaults'
export type {
  AudioSettings,
  CameraSettings,
  ControlSettings,
  EnvironmentQuality,
  PracticeSettings,
  VehicleModelId,
} from './settings/settingsTypes'
