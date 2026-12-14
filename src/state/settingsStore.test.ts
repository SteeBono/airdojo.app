import { beforeEach, describe, expect, it } from 'vitest'
import {
  DEFAULT_AUDIO_SETTINGS,
  DEFAULT_CAMERA_SETTINGS,
  DEFAULT_CONTROL_SETTINGS,
  DEFAULT_PRACTICE_SETTINGS,
  useSettingsStore,
} from './settingsStore'

describe('useSettingsStore', () => {
  beforeEach(() => {
    localStorage.clear()
    useSettingsStore.persist.clearStorage()
  })

  it('audio volumes are independent, clamped and resettable', () => {
    const store = useSettingsStore.getState()
    store.resetAudioSettings()
    store.setAudioSetting('engineVolume', 0.4)
    store.setAudioSetting('masterVolume', 2)
    store.setAudioSetting('windVolume', -1)
    store.setAudioSetting('musicEnabled', false)
    expect(useSettingsStore.getState().audioSettings).toEqual({
      ...DEFAULT_AUDIO_SETTINGS,
      engineVolume: 0.4,
      windVolume: 0,
      musicEnabled: false,
    })
    store.resetToDefaults()
    expect(useSettingsStore.getState().audioSettings).toEqual(DEFAULT_AUDIO_SETTINGS)
  })

  it('backfills partial persisted audio settings and clamps invalid volumes', () => {
    const store = useSettingsStore.getState()
    store.resetAudioSettings()
    const merge = useSettingsStore.persist.getOptions().merge!
    const merged = merge(
      { audioSettings: { musicVolume: 0.4, boostVolume: 5 } },
      useSettingsStore.getState(),
    )
    expect(merged.audioSettings).toEqual({ ...DEFAULT_AUDIO_SETTINGS, musicVolume: 0.4 })
    expect(merge({}, useSettingsStore.getState()).audioSettings).toEqual(DEFAULT_AUDIO_SETTINGS)
  })

  it('defaults match the camera preset', () => {
    expect(useSettingsStore.getState().cameraSettings).toEqual(DEFAULT_CAMERA_SETTINGS)
    expect(DEFAULT_CAMERA_SETTINGS).toEqual({
      fov: 110,
      distance: 270,
      height: 100,
      angle: -3,
      stiffness: 0.4,
      swivelSpeed: 5,
      transitionSpeed: 1.2,
      cameraShake: false,
      invertSwivel: false,
    })
  })

  it('setControlSetting/setCameraSetting/setPracticeSetting update only the targeted key', () => {
    useSettingsStore.getState().setControlSetting('dodgeDeadzone', 0.8)
    useSettingsStore.getState().setCameraSetting('fov', 95)
    useSettingsStore.getState().setPracticeSetting('infiniteBoost', false)

    const state = useSettingsStore.getState()
    expect(state.controlSettings.dodgeDeadzone).toBe(0.8)
    expect(state.controlSettings.steeringSensitivity).toBe(
      DEFAULT_CONTROL_SETTINGS.steeringSensitivity,
    )
    expect(state.cameraSettings.fov).toBe(95)
    expect(state.cameraSettings.distance).toBe(DEFAULT_CAMERA_SETTINGS.distance)
    expect(state.practiceSettings.infiniteBoost).toBe(false)
    expect(state.practiceSettings.showTimer).toBe(DEFAULT_PRACTICE_SETTINGS.showTimer)
  })

  it('discards retired camera options and migrates an old stick response', () => {
    const store = useSettingsStore.getState()
    store.resetToDefaults()
    const merge = useSettingsStore.persist.getOptions().merge!
    const result = merge(
      {
        cameraSettings: { useLegacyBallCamera: true, fov: 100 },
        controlSettings: { deadzoneMode: 'legacy' },
      },
      useSettingsStore.getState(),
    )
    expect(result.cameraSettings).toEqual({ ...DEFAULT_CAMERA_SETTINGS, fov: 100 })
    expect(result.controlSettings.deadzoneMode).toBe('radial')
    expect(result.controlSettings.analogThrottle).toBe(true)
    expect(
      merge(
        {
          controlSettings: {
            deadzoneMode: 'axial',
            analogThrottle: false,
          },
          physicsInterpolation: false,
          environmentQuality: 'minimal',
        },
        useSettingsStore.getState(),
      ),
    ).toMatchObject({
      controlSettings: {
        deadzoneMode: 'axial',
        analogThrottle: false,
      },
      physicsInterpolation: false,
      environmentQuality: 'minimal',
    })
  })

  it('resetToDefaults restores every setting, including bindings, to their defaults', () => {
    useSettingsStore.getState().setCameraSetting('fov', 60)
    useSettingsStore.getState().setDeadzone(0.4)
    useSettingsStore.getState().setButtonBinding('jump', 9)

    useSettingsStore.getState().resetToDefaults()

    const state = useSettingsStore.getState()
    expect(state.cameraSettings).toEqual(DEFAULT_CAMERA_SETTINGS)
    expect(state.deadzone).toBe(0.15)
    expect(state.bindings.buttons.jump).toBe(0)
  })

  it('merge() backfills missing nested settings objects from current defaults (persisted state)', () => {
    const persistConfig = useSettingsStore.persist.getOptions()
    const merge = persistConfig.merge as (persisted: unknown, current: unknown) => unknown

    // Simulates a localStorage blob saved before controlSettings/cameraSettings/practiceSettings existed.
    const prehistoricPersisted = {
      assistLevel: 'full',
      deadzone: 0.2,
      reducedMotion: false,
      bindings: useSettingsStore.getState().bindings,
      vehicleModel: 'procedural',
    }

    const merged = merge(prehistoricPersisted, useSettingsStore.getState()) as {
      deadzone: number
      controlSettings: unknown
      cameraSettings: unknown
      practiceSettings: unknown
    }

    expect(merged.deadzone).toBe(0.2) // persisted value preserved
    expect(merged.controlSettings).toEqual(DEFAULT_CONTROL_SETTINGS) // backfilled
    expect(merged.cameraSettings).toEqual(DEFAULT_CAMERA_SETTINGS)
    expect(merged.practiceSettings).toEqual(DEFAULT_PRACTICE_SETTINGS)
  })

  it('antialiasing defaults to true and physicsInterpolation defaults to true', () => {
    const state = useSettingsStore.getState()
    expect(state.antialiasing).toBe(true)
    expect(state.physicsInterpolation).toBe(true)
  })

  it('setAntialiasing/setPhysicsInterpolation update only their own key', () => {
    useSettingsStore.getState().setAntialiasing(false)
    useSettingsStore.getState().setPhysicsInterpolation(false)

    const state = useSettingsStore.getState()
    expect(state.antialiasing).toBe(false)
    expect(state.physicsInterpolation).toBe(false)
    // Unrelated settings untouched.
    expect(state.environmentQuality).toBe('enhanced')
  })

  it('resetToDefaults restores antialiasing/physicsInterpolation to their defaults', () => {
    useSettingsStore.getState().setAntialiasing(false)
    useSettingsStore.getState().setPhysicsInterpolation(false)

    useSettingsStore.getState().resetToDefaults()

    const state = useSettingsStore.getState()
    expect(state.antialiasing).toBe(true)
    expect(state.physicsInterpolation).toBe(true)
  })

  it('merge() backfills antialiasing/physicsInterpolation from current defaults for an older persisted blob', () => {
    const persistConfig = useSettingsStore.persist.getOptions()
    const merge = persistConfig.merge as (persisted: unknown, current: unknown) => unknown

    const prePhase5Persisted = {
      assistLevel: 'full',
      deadzone: 0.2,
      environmentQuality: 'enhanced',
    }

    const merged = merge(prePhase5Persisted, useSettingsStore.getState()) as {
      environmentQuality: string
      antialiasing: boolean
      physicsInterpolation: boolean
    }

    expect(merged.environmentQuality).toBe('enhanced') // persisted value preserved
    expect(merged.antialiasing).toBe(true) // backfilled default
    expect(merged.physicsInterpolation).toBe(true) // backfilled default
  })
})
