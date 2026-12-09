import type { GamepadSnapshot } from '@/input/gamepad'
import type { CarControlsInput } from '@/physics/engine'

export interface CarControlSensitivity {
  /** Multiplier on ground steering stick input. Default 1. */
  steeringSensitivity: number
  /** Multiplier on aerial pitch/yaw/roll stick input. Default 1. */
  aerialSensitivity: number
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
): CarControlsInput {
  const throttle = (snapshot.buttons.accelerate ? 1 : 0) - (snapshot.buttons.reverse ? 1 : 0)
  // Corrected RocketSim roll signs, validated against Rocket League
  // diagonal dodges: ARL = +1, ARR = -1.
  const discreteRoll = (snapshot.buttons.rollLeft ? 1 : 0) - (snapshot.buttons.rollRight ? 1 : 0)
  const freeAirRollHeld = snapshot.buttons.freeAirRoll

  const steer = clampUnit(-snapshot.stick.x * sensitivity.steeringSensitivity)
  const pitch = clampUnit(-snapshot.stick.y * sensitivity.aerialSensitivity)
  const yaw = freeAirRollHeld ? 0 : clampUnit(-snapshot.stick.x * sensitivity.aerialSensitivity)
  const roll = freeAirRollHeld
    ? clampUnit(-snapshot.stick.x * sensitivity.aerialSensitivity)
    : discreteRoll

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
