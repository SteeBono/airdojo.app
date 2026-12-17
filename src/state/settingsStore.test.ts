import { beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_BINDINGS } from '@/input/bindings'
import { DEFAULT_VIDEO_SETTINGS } from './videoSettings'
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

  it('persists video settings, normalizes invalid values and resets defaults', () => {
    const store = useSettingsStore.getState()
    store.resetToDefaults()
    expect(useSettingsStore.getState().videoSettings).toEqual(DEFAULT_VIDEO_SETTINGS)
    store.setVideoSetting('fpsLimit', 120)
    store.setVideoSetting('renderScale', 75)
    store.setVideoSetting('showFps', false)
    store.setVideoSetting('ultraLight', true)
    store.setVideoSetting('adaptiveResolution', true)
    const saved = {
      fpsLimit: 120,
      renderScale: 75,
      showFps: false,
      ultraLight: true,
      adaptiveResolution: true,
    }
    expect(useSettingsStore.getState().videoSettings).toEqual(saved)
    store.setAudioSetting('engineVolume', 0.4)
    expect(useSettingsStore.getState().videoSettings).toEqual(saved)
    const merge = useSettingsStore.persist.getOptions().merge!
    store.resetToDefaults()
    expect(merge({ videoSettings: saved }, useSettingsStore.getState()).videoSettings).toEqual(
      saved,
    )
    expect(
      merge(
        { videoSettings: { fpsLimit: -10, renderScale: 999, showFps: 'false' } },
        useSettingsStore.getState(),
      ).videoSettings,
    ).toEqual(DEFAULT_VIDEO_SETTINGS)
    store.resetToDefaults()
    expect(useSettingsStore.getState().videoSettings).toEqual(DEFAULT_VIDEO_SETTINGS)
  })

  it('audio volumes are independent, clamped and resettable', () => {
    const store = useSettingsStore.getState()
    store.resetAudioSettings()
    store.setAudioSetting('engineVolume', 0.4)
    store.setAudioSetting('masterVolume', 2)
    store.setAudioSetting('windVolume', -1)
    store.setAudioSetting('musicEnabled', false)
    store.setAudioSetting('menuVolume', 0.2)
    expect(useSettingsStore.getState().audioSettings).toEqual({
      ...DEFAULT_AUDIO_SETTINGS,
      engineVolume: 0.4,
      windVolume: 0,
      musicEnabled: false,
      menuVolume: 0.2,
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

  it('recovers a removed vehicle and skin without discarding valid preferences', () => {
    useSettingsStore.getState().resetToDefaults()
    const merge = useSettingsStore.persist.getOptions().merge!
    const result = merge(
      { vehicleModel: 'removed-car', vehicleSkin: 'removed-skin', antialiasing: false },
      useSettingsStore.getState(),
    )
    expect(result.vehicleModel).toBe('brixen')
    expect(result.vehicleSkin).toBe('orange')
    expect(result.antialiasing).toBe(false)
    expect(typeof result.resetToDefaults).toBe('function')
  })

  it('keeps a supported model and migrates a supported old color', () => {
    useSettingsStore.getState().resetToDefaults()
    const merge = useSettingsStore.persist.getOptions().merge!
    const result = merge(
      { vehicleModel: 'ryvex', vehicleColor: 'blue' },
      useSettingsStore.getState(),
    )
    expect(result.vehicleModel).toBe('ryvex')
    expect(result.vehicleSkin).toBe('blue')
  })

  it('ignores malformed values, unknown keys and stored method names', () => {
    useSettingsStore.getState().resetToDefaults()
    const merge = useSettingsStore.persist.getOptions().merge!
    const result = merge(
      {
        vehicleModel: '__proto__',
        vehicleSkin: 'unknown',
        environmentQuality: 'ultra',
        antialiasing: 'false',
        cameraSettings: { fov: 'broken', removedOption: true },
        bindings: { stick: 'missing', buttons: { jump: -1 }, keyboardButtons: { jump: '' } },
        resetToDefaults: null,
      },
      useSettingsStore.getState(),
    )
    expect(result.vehicleModel).toBe('brixen')
    expect(result.vehicleSkin).toBe('orange')
    expect(result.environmentQuality).toBe('enhanced')
    expect(result.antialiasing).toBe(true)
    expect(result.cameraSettings).toEqual(DEFAULT_CAMERA_SETTINGS)
    expect(result.bindings.stick).toBe('left')
    expect(result.bindings.buttons.jump).toBe(0)
    expect(result.bindings.keyboardButtons.jump).toBe('Mouse2')
    expect(typeof result.resetToDefaults).toBe('function')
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

describe('keyboard and mouse preferences', () => {
  beforeEach(() => useSettingsStore.getState().resetToDefaults())

  it('updates an untouched previous default profile without changing gamepad bindings', () => {
    const old = {
      rollLeft: 'q',
      rollRight: 'e',
      powerslide: 'z',
      freeAirRoll: 'z',
      accelerate: 'v',
      boost: 'Shift',
      reverse: 'c',
      jump: ' ',
      reset: 'r',
      respawn: 'b',
      rearView: 'f',
      ballCam: 't',
      ballOnRoof: '1',
      ballInFront: '2',
      ballPass: '3',
      ballLaunch: '4',
    }
    const merge = useSettingsStore.persist.getOptions().merge!
    const result = merge(
      { bindings: { keyboardButtons: old, buttons: { jump: 6 } } },
      useSettingsStore.getState(),
    )
    expect(result.bindings.keyboardButtons).toEqual(DEFAULT_BINDINGS.keyboardButtons)
    expect(result.bindings.buttons.jump).toBe(6)
    const custom = merge(
      { bindings: { keyboardButtons: { ...old, jump: 'j' } } },
      useSettingsStore.getState(),
    )
    expect(custom.bindings.keyboardButtons.jump).toBe('j')
    expect(custom.bindings.keyboardButtons.accelerate).toBe('v')
  })

  it('persists physical keys, directions and mouse buttons, and resets keyboard only', () => {
    const store = useSettingsStore.getState()
    store.setKeyboardBinding('jump', 'Mouse4')
    store.setKeyboardBinding('steerLeft', 'Code:KeyJ')
    store.setButtonBinding('jump', 6)
    store.setKeyboardBinding('boost', 'Code:Escape')
    expect(useSettingsStore.getState().bindings.keyboardButtons.jump).toBe('Mouse4')
    expect(useSettingsStore.getState().bindings.keyboardButtons.steerLeft).toBe('Code:KeyJ')
    expect(useSettingsStore.getState().bindings.keyboardButtons.boost).toBe('Mouse0')
    store.resetKeyboardBindings()
    expect(useSettingsStore.getState().bindings.keyboardButtons).toEqual(
      DEFAULT_BINDINGS.keyboardButtons,
    )
    expect(useSettingsStore.getState().bindings.buttons.jump).toBe(6)
    store.resetToDefaults()
  })
})
