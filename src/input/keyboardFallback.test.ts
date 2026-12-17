import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { DEFAULT_BINDINGS } from './bindings'
import { keyboardManager } from './keyboardFallback'
import { combineInput } from './combinedInput'
import type { GamepadSnapshot } from './gamepad'

function key(type: 'keydown' | 'keyup', value: string, code: string): void {
  window.dispatchEvent(new KeyboardEvent(type, { key: value, code }))
}

function mouse(type: 'mousedown' | 'mouseup', button: number): void {
  window.dispatchEvent(new MouseEvent(type, { button }))
}

let surface: HTMLDivElement

describe('keyboard and mouse held-state tracking', () => {
  beforeEach(() => {
    surface = document.createElement('div')
    surface.setAttribute('data-gameplay-input', '')
    document.body.append(surface)
    keyboardManager.configure(DEFAULT_BINDINGS)
    keyboardManager.start()
  })
  afterEach(() => {
    keyboardManager.stop()
    surface.remove()
  })

  it('releases a shifted letter by physical code even if Shift releases first', () => {
    key('keydown', 'Shift', 'ShiftLeft')
    key('keydown', 'W', 'KeyW')
    expect(keyboardManager.getSnapshot().buttons.accelerate).toBe(true)
    expect(keyboardManager.getSnapshot().buttons.powerslide).toBe(true)
    key('keyup', 'Shift', 'ShiftLeft')
    key('keyup', 'w', 'KeyW')
    expect(keyboardManager.getSnapshot().buttons.accelerate).toBe(false)
    expect(keyboardManager.getSnapshot().buttons.powerslide).toBe(false)
  })

  it('releases a shifted letter before Shift and preserves the other held key', () => {
    key('keydown', 'Shift', 'ShiftLeft')
    key('keydown', 'W', 'KeyW')
    key('keyup', 'W', 'KeyW')
    expect(keyboardManager.getSnapshot().buttons.accelerate).toBe(false)
    expect(keyboardManager.getSnapshot().buttons.powerslide).toBe(true)
    key('keyup', 'Shift', 'ShiftLeft')
    expect(keyboardManager.getSnapshot().buttons.powerslide).toBe(false)
  })

  it('tracks Ctrl and Alt independently without leaving a bound key stuck', () => {
    key('keydown', 'Control', 'ControlLeft')
    key('keydown', 'Backspace', 'Backspace')
    expect(keyboardManager.getSnapshot().buttons.reset).toBe(true)
    key('keyup', 'Control', 'ControlLeft')
    key('keyup', 'Backspace', 'Backspace')
    expect(keyboardManager.getSnapshot().buttons.reset).toBe(false)
    key('keydown', 'Alt', 'AltLeft')
    key('keydown', 's', 'KeyS')
    expect(keyboardManager.getSnapshot().buttons.reverse).toBe(true)
    key('keyup', 'Alt', 'AltLeft')
    key('keyup', 's', 'KeyS')
    expect(keyboardManager.getSnapshot().buttons.reverse).toBe(false)
  })

  it('keeps the original key identity through repeated keydown events', () => {
    key('keydown', 'Shift', 'ShiftLeft')
    key('keydown', 'W', 'KeyW')
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'W', code: 'KeyW', repeat: true }))
    key('keyup', 'Shift', 'ShiftLeft')
    key('keyup', 'w', 'KeyW')
    expect(keyboardManager.getSnapshot().buttons.accelerate).toBe(false)
  })

  it('allows arrows as secondary directions without stealing an explicitly assigned arrow', () => {
    key('keydown', 'ArrowUp', 'ArrowUp')
    expect(keyboardManager.getSnapshot().stick.y).toBe(1)
    key('keyup', 'ArrowUp', 'ArrowUp')
    keyboardManager.configure({
      ...DEFAULT_BINDINGS,
      keyboardButtons: { ...DEFAULT_BINDINGS.keyboardButtons, jump: 'Code:ArrowUp' },
    })
    key('keydown', 'ArrowUp', 'ArrowUp')
    expect(keyboardManager.getSnapshot().buttons.jump).toBe(true)
    expect(keyboardManager.getSnapshot().stick.y).toBe(0)
  })

  it('does not confuse directional air roll right with reset', () => {
    key('keydown', 'r', 'KeyR')
    expect(keyboardManager.getSnapshot().buttons.rollRight).toBe(true)
    expect(keyboardManager.getSnapshot().buttons.reset).toBe(false)
    key('keydown', 'Backspace', 'Backspace')
    expect(keyboardManager.getSnapshot().buttons.reset).toBe(true)
  })

  it('tracks W acceleration and pitch with S reverse and pitch down', () => {
    key('keydown', 'w', 'KeyW')
    expect(keyboardManager.getSnapshot().buttons.accelerate).toBe(true)
    expect(keyboardManager.getSnapshot().stick.y).toBe(1)
    key('keyup', 'w', 'KeyW')
    key('keydown', 's', 'KeyS')
    expect(keyboardManager.getSnapshot().buttons.reverse).toBe(true)
    expect(keyboardManager.getSnapshot().stick.y).toBe(-1)
  })

  it('holds jump and boost simultaneously and releases each separately', () => {
    mouse('mousedown', 2)
    mouse('mousedown', 0)
    expect(keyboardManager.getSnapshot().buttons.jump).toBe(true)
    expect(keyboardManager.getSnapshot().buttons.boost).toBe(true)
    mouse('mouseup', 2)
    expect(keyboardManager.getSnapshot().buttons.jump).toBe(false)
    expect(keyboardManager.getSnapshot().buttons.boost).toBe(true)
    mouse('mouseup', 0)
    expect(keyboardManager.getSnapshot().buttons.boost).toBe(false)
  })

  it('supports both side buttons and configurable direction keys', () => {
    keyboardManager.configure({
      ...DEFAULT_BINDINGS,
      keyboardButtons: {
        ...DEFAULT_BINDINGS.keyboardButtons,
        jump: 'Mouse3',
        boost: 'Mouse4',
        steerLeft: 'Code:KeyJ',
      },
    })
    mouse('mousedown', 3)
    mouse('mousedown', 4)
    key('keydown', 'j', 'KeyJ')
    expect(keyboardManager.getSnapshot().buttons.jump).toBe(true)
    expect(keyboardManager.getSnapshot().buttons.boost).toBe(true)
    expect(keyboardManager.getSnapshot().stick.x).toBe(-1)
    mouse('mouseup', 3)
    expect(keyboardManager.getSnapshot().buttons.jump).toBe(false)
  })

  it('does not activate gameplay mouse bindings on menus', () => {
    surface.removeAttribute('data-gameplay-input')
    mouse('mousedown', 0)
    expect(keyboardManager.getSnapshot().buttons.boost).toBe(false)
  })

  it('clears held keys and mouse buttons on blur', () => {
    key('keydown', 'w', 'KeyW')
    mouse('mousedown', 0)
    window.dispatchEvent(new Event('blur'))
    expect(keyboardManager.getSnapshot().buttons.accelerate).toBe(false)
    expect(keyboardManager.getSnapshot().buttons.boost).toBe(false)
  })

  it('keeps keyboard state during an ordinary mouse unlock', () => {
    key('keydown', 'w', 'KeyW')
    mouse('mousedown', 0)
    keyboardManager.clearMouse()
    expect(keyboardManager.getSnapshot().buttons.accelerate).toBe(true)
    expect(keyboardManager.getSnapshot().buttons.boost).toBe(false)
  })

  it('combines keyboard/mouse with an analog controller without changing the idle controller', () => {
    const idle = keyboardManager.getSnapshot()
    const gamepad: GamepadSnapshot = {
      ...idle,
      connected: true,
      id: 'Virtual Xbox',
      rawStick: { x: 0.5, y: 0 },
      stick: { x: 0.5, y: 0 },
      analogThrottle: { accelerate: 0.4, reverse: 0 },
      buttons: { ...idle.buttons, jump: true },
    }
    expect(combineInput(gamepad, idle)).toBe(gamepad)
    key('keydown', 'w', 'KeyW')
    mouse('mousedown', 0)
    const combined = combineInput(gamepad, keyboardManager.getSnapshot())
    expect(combined.buttons.jump).toBe(true)
    expect(combined.buttons.boost).toBe(true)
    expect(combined.analogThrottle?.accelerate).toBe(1)
    expect(combined.stick.x).toBeGreaterThan(0)
    expect(combined.stick.y).toBeGreaterThan(0)
  })
})
