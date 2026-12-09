import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { keyboardManager } from './keyboardFallback'

function dispatch(type: 'keydown' | 'keyup', key: string, code: string): void {
  window.dispatchEvent(new KeyboardEvent(type, { key, code }))
}

describe('keyboard fallback held-key tracking', () => {
  beforeEach(() => {
    keyboardManager.start()
  })
  afterEach(() => {
    keyboardManager.stop()
  })

  it('releases a letter key held down with Shift even if Shift is released first', () => {
    // Regression: keydown while Shift is held reports e.key 'V', but once
    // Shift is released first, the matching keyup reports lowercase 'v'.
    // Removal must key off e.code, not e.key, or the press never clears.
    dispatch('keydown', 'Shift', 'ShiftLeft')
    dispatch('keydown', 'V', 'KeyV')
    expect(keyboardManager.getSnapshot().buttons.accelerate).toBe(true)

    dispatch('keyup', 'Shift', 'ShiftLeft')
    dispatch('keyup', 'v', 'KeyV')
    expect(keyboardManager.getSnapshot().buttons.accelerate).toBe(false)
  })

  it('releases a letter key held down with Shift when V is released before Shift', () => {
    dispatch('keydown', 'Shift', 'ShiftLeft')
    dispatch('keydown', 'V', 'KeyV')
    expect(keyboardManager.getSnapshot().buttons.accelerate).toBe(true)

    dispatch('keyup', 'V', 'KeyV')
    dispatch('keyup', 'Shift', 'ShiftLeft')
    expect(keyboardManager.getSnapshot().buttons.accelerate).toBe(false)
    expect(keyboardManager.getSnapshot().buttons.boost).toBe(false)
  })

  it('tracks Ctrl/Alt modifier combinations independently without sticking', () => {
    dispatch('keydown', 'Control', 'ControlLeft')
    dispatch('keydown', 'r', 'KeyR')
    expect(keyboardManager.getSnapshot().buttons.reset).toBe(true)

    dispatch('keyup', 'Control', 'ControlLeft')
    dispatch('keyup', 'r', 'KeyR')
    expect(keyboardManager.getSnapshot().buttons.reset).toBe(false)

    dispatch('keydown', 'Alt', 'AltLeft')
    dispatch('keydown', 'c', 'KeyC')
    expect(keyboardManager.getSnapshot().buttons.reverse).toBe(true)
    dispatch('keyup', 'Alt', 'AltLeft')
    dispatch('keyup', 'c', 'KeyC')
    expect(keyboardManager.getSnapshot().buttons.reverse).toBe(false)
  })

  it('keeps unrelated held keys pressed when one key releases', () => {
    dispatch('keydown', 'Shift', 'ShiftLeft')
    dispatch('keydown', 'v', 'KeyV')
    dispatch('keydown', 'w', 'KeyW')
    expect(keyboardManager.getSnapshot().buttons.accelerate).toBe(true)
    expect(keyboardManager.getSnapshot().stick.y).toBeGreaterThan(0)

    dispatch('keyup', 'V', 'KeyV')
    expect(keyboardManager.getSnapshot().buttons.accelerate).toBe(false)
    expect(keyboardManager.getSnapshot().buttons.boost).toBe(true)
    expect(keyboardManager.getSnapshot().stick.y).toBeGreaterThan(0)
  })

  it('clears all held keys on window blur', () => {
    dispatch('keydown', 'Shift', 'ShiftLeft')
    dispatch('keydown', 'V', 'KeyV')
    expect(keyboardManager.getSnapshot().buttons.accelerate).toBe(true)

    window.dispatchEvent(new Event('blur'))
    expect(keyboardManager.getSnapshot().buttons.accelerate).toBe(false)
    expect(keyboardManager.getSnapshot().buttons.boost).toBe(false)
  })

  it('tolerates repeated keydown (OS key-repeat) without affecting release', () => {
    dispatch('keydown', 'Shift', 'ShiftLeft')
    dispatch('keydown', 'V', 'KeyV')
    dispatch('keydown', 'V', 'KeyV')
    dispatch('keydown', 'V', 'KeyV')
    expect(keyboardManager.getSnapshot().buttons.accelerate).toBe(true)

    dispatch('keyup', 'Shift', 'ShiftLeft')
    dispatch('keyup', 'v', 'KeyV')
    expect(keyboardManager.getSnapshot().buttons.accelerate).toBe(false)
  })
})
