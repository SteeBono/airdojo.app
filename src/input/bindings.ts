/**
 * Logical actions a player can bind to a physical gamepad button or a
 * keyboard key. The pitch/yaw(/roll) analog stick itself is configured
 * separately (see `Bindings.stick`) since it's an axis pair, not a button.
 */
export type LogicalButtonAction =
  | 'rollLeft'
  | 'rollRight'
  | 'powerslide'
  | 'freeAirRoll'
  | 'accelerate'
  | 'boost'
  | 'reverse'
  | 'jump'
  | 'reset'
  | 'respawn'
  | 'rearView'
  | 'ballCam'
  | 'ballOnRoof'
  | 'ballInFront'
  | 'ballPass'
  | 'ballLaunch'
  | 'trainingAssists'

export type DirectionAction = 'pitchUp' | 'pitchDown' | 'steerLeft' | 'steerRight'
export type KeyboardAction = LogicalButtonAction | DirectionAction

export const DEFAULT_DIRECTIONS: Record<DirectionAction, string> = {
  pitchUp: 'w',
  pitchDown: 's',
  steerLeft: 'a',
  steerRight: 'd',
}

export interface Bindings {
  /** Which analog stick (W3C Standard Gamepad axes 0-1 or 2-3) drives pitch/yaw. */
  stick: 'left' | 'right'
  /** Logical action -> physical button index (W3C Standard Gamepad layout). */
  buttons: Record<LogicalButtonAction, number>

  keyboardButtons: Record<KeyboardAction, string>
}

export const DEFAULT_BINDINGS: Bindings = {
  stick: 'left',
  buttons: {
    rollLeft: 4, // LB / L1
    rollRight: 5, // RB / R1
    powerslide: 4, // LB / L1 — real Rocket League default
    freeAirRoll: 4, // LB / L1 — real Rocket League default
    accelerate: 7, // RT / R2 — real Rocket League's default Accelerate
    boost: 1, // B / Circle — real Rocket League's default Boost
    reverse: 6, // LT / L2 — real Rocket League's default Reverse/Brake
    jump: 0, // A / Cross
    reset: 2, // X / Square — full restart
    respawn: 3, // Y / Triangle — manual respawn (keeps progress/timer)
    rearView: 11, // Right stick click
    ballCam: 3, // Y / Triangle (ball modes only; respawn is Rings only)
    ballOnRoof: 12, // D-pad up
    ballInFront: 13, // D-pad down
    ballPass: 14, // D-pad left
    trainingAssists: 10, // Left stick click
    ballLaunch: 15, // D-pad right
  },
  keyboardButtons: {
    ...DEFAULT_DIRECTIONS,
    rollLeft: 'q',
    rollRight: 'r',
    powerslide: 'Shift',
    freeAirRoll: 'Shift',
    accelerate: 'w',
    boost: 'Mouse0',
    reverse: 's',
    jump: 'Mouse2',
    reset: 'Backspace',
    respawn: 'b',
    rearView: 'f',
    ballCam: 't',
    ballOnRoof: '1',
    ballInFront: '2',
    ballPass: '3',
    ballLaunch: '4',
    trainingAssists: 'p',
  },
}

export const STANDARD_BUTTON_LABELS: Record<number, string> = {
  0: 'A / Cross',
  1: 'B / Circle',
  2: 'X / Square',
  3: 'Y / Triangle',
  4: 'LB / L1',
  5: 'RB / R1',
  6: 'LT / L2',
  7: 'RT / R2',
  8: 'Back / Select',
  9: 'Start / Options',
  10: 'LS Click',
  11: 'RS Click',
  12: 'D-pad Up',
  13: 'D-pad Down',
  14: 'D-pad Left',
  15: 'D-pad Right',
}
