import { beforeEach, describe, expect, it } from 'vitest'
import { SETTINGS_STORAGE_KEY } from '@/persistence/storageKeys'
import { useSettingsStore } from '@/state/settingsStore'
import { createDefaultSettings } from '../settingsDefaults'
import { SETTINGS_VERSION } from '../settingsMigrations'
import { selectSettingsPreferences } from '../settingsPersistence'

describe('settings persistence integration', () => {
  beforeEach(() => {
    localStorage.clear()
    useSettingsStore.getState().resetToDefaults()
  })

  it('rehydrates a version-zero snapshot and saves it in the current format', async () => {
    localStorage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({
        version: 0,
        state: {
          vehicleModel: 'ryvex',
          vehicleColor: 'blue',
          antialiasing: false,
          cameraSettings: { fov: 95 },
          practiceSettings: { simulationSpeed: 0, infiniteBoost: false },
          bindings: { buttons: { jump: 19 }, keyboardButtons: { jump: 'Mouse4' } },
        },
      }),
    )
    await useSettingsStore.persist.rehydrate()
    expect(useSettingsStore.getState()).toMatchObject({
      vehicleModel: 'ryvex',
      vehicleSkin: 'blue',
      antialiasing: false,
      cameraSettings: { fov: 95 },
      practiceSettings: { simulationSpeed: 0.25, infiniteBoost: false },
      bindings: { buttons: { jump: 19 }, keyboardButtons: { jump: 'Mouse4' } },
    })
    const saved = JSON.parse(localStorage.getItem(SETTINGS_STORAGE_KEY)!)
    expect(saved.version).toBe(SETTINGS_VERSION)
    expect(saved.state).toEqual(selectSettingsPreferences(useSettingsStore.getState()))
  })

  it('hydrates unversioned older snapshots and drops unknown properties', async () => {
    localStorage.setItem(
      SETTINGS_STORAGE_KEY,
      JSON.stringify({
        state: { deadzone: 0.24, vehicleColor: 'blue', resetToDefaults: null, obsolete: true },
      }),
    )
    await useSettingsStore.persist.rehydrate()
    expect(useSettingsStore.getState().deadzone).toBe(0.24)
    expect(useSettingsStore.getState().vehicleSkin).toBe('blue')
    expect(typeof useSettingsStore.getState().resetToDefaults).toBe('function')
    expect(useSettingsStore.getState()).not.toHaveProperty('obsolete')
  })

  it('validates setters and leaves unrelated preferences unchanged', () => {
    const store = useSettingsStore.getState()
    store.setCameraSetting('fov', 200)
    store.setCameraSetting('fov', NaN)
    store.setControlSetting('steeringSensitivity', -1)
    store.setPracticeSetting('simulationSpeed', 0)
    store.setPracticeSetting('fallRecoveryDelaySec', Infinity)
    store.setDeadzone(2)
    store.setButtonBinding('jump', -1)
    // @ts-expect-error Runtime input can be invalid even if the public API is typed.
    store.setControlSetting('deadzoneMode', 'legacy')
    // @ts-expect-error Reject non-boolean values from untyped callers.
    store.setPhysicsInterpolation('false')
    // @ts-expect-error Reject unknown action names.
    store.setKeyboardBinding('unknown', 'j')
    expect(selectSettingsPreferences(useSettingsStore.getState())).toEqual({
      ...createDefaultSettings(),
      deadzone: 0.5,
      cameraSettings: { ...createDefaultSettings().cameraSettings, fov: 130 },
      controlSettings: { ...createDefaultSettings().controlSettings, steeringSensitivity: 0.5 },
      practiceSettings: { ...createDefaultSettings().practiceSettings, simulationSpeed: 0.25 },
    })
  })

  it('persists and restores current preferences, including binding and vehicle choices', async () => {
    const store = useSettingsStore.getState()
    store.setVehicleModel('ryvex')
    store.setVehicleSkin('blue')
    store.setKeyboardBinding('jump', 'Mouse4')
    store.setVideoSetting('fpsLimit', 120)
    store.setAudioSetting('musicVolume', 0.8)
    const expected = selectSettingsPreferences(useSettingsStore.getState())
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY)!
    store.resetToDefaults()
    localStorage.setItem(SETTINGS_STORAGE_KEY, raw)
    await useSettingsStore.persist.rehydrate()
    expect(selectSettingsPreferences(useSettingsStore.getState())).toEqual(expected)
    expect(JSON.parse(raw).version).toBe(SETTINGS_VERSION)
    expect(JSON.parse(raw).state).not.toHaveProperty('setVehicleModel')
  })
})
