import { useEffect, useSyncExternalStore } from 'react'
import type { GamepadSnapshot } from './gamepad'
import { DEFAULT_BINDINGS, type Bindings, type LogicalButtonAction } from './bindings'

const DIRECTION_KEYS: Record<string, 'up' | 'down' | 'left' | 'right'> = {
  ArrowUp: 'up',
  w: 'up',
  W: 'up',
  ArrowDown: 'down',
  s: 'down',
  S: 'down',
  ArrowLeft: 'left',
  a: 'left',
  A: 'left',
  ArrowRight: 'right',
  d: 'right',
  D: 'right',
}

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
  },
  rawButtonsPressed: [],
}

/**
 * Single-character keys match case-insensitively (so a rebinding captured as
 * 'q' still matches if caps lock/shift happens to produce 'Q'); special keys
 * ('Shift', ' ', 'ArrowUp', ...) match exactly.
 */
function keyMatches(pressedKey: string, boundKey: string): boolean {
  if (boundKey.length === 1 && pressedKey.length === 1) {
    return pressedKey.toLowerCase() === boundKey.toLowerCase()
  }
  return pressedKey === boundKey
}

class KeyboardManager {
  // Keyed by `event.code` (physical key, stable across modifier changes) so
  // that a key held down while Shift toggles doesn't desync from its own
  // release. `event.key` is only used for the *value* (what to match against
  // bindings), not as the held-state identity — see onKeyUp.
  private pressed = new Map<string, string>()
  private snapshot: GamepadSnapshot = EMPTY_SNAPSHOT
  private listeners = new Set<() => void>()
  private activeCount = 0
  private keyboardButtons: Record<LogicalButtonAction, string> = DEFAULT_BINDINGS.keyboardButtons

  configure(bindings: Bindings): void {
    // Defensive merge: settings persisted before `keyboardButtons` existed
    // won't have it in localStorage — fall back to defaults per action.
    this.keyboardButtons = { ...DEFAULT_BINDINGS.keyboardButtons, ...bindings.keyboardButtons }
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    this.pressed.set(e.code, e.key)
    this.recompute()
  }

  private onBlur = (): void => {
    this.pressed.clear()
    this.recompute()
  }

  private onKeyUp = (e: KeyboardEvent): void => {
    // Bug fix: a held letter key's `e.key` casing follows Shift's state *at
    // the moment of each event*, not the state when the key went down (e.g.
    // keydown while Shift is held reports 'V', but if Shift is released
    // first, the matching keyup reports 'v'). Removing by `e.key` could miss
    // the entry entirely, leaving the key stuck "held" until blur. `e.code`
    // ('KeyV') is unaffected by modifiers, so it always matches its own
    // keydown's map entry.
    this.pressed.delete(e.code)
    this.recompute()
  }

  private recompute(): void {
    const pressedKeys = [...this.pressed.values()]
    const up = pressedKeys.some((k) => DIRECTION_KEYS[k] === 'up')
    const down = pressedKeys.some((k) => DIRECTION_KEYS[k] === 'down')
    const left = pressedKeys.some((k) => DIRECTION_KEYS[k] === 'left')
    const right = pressedKeys.some((k) => DIRECTION_KEYS[k] === 'right')

    const rawX = (right ? 1 : 0) - (left ? 1 : 0)
    const rawY = (up ? 1 : 0) - (down ? 1 : 0)
    const length = Math.hypot(rawX, rawY) || 1

    const buttons = Object.fromEntries(
      (Object.entries(this.keyboardButtons) as [LogicalButtonAction, string][]).map(
        ([action, boundKey]) => [action, pressedKeys.some((k) => keyMatches(k, boundKey))],
      ),
    ) as Record<LogicalButtonAction, boolean>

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
      window.addEventListener('blur', this.onBlur)
    }
  }

  stop = (): void => {
    this.activeCount = Math.max(0, this.activeCount - 1)
    if (this.activeCount === 0 && typeof window !== 'undefined') {
      window.removeEventListener('keydown', this.onKeyDown)
      window.removeEventListener('keyup', this.onKeyUp)
      window.removeEventListener('blur', this.onBlur)
      this.onBlur()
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
