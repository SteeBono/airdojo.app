import type { GamepadSnapshot } from './gamepad'
import type { LogicalButtonAction } from './bindings'

/** Steam Input may emit mouse/keyboard and gamepad events at the same time. */
export function combineInput(gamepad: GamepadSnapshot, keyboard: GamepadSnapshot): GamepadSnapshot {
  if (!gamepad.connected) return keyboard
  const keyboardSteering = keyboard.stick.x !== 0 || keyboard.stick.y !== 0
  const keyboardButtons = Object.values(keyboard.buttons).some(Boolean)
  if (!keyboardSteering && !keyboardButtons) return gamepad

  const buttons = { ...gamepad.buttons }
  for (const action of Object.keys(buttons) as LogicalButtonAction[]) {
    buttons[action] ||= keyboard.buttons[action]
  }
  const mixedX = keyboard.stick.x || gamepad.stick.x
  const mixedY = keyboard.stick.y || gamepad.stick.y
  const length = Math.max(1, Math.hypot(mixedX, mixedY))
  return {
    ...gamepad,
    buttons,
    stick: keyboardSteering ? { x: mixedX / length, y: mixedY / length } : gamepad.stick,
    rawStick: keyboardSteering ? undefined : gamepad.rawStick,
    analogThrottle: gamepad.analogThrottle
      ? {
          accelerate: Math.max(
            gamepad.analogThrottle.accelerate,
            Number(keyboard.buttons.accelerate),
          ),
          reverse: Math.max(gamepad.analogThrottle.reverse, Number(keyboard.buttons.reverse)),
        }
      : undefined,
  }
}
