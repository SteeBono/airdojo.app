import type { GamepadSnapshot } from './gamepad'
import { useGamepad } from './gamepad'
import { useKeyboardFallback } from './keyboardFallback'
import type { Bindings } from './bindings'
import { DEFAULT_BINDINGS } from './bindings'
import { DEFAULT_DEADZONE } from '@/engine/conventions'

export function useInputSource(
  bindings: Bindings = DEFAULT_BINDINGS,
  deadzone: number = DEFAULT_DEADZONE,
): GamepadSnapshot {
  const gamepad = useGamepad(bindings, deadzone)
  const keyboard = useKeyboardFallback(bindings)
  return gamepad.connected ? gamepad : keyboard
}
