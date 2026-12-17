import { combineInput } from '@/input/combinedInput'
import { useEffect, useLayoutEffect, useRef } from 'react'
import type { LogicalButtonAction } from './bindings'
import { gamepadManager } from './gamepad'
import { keyboardManager } from './keyboardFallback'
import { filterGameplayInput } from './gameplayInput'

/** Reset must live with the gameplay, not in a conditionally mounted stats card.
 *
 * `button` defaults to `'reset'` (this hook's original, only use) — Native Course's manual mid-run
 * respawn (`'respawn'`, keeps progress/timer, unlike a full `'reset'`) reuses the same edge-detection
 * plumbing rather than duplicating it, gated externally by the caller (`PracticePage`, which alone
 * knows the active mode) exactly like the existing `'reset'` call site already is. */
export function useGameplayReset(
  enabled: boolean,
  onReset: () => void,
  button: LogicalButtonAction = 'reset',
) {
  const latest = useRef({ enabled, onReset })
  useLayoutEffect(() => {
    latest.current = { enabled, onReset }
  }, [enabled, onReset])
  useEffect(() => {
    const read = () => {
      const pad = gamepadManager.getSnapshot()
      return filterGameplayInput(combineInput(pad, keyboardManager.getSnapshot())).snapshot.buttons[
        button
      ]
    }
    let previous = read()
    const update = () => {
      const pressed = read()
      const edge = pressed && !previous
      previous = pressed
      if (edge && latest.current.enabled) latest.current.onReset()
    }
    const unsubPad = gamepadManager.subscribe(update)
    const unsubKeyboard = keyboardManager.subscribe(update)
    return () => {
      unsubPad()
      unsubKeyboard()
    }
  }, [button])
}
