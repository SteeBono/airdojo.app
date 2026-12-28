import type { FallRecoveryMode } from '@/physics/fallRecovery'
import type { DeadzoneMode } from '@/input/controlResponse'
import type { AssistLevel } from '@/engine/types'
import type { Bindings, KeyboardAction, LogicalButtonAction } from '@/input/bindings'
import type { VEHICLE_AVAILABLE_SKINS, VehicleSkin } from '@/constants/vehicleSkins'
import type { VideoSettings } from './videoSettings'

export type VehicleModelId = keyof typeof VEHICLE_AVAILABLE_SKINS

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

export interface PracticeSettings {
  goalReplayEnabled: boolean
  goalReplayDelay: number
  goalReplaySeconds: number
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

export type EnvironmentQuality = 'minimal' | 'standard' | 'enhanced'

export interface AudioSettings {
  masterVolume: number
  engineVolume: number
  boostVolume: number
  windVolume: number
  movementVolume: number
  menuVolume: number
  musicVolume: number
  musicEnabled: boolean
  shuffleMusic: boolean
}

export interface TrainingAssists {
  enabled: boolean
  ball: boolean
  vehicle: 'off' | 'passive' | 'current' | 'comparison'
  interception: boolean
  shot: boolean
  ballSeconds: number
  vehicleSeconds: number
  opacity: number
  size: number
}

export interface SettingsPreferences {
  trainingAssists: TrainingAssists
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
  videoSettings: VideoSettings
  environmentQuality: EnvironmentQuality
  showHitbox: boolean
  showTriggerVolumes: boolean
  /** WebGL context creation option; picked up on the next GameCanvas mount. */
  antialiasing: boolean

  physicsInterpolation: boolean
}

export interface SettingsState extends SettingsPreferences {
  setTrainingAssists: (patch: Partial<TrainingAssists>) => void
  toggleTrainingAssists: () => void
  setAssistLevel: (level: AssistLevel) => void
  setDeadzone: (value: number) => void
  setReducedMotion: (value: boolean) => void
  setStickSide: (stick: Bindings['stick']) => void
  setButtonBinding: (action: LogicalButtonAction, buttonIndex: number) => void
  setKeyboardBinding: (action: KeyboardAction, key: string) => void
  resetGamepadBindings: () => void
  resetKeyboardBindings: () => void
  setVehicleModel: (modelId: VehicleModelId) => void
  setVehicleSkin: (color: VehicleSkin) => void
  setControlSetting: <K extends keyof ControlSettings>(key: K, value: ControlSettings[K]) => void
  setCameraSetting: <K extends keyof CameraSettings>(key: K, value: CameraSettings[K]) => void
  setPracticeSetting: <K extends keyof PracticeSettings>(key: K, value: PracticeSettings[K]) => void
  setAudioSetting: <K extends keyof AudioSettings>(key: K, value: AudioSettings[K]) => void
  setVideoSetting: <K extends keyof VideoSettings>(key: K, value: VideoSettings[K]) => void
  resetAudioSettings: () => void
  setEnvironmentQuality: (quality: EnvironmentQuality) => void
  setShowHitbox: (value: boolean) => void
  setShowTriggerVolumes: (value: boolean) => void
  setAntialiasing: (value: boolean) => void
  setPhysicsInterpolation: (value: boolean) => void
  resetToDefaults: () => void
}
