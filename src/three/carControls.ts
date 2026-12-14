import type { GamepadSnapshot } from '@/input/gamepad'
import type { CarControlsInput } from '@/physics/engine'
import { applyStickResponse, unitButton, type DeadzoneMode } from '@/input/controlResponse'

export interface CarControlSensitivity {
  /** Multiplier on ground steering stick input. Default 1. */
  steeringSensitivity: number
  /** Multiplier on aerial pitch/yaw/roll stick input. Default 1. */
  aerialSensitivity: number
  analogThrottle?: boolean
  deadzoneMode?: DeadzoneMode
}

export const DEFAULT_CAR_CONTROL_SENSITIVITY: CarControlSensitivity = {
  steeringSensitivity: 1,
  aerialSensitivity: 1,
}

function clampUnit(value: number): number {
  return Math.min(1, Math.max(-1, value))
}

export function snapshotToCarControls(
  snapshot: GamepadSnapshot,
  sensitivity: CarControlSensitivity = DEFAULT_CAR_CONTROL_SENSITIVITY,
  deadzone = 0.15,
): CarControlsInput {
  const analog = sensitivity.analogThrottle !== false ? snapshot.analogThrottle : undefined
  const throttle = analog
    ? unitButton(analog.accelerate) - unitButton(analog.reverse)
    : Number(snapshot.buttons.accelerate) - Number(snapshot.buttons.reverse)
  // Reprocess only physical gamepad input. Keyboard and camera/menu conventions remain unchanged.
  const stick = snapshot.rawStick
    ? applyStickResponse(snapshot.rawStick, deadzone, sensitivity.deadzoneMode ?? 'radial')
    : snapshot.stick
  // Corrected RocketSim roll signs, validated against Rocket League
  // diagonal dodges: ARL = +1, ARR = -1.
  const discreteRoll = (snapshot.buttons.rollLeft ? 1 : 0) - (snapshot.buttons.rollRight ? 1 : 0)
  const freeAirRollHeld = snapshot.buttons.freeAirRoll

  const steer = clampUnit(-stick.x * sensitivity.steeringSensitivity)
  const pitch = clampUnit(-stick.y * sensitivity.aerialSensitivity)
  const yaw = freeAirRollHeld ? 0 : clampUnit(-stick.x * sensitivity.aerialSensitivity)
  const roll = freeAirRollHeld ? clampUnit(-stick.x * sensitivity.aerialSensitivity) : discreteRoll

  return {
    throttle,
    acceleratePressed: snapshot.buttons.accelerate,
    reversePressed: snapshot.buttons.reverse,
    steer,
    pitch,
    yaw,
    roll,
    jump: snapshot.buttons.jump,
    boost: snapshot.buttons.boost,
    handbrake: snapshot.buttons.powerslide,
  }
}
