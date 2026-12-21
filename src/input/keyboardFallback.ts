import { useEffect, useSyncExternalStore } from 'react'
import type { GamepadSnapshot } from './gamepad'
import {
  DEFAULT_BINDINGS,
  type Bindings,
  type KeyboardAction,
  type LogicalButtonAction,
} from './bindings'
import { bindingMatches, mouseBinding } from './keyboardBinding'

const EMPTY_SNAPSHOT: GamepadSnapshot = {
  connected: false,
  id: null,
  stick: { x: 0, y: 0 },
  cameraStick: { x: 0, y: 0 },
  buttons: {
    rollLeft: false,
    rollRight: false,
    powerslide: false,
    freeAirRoll: false,
    accelerate: false,
    boost: false,
    reverse: false,
    jump: false,
    reset: false,
    respawn: false,
    rearView: false,
    ballCam: false,
    ballOnRoof: false,
    ballInFront: false,
    ballPass: false,
    ballLaunch: false,
    trainingAssists: false,
  },
  rawButtonsPressed: [],
}

/** A single held-state tracker for physical keyboard keys and mouse buttons. */
class KeyboardManager {
  private pressed = new Map<string, { key: string; code: string }>()
  private snapshot: GamepadSnapshot = EMPTY_SNAPSHOT
  private listeners = new Set<() => void>()
  private activeCount = 0
  private keyboardButtons: Record<KeyboardAction, string> = DEFAULT_BINDINGS.keyboardButtons

  configure(bindings: Bindings): void {
    this.keyboardButtons = { ...DEFAULT_BINDINGS.keyboardButtons, ...bindings.keyboardButtons }
    this.recompute()
  }

  isBoundKey(event: KeyboardEvent): boolean {
    return (
      Object.values(this.keyboardButtons).some((binding) =>
        bindingMatches(binding, event.key, event.code),
      ) || event.key.startsWith('Arrow')
    )
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (event.key === 'Escape' || event.isComposing) return
    if (
      event.target instanceof Element &&
      event.target.closest('input, textarea, select, [contenteditable=true]')
    )
      return
    // Store the first event's key, not the repeat's possibly changed modifier state.
    const identity = event.code || event.key
    if (event.repeat && !this.pressed.has(identity)) return
    if (!this.pressed.has(identity)) {
      this.pressed.set(identity, { key: event.key, code: event.code })
      this.recompute()
    }
  }

  private onKeyUp = (event: KeyboardEvent): void => {
    this.pressed.delete(event.code || event.key)
    this.recompute()
  }

  private onMouseDown = (event: MouseEvent): void => {
    if (!document.querySelector('[data-gameplay-input]')) return
    if (
      event.target instanceof Element &&
      event.target.closest('button, a, input, select, textarea, [role=button]')
    )
      return
    const key = mouseBinding(event.button)
    this.pressed.set(key, { key, code: '' })
    this.recompute()
  }

  private onMouseUp = (event: MouseEvent): void => {
    this.pressed.delete(mouseBinding(event.button))
    this.recompute()
  }

  clearMouse = (): void => {
    for (const identity of this.pressed.keys()) {
      if (/^Mouse\d+$/.test(identity)) this.pressed.delete(identity)
    }
    this.recompute()
  }

  clear = (): void => {
    this.pressed.clear()
    this.recompute()
  }

  private onVisibilityChange = (): void => {
    if (document.hidden) this.clear()
  }

  private recompute(): void {
    const held = [...this.pressed.values()]
    const isPressed = (action: KeyboardAction) =>
      held.some(({ key, code }) => bindingMatches(this.keyboardButtons[action], key, code))
    // Preserve arrow keys as secondary controls only for the unchanged WASD direction bindings.
    const direction = (action: KeyboardAction, defaultKey: string, arrow: string) =>
      isPressed(action) ||
      (this.keyboardButtons[action] === defaultKey &&
        !Object.values(this.keyboardButtons).some((binding) =>
          bindingMatches(binding, arrow, arrow),
        ) &&
        held.some(({ key }) => key === arrow))
    const rawX =
      Number(direction('steerRight', 'd', 'ArrowRight')) -
      Number(direction('steerLeft', 'a', 'ArrowLeft'))
    const rawY =
      Number(direction('pitchUp', 'w', 'ArrowUp')) -
      Number(direction('pitchDown', 's', 'ArrowDown'))
    const length = Math.hypot(rawX, rawY) || 1
    const buttons = Object.fromEntries(
      (Object.keys(EMPTY_SNAPSHOT.buttons) as LogicalButtonAction[]).map((action) => [
        action,
        isPressed(action),
      ]),
    ) as GamepadSnapshot['buttons']

    this.snapshot = {
      connected: this.pressed.size > 0 || this.snapshot.connected,
      id: 'keyboard',
      stick: { x: rawX / length, y: rawY / length },
      cameraStick: { x: 0, y: 0 },
      buttons,
      rawButtonsPressed: [],
    }
    this.listeners.forEach((listener) => listener())
  }

  start = (): void => {
    this.activeCount += 1
    if (this.activeCount === 1 && typeof window !== 'undefined') {
      window.addEventListener('keydown', this.onKeyDown)
      window.addEventListener('keyup', this.onKeyUp)
      // Mouse events (not pointerdown/up) fire for each button in a chord.
      window.addEventListener('mousedown', this.onMouseDown)
      window.addEventListener('mouseup', this.onMouseUp)
      window.addEventListener('blur', this.clear)
      document.addEventListener('visibilitychange', this.onVisibilityChange)
    }
  }

  stop = (): void => {
    this.activeCount = Math.max(0, this.activeCount - 1)
    if (this.activeCount === 0 && typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.onKeyDown)
      window.removeEventListener('keyup', this.onKeyUp)
      window.removeEventListener('mousedown', this.onMouseDown)
      window.removeEventListener('mouseup', this.onMouseUp)
      window.removeEventListener('blur', this.clear)
      document.removeEventListener('visibilitychange', this.onVisibilityChange)
      this.clear()
      this.snapshot = EMPTY_SNAPSHOT
    }
  }

  getSnapshot = (): GamepadSnapshot => this.snapshot
  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
}

export const keyboardManager = new KeyboardManager()

export function useKeyboardFallback(bindings: Bindings = DEFAULT_BINDINGS): GamepadSnapshot {
  useEffect(() => {
    keyboardManager.configure(bindings)
  }, [bindings])

  useEffect(() => {
    keyboardManager.start()
    return keyboardManager.stop
  }, [])

  return useSyncExternalStore(keyboardManager.subscribe, keyboardManager.getSnapshot)
}
