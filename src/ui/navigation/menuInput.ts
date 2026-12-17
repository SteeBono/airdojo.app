import { useSyncExternalStore } from 'react'

export type MenuInput = 'keyboard' | 'mouse' | 'gamepad'
let input: MenuInput = 'keyboard'
const listeners = new Set<() => void>()

export function setMenuInput(next: MenuInput) {
  if (next === input) return
  input = next
  listeners.forEach((listener) => listener())
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getMenuInput(): MenuInput {
  return input
}

export function useMenuInput() {
  return useSyncExternalStore(subscribe, getMenuInput, () => 'keyboard' as MenuInput)
}
