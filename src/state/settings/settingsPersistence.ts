import { normalizeVideoSettings } from './videoSettings'
import { DEFAULT_VEHICLE_MODEL, createDefaultSettings } from './settingsDefaults'
import { ASSIST_LEVELS, DEADZONE_LIMIT, ENVIRONMENT_QUALITIES } from './settingsLimits'
import { migrateLegacySettings, migrateSettings, SETTINGS_VERSION } from './settingsMigrations'
import {
  asRecord,
  booleanValue,
  boundedNumber,
  choice,
  isVehicleModel,
  normalizeAudioSettings,
  normalizeBindings,
  normalizeCameraSettings,
  normalizeControlSettings,
  normalizePracticeSettings,
  normalizeTrainingAssists,
  validVehicleSkin,
} from './settingsValidation'
import type { SettingsPreferences, SettingsState } from './settingsTypes'

/** Persist preferences only, never actions or future runtime state. */
export function selectSettingsPreferences(state: SettingsPreferences): SettingsPreferences {
  return {
    trainingAssists: state.trainingAssists,
    assistLevel: state.assistLevel,
    deadzone: state.deadzone,
    reducedMotion: state.reducedMotion,
    bindings: state.bindings,
    vehicleModel: state.vehicleModel,
    vehicleSkin: state.vehicleSkin,
    controlSettings: state.controlSettings,
    cameraSettings: state.cameraSettings,
    practiceSettings: state.practiceSettings,
    audioSettings: state.audioSettings,
    videoSettings: state.videoSettings,
    environmentQuality: state.environmentQuality,
    showHitbox: state.showHitbox,
    showTriggerVolumes: state.showTriggerVolumes,
    antialiasing: state.antialiasing,
    physicsInterpolation: state.physicsInterpolation,
  }
}

export function normalizePreferences(
  input: unknown,
  current = createDefaultSettings(),
): SettingsPreferences {
  const saved = migrateLegacySettings(input)
  const vehicleModel = isVehicleModel(saved.vehicleModel)
    ? saved.vehicleModel
    : saved.vehicleModel === undefined
      ? current.vehicleModel
      : DEFAULT_VEHICLE_MODEL
  return {
    trainingAssists: normalizeTrainingAssists(current.trainingAssists, saved.trainingAssists),
    assistLevel: choice(saved.assistLevel, ASSIST_LEVELS, current.assistLevel),
    deadzone: boundedNumber(saved.deadzone, current.deadzone, DEADZONE_LIMIT),
    reducedMotion: booleanValue(saved.reducedMotion, current.reducedMotion),
    bindings: normalizeBindings(current.bindings, saved.bindings),
    vehicleModel,
    vehicleSkin: validVehicleSkin(vehicleModel, saved.vehicleSkin ?? current.vehicleSkin),
    controlSettings: normalizeControlSettings(current.controlSettings, saved.controlSettings),
    cameraSettings: normalizeCameraSettings(current.cameraSettings, saved.cameraSettings),
    practiceSettings: normalizePracticeSettings(current.practiceSettings, saved.practiceSettings),
    audioSettings: normalizeAudioSettings(current.audioSettings, saved.audioSettings),
    videoSettings: normalizeVideoSettings({
      ...current.videoSettings,
      ...asRecord(saved.videoSettings),
    }),
    environmentQuality: choice(
      saved.environmentQuality,
      ENVIRONMENT_QUALITIES,
      current.environmentQuality,
    ),
    showHitbox: booleanValue(saved.showHitbox, current.showHitbox),
    showTriggerVolumes: booleanValue(saved.showTriggerVolumes, current.showTriggerVolumes),
    antialiasing: booleanValue(saved.antialiasing, current.antialiasing),
    physicsInterpolation: booleanValue(saved.physicsInterpolation, current.physicsInterpolation),
  }
}

export const settingsPersistence = {
  version: SETTINGS_VERSION,
  partialize: selectSettingsPreferences,
  migrate: (input: unknown, version: number) =>
    normalizePreferences(migrateSettings(input, version)),
  merge: (input: unknown, current: SettingsState): SettingsState => ({
    ...current,
    ...normalizePreferences(input, current),
  }),
}
