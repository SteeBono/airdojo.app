import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { DEFAULT_BINDINGS } from '@/input/bindings'
import { SETTINGS_STORAGE_KEY } from '@/persistence/storageKeys'
import { normalizeVideoSettings } from './videoSettings'
import {
  createDefaultSettings,
  DEFAULT_AUDIO_SETTINGS,
  DEFAULT_VEHICLE_MODEL,
} from './settingsDefaults'
import { ASSIST_LEVELS, DEADZONE_LIMIT, ENVIRONMENT_QUALITIES } from './settingsLimits'
import { settingsPersistence } from './settingsPersistence'
import {
  booleanValue,
  boundedNumber,
  choice,
  isButtonIndex,
  isKeyboardBinding,
  isVehicleModel,
  normalizeAudioSettings,
  normalizeCameraSettings,
  normalizeControlSettings,
  normalizePracticeSettings,
  normalizeTrainingAssists,
  validVehicleSkin,
} from './settingsValidation'
import type { SettingsState } from './settingsTypes'

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      ...createDefaultSettings(),
      setTrainingAssists: (patch) =>
        set((state) => ({
          trainingAssists: normalizeTrainingAssists(state.trainingAssists, patch),
        })),
      toggleTrainingAssists: () =>
        set((state) => ({
          trainingAssists: normalizeTrainingAssists(state.trainingAssists, {
            enabled: !state.trainingAssists.enabled,
          }),
        })),
      setAssistLevel: (assistLevel) =>
        set((state) => ({ assistLevel: choice(assistLevel, ASSIST_LEVELS, state.assistLevel) })),
      setDeadzone: (deadzone) =>
        set((state) => ({ deadzone: boundedNumber(deadzone, state.deadzone, DEADZONE_LIMIT) })),
      setReducedMotion: (reducedMotion) =>
        set((state) => ({ reducedMotion: booleanValue(reducedMotion, state.reducedMotion) })),
      setStickSide: (stick) =>
        set((state) => ({
          bindings: {
            ...state.bindings,
            stick: choice(stick, ['left', 'right'], state.bindings.stick),
          },
        })),
      setButtonBinding: (action, buttonIndex) => {
        if (!Object.hasOwn(DEFAULT_BINDINGS.buttons, action) || !isButtonIndex(buttonIndex)) return
        set((state) => ({
          bindings: {
            ...state.bindings,
            buttons: {
              ...state.bindings.buttons,
              [action]: buttonIndex,
            },
          },
        }))
      },
      setKeyboardBinding: (action, key) => {
        if (!Object.hasOwn(DEFAULT_BINDINGS.keyboardButtons, action) || !isKeyboardBinding(key))
          return
        set((state) => ({
          bindings: {
            ...state.bindings,
            keyboardButtons: {
              ...state.bindings.keyboardButtons,
              [action]: key,
            },
          },
        }))
      },
      resetGamepadBindings: () =>
        set((state) => ({
          bindings: { ...state.bindings, buttons: { ...DEFAULT_BINDINGS.buttons } },
        })),
      resetKeyboardBindings: () =>
        set((state) => ({
          bindings: {
            ...state.bindings,
            keyboardButtons: { ...DEFAULT_BINDINGS.keyboardButtons },
          },
        })),
      setVehicleModel: (vehicleModel) =>
        set((state) => {
          const model = isVehicleModel(vehicleModel) ? vehicleModel : DEFAULT_VEHICLE_MODEL
          return {
            vehicleModel: model,
            vehicleSkin: validVehicleSkin(model, state.vehicleSkin),
          }
        }),
      setVehicleSkin: (vehicleSkin) =>
        set((state) => ({ vehicleSkin: validVehicleSkin(state.vehicleModel, vehicleSkin) })),
      setControlSetting: (key, value) =>
        set((state) => ({
          controlSettings: normalizeControlSettings(state.controlSettings, { [key]: value }),
        })),
      setCameraSetting: (key, value) =>
        set((state) => ({
          cameraSettings: normalizeCameraSettings(state.cameraSettings, { [key]: value }),
        })),
      setPracticeSetting: (key, value) =>
        set((state) => ({
          practiceSettings: normalizePracticeSettings(state.practiceSettings, { [key]: value }),
        })),
      setAudioSetting: (key, value) =>
        set((state) => ({
          audioSettings: normalizeAudioSettings(state.audioSettings, { [key]: value }),
        })),
      setVideoSetting: (key, value) =>
        set((state) => ({
          videoSettings: normalizeVideoSettings({ ...state.videoSettings, [key]: value }),
        })),
      resetAudioSettings: () => set({ audioSettings: { ...DEFAULT_AUDIO_SETTINGS } }),
      setEnvironmentQuality: (environmentQuality) =>
        set((state) => ({
          environmentQuality: choice(
            environmentQuality,
            ENVIRONMENT_QUALITIES,
            state.environmentQuality,
          ),
        })),
      setShowHitbox: (showHitbox) =>
        set((state) => ({ showHitbox: booleanValue(showHitbox, state.showHitbox) })),
      setShowTriggerVolumes: (showTriggerVolumes) =>
        set((state) => ({
          showTriggerVolumes: booleanValue(showTriggerVolumes, state.showTriggerVolumes),
        })),
      setAntialiasing: (antialiasing) =>
        set((state) => ({ antialiasing: booleanValue(antialiasing, state.antialiasing) })),
      setPhysicsInterpolation: (physicsInterpolation) =>
        set((state) => ({
          physicsInterpolation: booleanValue(physicsInterpolation, state.physicsInterpolation),
        })),
      resetToDefaults: () => set(createDefaultSettings()),
    }),
    {
      name: SETTINGS_STORAGE_KEY,
      ...settingsPersistence,
    },
  ),
)
