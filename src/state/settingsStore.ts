import type { FallRecoveryMode } from '@/physics/fallRecovery'
import type { DeadzoneMode } from '@/input/controlResponse'
import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { AssistLevel } from '@/engine/types'
import { DEFAULT_BINDINGS, type Bindings, type LogicalButtonAction } from '@/input/bindings'
import {
  DEFAULT_VEHICLE_SKIN,
  VEHICLE_AVAILABLE_SKINS,
  type VehicleSkin,
} from '@/constants/vehicleSkins'

export type VehicleModelId = 'brixen' | 'ryvex' | 'procedural'

export interface ControlSettings {
  /** Multiplier on ground steering stick input, applied in `src/three/carControls.ts`. */
  steeringSensitivity: number
  /** Multiplier on aerial pitch/yaw/roll stick input, applied in `src/three/carControls.ts`. */
  aerialSensitivity: number
  /** Use analog trigger pressure for acceleration and braking. */
  analogThrottle: boolean
  deadzoneMode: DeadzoneMode
  /**
   * RocketSim's own per-car `CarConfig::dodgeDeadzone` (default 0.5) — the
   * minimum combined stick deflection at the moment of a second jump press
   * for it to register as a directional dodge instead of a plain double
   * jump. Set directly on the physics engine (`engine.setCarDodgeDeadzone`),
   * never reimplemented at the input layer — see that method's doc comment.
   */
  dodgeDeadzone: number
}

export const DEFAULT_CONTROL_SETTINGS: ControlSettings = {
  steeringSensitivity: 1,
  aerialSensitivity: 1,
  analogThrottle: true,
  deadzoneMode: 'radial',
  dodgeDeadzone: 0.5,
}

export interface CameraSettings {
  /** Degrees. */
  fov: number
  /** RocketSim uu. */
  distance: number
  /** RocketSim uu. */
  height: number
  /** Degrees — downward tilt. */
  angle: number
  /** 0-1 — how rigidly the camera follows the car's travel/facing direction (1 = tightest). */
  stiffness: number
  /** Degrees/sec of azimuth/elevation change per full stick deflection. */
  swivelSpeed: number
  /** How quickly the swivel offset relaxes back to center once the stick is released. */
  transitionSpeed: number
  /** Enable camera shake effects. */
  cameraShake: boolean
  invertSwivel: boolean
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

export interface PracticeSettings {
  /** Disables native boost consumption without changing acceleration/duration behavior — never applied outside Practice. */
  infiniteBoost: boolean
  restoreBoostOnRespawn: boolean
  /** Spatial Movement and legacy maps only. Rings with platforms use fallRecoveryMode. */
  autoRespawnOnFall: boolean
  fallRecoveryMode: FallRecoveryMode
  fallRecoveryDelaySec: number
  showTimer: boolean
  showCheckpoints: boolean
  showTrajectory: boolean
  /** 0.25-2 — multiplies real elapsed time before it's accumulated into fixed physics ticks; 1 = 100%. */
  simulationSpeed: number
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
  simulationSpeed: 1,
}

export type EnvironmentQuality = 'minimal' | 'standard' | 'enhanced'

export interface AudioSettings {
  masterVolume: number
  engineVolume: number
  boostVolume: number
  windVolume: number
  movementVolume: number
  musicVolume: number
  musicEnabled: boolean
  shuffleMusic: boolean
}

export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  masterVolume: 1,
  engineVolume: 1,
  boostVolume: 1,
  windVolume: 1,
  movementVolume: 1,
  musicVolume: 0.25,
  musicEnabled: true,
  shuffleMusic: true,
}

function normalizeAudioSettings(input?: Partial<AudioSettings>): AudioSettings {
  const result = { ...DEFAULT_AUDIO_SETTINGS }
  const volumeKeys = [
    'masterVolume',
    'engineVolume',
    'boostVolume',
    'windVolume',
    'movementVolume',
    'musicVolume',
  ] as const
  for (const key of volumeKeys) {
    const value = input?.[key]
    if (typeof value === 'number' && Number.isFinite(value)) {
      result[key] = Math.max(0, Math.min(1, value))
    }
  }
  if (typeof input?.musicEnabled === 'boolean') result.musicEnabled = input.musicEnabled
  if (typeof input?.shuffleMusic === 'boolean') result.shuffleMusic = input.shuffleMusic
  return result
}

interface SettingsState {
  assistLevel: AssistLevel
  deadzone: number
  reducedMotion: boolean
  bindings: Bindings
  vehicleModel: VehicleModelId
  vehicleSkin: VehicleSkin
  controlSettings: ControlSettings
  cameraSettings: CameraSettings
  practiceSettings: PracticeSettings
  audioSettings: AudioSettings
  environmentQuality: EnvironmentQuality
  showHitbox: boolean
  showTriggerVolumes: boolean
  /** WebGL context creation attribute (`WebGLRenderer`'s `antialias`) — cannot change on an already-
   *  created context, so `Scene.tsx` only reads this at `<Canvas>` mount time; a change while a scene
   *  is already mounted takes effect the next time one mounts (next session/navigation), never by
   *  tearing down a live renderer mid-session. Defaults to `true`, matching `@react-three/fiber`'s own
   *  default `gl` config — so this setting's default preserves today's existing renderer behavior
   *  byte-for-byte for every user who never touches it. */
  antialiasing: boolean

  physicsInterpolation: boolean
  setAssistLevel: (level: AssistLevel) => void
  setDeadzone: (value: number) => void
  setReducedMotion: (value: boolean) => void
  setStickSide: (stick: Bindings['stick']) => void
  setButtonBinding: (action: LogicalButtonAction, buttonIndex: number) => void
  setKeyboardBinding: (action: LogicalButtonAction, key: string) => void
  setVehicleModel: (modelId: VehicleModelId) => void
  setVehicleSkin: (color: VehicleSkin) => void
  setControlSetting: <K extends keyof ControlSettings>(key: K, value: ControlSettings[K]) => void
  setCameraSetting: <K extends keyof CameraSettings>(key: K, value: CameraSettings[K]) => void
  setPracticeSetting: <K extends keyof PracticeSettings>(key: K, value: PracticeSettings[K]) => void
  setAudioSetting: <K extends keyof AudioSettings>(key: K, value: AudioSettings[K]) => void
  resetAudioSettings: () => void
  setEnvironmentQuality: (quality: EnvironmentQuality) => void
  setShowHitbox: (value: boolean) => void
  setShowTriggerVolumes: (value: boolean) => void
  setAntialiasing: (value: boolean) => void
  setPhysicsInterpolation: (value: boolean) => void
  resetToDefaults: () => void
}

const DEFAULT_STATE_SLICE = {
  assistLevel: 'full' as AssistLevel,
  deadzone: 0.15,
  reducedMotion: false,
  bindings: DEFAULT_BINDINGS,
  vehicleModel: 'brixen' as VehicleModelId,
  vehicleSkin: DEFAULT_VEHICLE_SKIN,
  controlSettings: DEFAULT_CONTROL_SETTINGS,
  cameraSettings: DEFAULT_CAMERA_SETTINGS,
  practiceSettings: DEFAULT_PRACTICE_SETTINGS,
  audioSettings: DEFAULT_AUDIO_SETTINGS,
  environmentQuality: 'enhanced' as EnvironmentQuality,
  showHitbox: false,
  showTriggerVolumes: false,
  antialiasing: true,
  physicsInterpolation: true,
}

/** Only current settings keys are hydrated; retired options are discarded. */
function mergeCameraSettings(
  current: CameraSettings,
  persisted?: Partial<CameraSettings>,
): CameraSettings {
  const result = { ...current }
  for (const key of Object.keys(DEFAULT_CAMERA_SETTINGS) as (keyof CameraSettings)[]) {
    const value = persisted?.[key]
    if (value !== undefined) Object.assign(result, { [key]: value })
  }
  return result
}

export const useSettingsStore = create<SettingsState>()(
  persist(
    (set) => ({
      ...DEFAULT_STATE_SLICE,
      setAssistLevel: (assistLevel) => set({ assistLevel }),
      setDeadzone: (deadzone) => set({ deadzone }),
      setReducedMotion: (reducedMotion) => set({ reducedMotion }),
      setStickSide: (stick) => set((state) => ({ bindings: { ...state.bindings, stick } })),
      setButtonBinding: (action, buttonIndex) =>
        set((state) => ({
          bindings: {
            ...state.bindings,
            buttons: {
              ...state.bindings.buttons,
              [action]: buttonIndex,
            },
          },
        })),
      setKeyboardBinding: (action, key) =>
        set((state) => ({
          bindings: {
            ...state.bindings,
            keyboardButtons: {
              ...state.bindings.keyboardButtons,
              [action]: key,
            },
          },
        })),
      setVehicleModel: (vehicleModel) =>
        set((state) => {
          const availableSkins: readonly VehicleSkin[] = VEHICLE_AVAILABLE_SKINS[vehicleModel]

          return {
            vehicleModel,
            vehicleSkin: availableSkins.includes(state.vehicleSkin)
              ? state.vehicleSkin
              : DEFAULT_VEHICLE_SKIN,
          }
        }),
      setVehicleSkin: (vehicleSkin) => set({ vehicleSkin: vehicleSkin }),
      setControlSetting: (key, value) =>
        set((state) => ({ controlSettings: { ...state.controlSettings, [key]: value } })),
      setCameraSetting: (key, value) =>
        set((state) => ({ cameraSettings: { ...state.cameraSettings, [key]: value } })),
      setPracticeSetting: (key, value) =>
        set((state) => ({ practiceSettings: { ...state.practiceSettings, [key]: value } })),
      setAudioSetting: (key, value) =>
        set((state) => ({
          audioSettings: normalizeAudioSettings({ ...state.audioSettings, [key]: value }),
        })),
      resetAudioSettings: () => set({ audioSettings: { ...DEFAULT_AUDIO_SETTINGS } }),
      setEnvironmentQuality: (environmentQuality) => set({ environmentQuality }),
      setShowHitbox: (showHitbox) => set({ showHitbox }),
      setShowTriggerVolumes: (showTriggerVolumes) => set({ showTriggerVolumes }),
      setAntialiasing: (antialiasing) => set({ antialiasing }),
      setPhysicsInterpolation: (physicsInterpolation) => set({ physicsInterpolation }),
      resetToDefaults: () => set({ ...DEFAULT_STATE_SLICE }),
    }),
    {
      name: 'AirDojo-settings',

      merge: (persisted, current) => {
        const persistedState = persisted as
          | (Partial<SettingsState> & {
              vehicleColor?: VehicleSkin
            })
          | undefined
        return {
          ...current,
          ...persistedState,
          vehicleSkin:
            persistedState?.vehicleSkin ?? persistedState?.vehicleColor ?? current.vehicleSkin,
          bindings: {
            ...current.bindings,
            ...persistedState?.bindings,
            buttons: {
              ...current.bindings.buttons,
              ...persistedState?.bindings?.buttons,
            },
            keyboardButtons: {
              ...current.bindings.keyboardButtons,
              ...persistedState?.bindings?.keyboardButtons,
            },
          },
          controlSettings: {
            ...current.controlSettings,
            ...persistedState?.controlSettings,
            analogThrottle:
              typeof persistedState?.controlSettings?.analogThrottle === 'boolean'
                ? persistedState.controlSettings.analogThrottle
                : current.controlSettings.analogThrottle,
            deadzoneMode:
              persistedState?.controlSettings?.deadzoneMode === 'axial' ||
              persistedState?.controlSettings?.deadzoneMode === 'radial'
                ? persistedState.controlSettings.deadzoneMode
                : current.controlSettings.deadzoneMode,
          },
          cameraSettings: mergeCameraSettings(
            current.cameraSettings,
            persistedState?.cameraSettings,
          ),
          practiceSettings: {
            ...current.practiceSettings,
            ...persistedState?.practiceSettings,
          },
          audioSettings: normalizeAudioSettings({
            ...current.audioSettings,
            ...persistedState?.audioSettings,
          }),
        }
      },
    },
  ),
)
