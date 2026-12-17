import { useEffect } from 'react'
import { activateAudio } from './AudioActivation'

/** Mount once in the persistent application layout, outside the Canvas. */
export function AudioUnlock() {
  useEffect(() => {
    const events = ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click'] as const
    const unlock = (event: Event) => {
      if (event.isTrusted) activateAudio()
    }
    for (const event of events) window.addEventListener(event, unlock, true)
    // A gesture may already have happened on the initial loading screen.
    if (navigator.userActivation?.hasBeenActive) activateAudio()
    return () => {
      for (const event of events) window.removeEventListener(event, unlock, true)
    }
  }, [])
  return null
}
