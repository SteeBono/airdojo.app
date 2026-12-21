import { beforeEach, describe, it, expect } from 'vitest'
import { useSettingsStore } from '@/state/settingsStore'
import { DEFAULT_TRAINING_ASSISTS } from '../settingsDefaults'
import { normalizePreferences, selectSettingsPreferences } from '../settingsPersistence'

describe('training assist preferences', () => {
  const read = () => useSettingsStore.getState()
  beforeEach(() => read().resetToDefaults())
  it('starts disabled and preserves the previous selection across toggles', () => {
    expect(read().trainingAssists).toEqual(DEFAULT_TRAINING_ASSISTS)
    read().toggleTrainingAssists()
    expect(read().trainingAssists).toMatchObject({ enabled: true, ball: true, vehicle: 'current' })
    read().setTrainingAssists({
      vehicle: 'comparison',
      shot: true,
      interception: true,
      ball: false,
      size: 1.5,
    })
    const selected = read().trainingAssists
    read().toggleTrainingAssists()
    expect(read().trainingAssists).toEqual({ ...selected, enabled: false })
    read().toggleTrainingAssists()
    expect(read().trainingAssists).toEqual(selected)
    read().setTrainingAssists({ vehicle: 'off', shot: false, interception: false })
    expect(read().trainingAssists.enabled).toBe(false)
  })
  it('fills only missing settings for old saves and sanitizes invalid values', () => {
    const old = normalizePreferences({
      bindings: { buttons: { jump: 12 }, keyboardButtons: { jump: 'j' } },
    })
    expect(old.trainingAssists).toEqual(DEFAULT_TRAINING_ASSISTS)
    expect(old.bindings.buttons).toMatchObject({ jump: 12, trainingAssists: 10 })
    expect(old.bindings.keyboardButtons).toMatchObject({ jump: 'j', trainingAssists: 'p' })
    const restored = normalizePreferences({
      trainingAssists: {
        vehicle: 'bad',
        shot: 1,
        ballSeconds: 1.6,
        vehicleSeconds: 99,
        size: NaN,
        opacity: -1,
        unknown: 1,
      },
    })
    expect(restored.trainingAssists).toEqual({
      ...DEFAULT_TRAINING_ASSISTS,
      ballSeconds: 1.5,
      vehicleSeconds: 3,
      opacity: 0.15,
    })
  })
  it('persists custom bindings, durations and a hidden selection, then resets them', () => {
    read().setButtonBinding('trainingAssists', 8)
    read().setKeyboardBinding('trainingAssists', 'u')
    read().setTrainingAssists({
      shot: true,
      vehicleSeconds: 1,
      ballSeconds: 2.5,
      size: 2,
      opacity: 0.55,
    })
    const saved = selectSettingsPreferences(read())
    expect(normalizePreferences(saved)).toEqual(saved)
    read().resetToDefaults()
    expect(read().trainingAssists).toEqual(DEFAULT_TRAINING_ASSISTS)
    expect(read().bindings.buttons.trainingAssists).toBe(10)
  })
})
