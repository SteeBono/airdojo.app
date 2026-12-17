import type { GamepadSnapshot } from './gamepad'
import { useUIStore } from '@/state/uiStore'
import { createGameplayInputGate } from './gameplayInputGate'

const gate = createGameplayInputGate()

export function gameplayBlocked(): boolean {
  return (
    useUIStore.getState().isPauseMenuOpen ||
    (typeof document !== 'undefined' &&
      !!document.querySelector(
        'dialog[open], [data-pad-result], [data-gameplay-blocked], [data-pad-capture=true]',
      ))
  )
}

export function requestGameplayRelease() {
  gate.requestRelease()
}

/** Latch survives driver remounts (new maps/exercises) and modal transitions. */
export function filterGameplayInput(snapshot: GamepadSnapshot) {
  return gate.filter(snapshot, gameplayBlocked())
}
