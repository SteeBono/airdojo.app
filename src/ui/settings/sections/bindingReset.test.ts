import { afterEach, describe, expect, it } from 'vitest'
import { DEFAULT_BINDINGS } from '@/input/bindings'
import { useSettingsStore } from '@/state/settingsStore'

describe('restore gamepad button defaults', () => {
  afterEach(() => useSettingsStore.getState().resetToDefaults())
  it('does not reset keyboard, driving stick or sensitivity', () => {
    const store = useSettingsStore.getState()
    store.resetToDefaults()
    store.setKeyboardBinding('boost', 'Mouse4')
    store.setButtonBinding('boost', 5)
    store.setStickSide('right')
    store.setControlSetting('steeringSensitivity', 1.5)
    store.resetGamepadBindings()
    const updated = useSettingsStore.getState()
    expect(updated.bindings.buttons).toEqual(DEFAULT_BINDINGS.buttons)
    expect(updated.bindings.keyboardButtons.boost).toBe('Mouse4')
    expect(updated.bindings.stick).toBe('right')
    expect(updated.controlSettings.steeringSensitivity).toBe(1.5)
  })
})
