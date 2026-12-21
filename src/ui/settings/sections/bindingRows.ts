import {
  DEFAULT_BINDINGS,
  STANDARD_BUTTON_LABELS,
  type KeyboardAction,
  type LogicalButtonAction,
} from '@/input/bindings'
import { getControllerType } from '@/input/controllerType'

export interface BindingActionRow {
  action: KeyboardAction
  label: string
  description: string
  button?: LogicalButtonAction
  axis?: string
  group: 'Driving & aerial' | 'Session & camera' | 'Free play'
}

export const BINDING_ROWS: readonly BindingActionRow[] = [
  {
    action: 'accelerate',
    button: 'accelerate',
    label: 'Throttle',
    description: 'Accelerate the vehicle forward.',
    group: 'Driving & aerial',
  },
  {
    action: 'reverse',
    button: 'reverse',
    label: 'Brake / reverse',
    description: 'Brake while moving forward, or drive in reverse.',
    group: 'Driving & aerial',
  },
  {
    action: 'steerLeft',
    axis: '←',
    label: 'Steer / yaw left',
    description: 'Turn left on the ground or yaw left in the air.',
    group: 'Driving & aerial',
  },
  {
    action: 'steerRight',
    axis: '→',
    label: 'Steer / yaw right',
    description: 'Turn right on the ground or yaw right in the air.',
    group: 'Driving & aerial',
  },
  {
    action: 'jump',
    button: 'jump',
    label: 'Jump',
    description:
      'Jump, double jump or dodge depending on the current vehicle state and stick input.',
    group: 'Driving & aerial',
  },
  {
    action: 'boost',
    button: 'boost',
    label: 'Boost',
    description: 'Hold to apply boost acceleration while boost is available.',
    group: 'Driving & aerial',
  },
  {
    action: 'powerslide',
    button: 'powerslide',
    label: 'Powerslide',
    description: 'Reduce tire grip to turn more sharply on the ground.',
    group: 'Driving & aerial',
  },
  {
    action: 'freeAirRoll',
    button: 'freeAirRoll',
    label: 'Free air roll',
    description: 'Use the driving stick to roll the vehicle in the air.',
    group: 'Driving & aerial',
  },
  {
    action: 'rollLeft',
    button: 'rollLeft',
    label: 'Air roll left',
    description: 'Roll continuously to the left while held.',
    group: 'Driving & aerial',
  },
  {
    action: 'rollRight',
    button: 'rollRight',
    label: 'Air roll right',
    description: 'Roll continuously to the right while held.',
    group: 'Driving & aerial',
  },
  {
    action: 'pitchUp',
    axis: '↑',
    label: 'Pitch forward',
    description:
      'Pitch the vehicle forward in the air. Keyboard assignment is independent of throttle.',
    group: 'Driving & aerial',
  },
  {
    action: 'pitchDown',
    axis: '↓',
    label: 'Pitch backward',
    description:
      'Pitch the vehicle backward in the air. Keyboard assignment is independent of reverse.',
    group: 'Driving & aerial',
  },
  {
    action: 'reset',
    button: 'reset',
    label: 'Restart / reset',
    description: 'Restart the current training exercise.',
    group: 'Session & camera',
  },
  {
    action: 'respawn',
    button: 'respawn',
    label: 'Manual respawn',
    description: 'Respawn without a full restart where supported.',
    group: 'Session & camera',
  },
  {
    action: 'rearView',
    button: 'rearView',
    label: 'Rear view',
    description: 'Look behind the vehicle while held.',
    group: 'Session & camera',
  },
  {
    action: 'ballCam',
    button: 'ballCam',
    label: 'Ball camera',
    description: 'Toggle ball camera in ball training modes.',
    group: 'Session & camera',
  },
  {
    action: 'ballOnRoof',
    button: 'ballOnRoof',
    label: 'Ball on roof',
    description: 'Place the ball on the car in Free Play.',
    group: 'Free play',
  },
  {
    action: 'ballInFront',
    button: 'ballInFront',
    label: 'Ball in front',
    description: 'Place the ball in front of the car in Free Play.',
    group: 'Free play',
  },
  {
    action: 'ballPass',
    button: 'ballPass',
    label: 'Pass ball',
    description: 'Pass the ball toward the car in Free Play.',
    group: 'Free play',
  },
  {
    action: 'trainingAssists',
    button: 'trainingAssists',
    label: 'Toggle training assists',
    description: 'Show or hide your selected Free Play predictions.',
    group: 'Free play',
  },
  {
    action: 'ballLaunch',
    button: 'ballLaunch',
    label: 'Launch ball',
    description: 'Launch the ball in Free Play.',
    group: 'Free play',
  },
]

export function gamepadBindingLabel(index: number, id: string | null): string {
  const type = getControllerType(id)
  const labels =
    type === 'playstation'
      ? ['✕', '○', '□', '△', 'L1', 'R1', 'L2', 'R2', 'Share', 'Options', 'L3', 'R3']
      : type === 'xbox'
        ? ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'LS Click', 'RS Click']
        : type === 'nintendo'
          ? ['B', 'A', 'Y', 'X', 'L', 'R', 'ZL', 'ZR', '−', '+', 'LS Click', 'RS Click']
          : []
  return labels[index] ?? STANDARD_BUTTON_LABELS[index] ?? `Button ${index}`
}

export function defaultGamepadLabel(row: BindingActionRow, id: string | null): string {
  return row.button
    ? gamepadBindingLabel(DEFAULT_BINDINGS.buttons[row.button], id)
    : `Left stick ${row.axis}`
}
