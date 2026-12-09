import { resumeVehicleAudio } from './VehicleAudioContext'

type Listener = () => void
const listeners = new Set<Listener>()

/**
 * Single entry point for "the user just did something that may satisfy the
 * browser's user-activation requirement for audio playback." Call this from
 * every activation source directly (trusted DOM events, gamepad button
 * presses) instead of letting each gameplay mode or audio consumer manage
 * its own unlock listeners. Chromium grants transient activation on a
 * physical gamepad button press (same primitive as mouse/keyboard), so a
 * synchronous call from gamepad input here can unlock audio there; other
 * engines that don't support that will simply no-op until a real trusted
 * pointer/keyboard event arrives, which the AudioUnlock listeners still
 * cover.
 */
export function activateAudio(): void {
  resumeVehicleAudio()
  listeners.forEach((listener) => listener())
}

/** Notified every time `activateAudio()` runs — e.g. to unlock an `<audio>`-backed player. */
export function onAudioActivate(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}
