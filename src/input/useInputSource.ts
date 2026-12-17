import { combineInput } from '@/input/combinedInput'
import type { GamepadSnapshot } from './gamepad'
import { useGamepad } from './gamepad'
import { useKeyboardFallback } from './keyboardFallback'
import type { Bindings } from './bindings'
import { DEFAULT_BINDINGS } from './bindings'
import { DEFAULT_DEADZONE } from '@/constants/inputDefaults'

export function useInputSource(
  bindings: Bindings = DEFAULT_BINDINGS,
  deadzone: number = DEFAULT_DEADZONE,
): GamepadSnapshot {
  const gamepad = useGamepad(bindings, deadzone)
  const keyboard = useKeyboardFallback(bindings)
  return combineInput(gamepad, keyboard)
}
