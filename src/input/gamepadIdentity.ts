import { useSyncExternalStore } from 'react'
import { gamepadManager } from './gamepad'
import { getControllerType } from './controllerType'

const read = () => {
  const pad = gamepadManager.getSnapshot()
  return pad.connected ? pad.id || 'generic' : null
}

/** Only re-render on connection/disconnection or a device identity change. */
export function useControllerId() {
  return useSyncExternalStore(gamepadManager.subscribe, read, () => null)
}

export function controllerShoulders(id: string | null): [string, string] {
  const type = getControllerType(id)
  return type === 'xbox' ? ['LB', 'RB'] : type === 'nintendo' ? ['L', 'R'] : ['L1', 'R1']
}

export function controllerOptions(id: string | null) {
  const type = getControllerType(id)
  return type === 'playstation'
    ? 'Options'
    : type === 'xbox'
      ? 'Menu'
      : type === 'nintendo'
        ? '+'
        : 'Start'
}

/** Standard Gamepad API button index 0 — the bottom face button, whatever
 * each manufacturer labels it (Nintendo physically swaps A/B vs. Xbox). */
export function controllerConfirm(id: string | null) {
  const type = getControllerType(id)
  return type === 'playstation' ? '✕' : type === 'nintendo' ? 'B' : 'A'
}
