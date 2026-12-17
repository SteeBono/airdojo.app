import { useSyncExternalStore } from 'react'

function subscribe(listener: () => void) {
  document.addEventListener('fullscreenchange', listener)
  return () => document.removeEventListener('fullscreenchange', listener)
}

export function useFullscreen() {
  return useSyncExternalStore(
    subscribe,
    () => Boolean(document.fullscreenElement),
    () => false,
  )
}

export async function setFullscreen(active: boolean): Promise<void> {
  if (active && !document.fullscreenElement) await document.documentElement.requestFullscreen()
  else if (!active && document.fullscreenElement) await document.exitFullscreen()
}
