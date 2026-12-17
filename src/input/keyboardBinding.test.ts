import { afterEach, describe, expect, it, vi } from 'vitest'
import { bindingMatches, formatKeyboardBinding, keyboardBindingFromEvent } from './keyboardBinding'
import { listenForKeyboardBinding } from './useKeyboardBindingCapture'

let cleanup: (() => void) | undefined

afterEach(() => {
  cleanup?.()
  cleanup = undefined
})

describe('keyboard and mouse binding capture', () => {
  it('stores physical key codes and reserves Escape for menus', () => {
    expect(keyboardBindingFromEvent(new KeyboardEvent('keydown', { key: 'R', code: 'KeyR' }))).toBe(
      'Code:KeyR',
    )
    expect(bindingMatches('Code:KeyR', 'r', 'KeyR')).toBe(true)
    expect(
      keyboardBindingFromEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape' })),
    ).toBe(null)
    expect(formatKeyboardBinding('Mouse3')).toBe('Mouse 4 (Back)')
    expect(formatKeyboardBinding('Code:Numpad1')).toBe('Numpad1')
  })

  it('captures a side button and cancels the browser mouse sequence', () => {
    const assign = vi.fn()
    cleanup = listenForKeyboardBinding('jump', assign, vi.fn())
    for (const type of ['mousedown', 'mouseup', 'auxclick', 'contextmenu']) {
      const event = new MouseEvent(type, { button: 3, bubbles: true, cancelable: true })
      window.dispatchEvent(event)
      expect(event.defaultPrevented).toBe(true)
    }
    expect(assign).toHaveBeenCalledWith('jump', 'Mouse3')
  })

  it('captures the left or right mouse click without activating the underlying UI', () => {
    for (const button of [0, 2]) {
      const assign = vi.fn()
      const stop = listenForKeyboardBinding('boost', assign, vi.fn())
      for (const type of ['mousedown', 'mouseup', 'click', 'contextmenu']) {
        const event = new MouseEvent(type, { button, bubbles: true, cancelable: true })
        window.dispatchEvent(event)
        expect(event.defaultPrevented).toBe(true)
      }
      expect(assign).toHaveBeenCalledWith('boost', `Mouse${button}`)
      stop()
    }
  })

  it('cancels capture with Escape instead of binding it', () => {
    const assign = vi.fn()
    const finish = vi.fn()
    cleanup = listenForKeyboardBinding('boost', assign, finish)
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', cancelable: true }),
    )
    expect(assign).not.toHaveBeenCalled()
    expect(finish).toHaveBeenCalledWith(null)
  })
})
