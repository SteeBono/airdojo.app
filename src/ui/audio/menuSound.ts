import { peekVehicleAudioContext } from '@/audio/VehicleAudioContext'
import { useSettingsStore } from '@/state/settingsStore'

export type MenuSound = 'navigate' | 'confirm' | 'back'

const TONES: Record<MenuSound, readonly [number, number, number]> = {
  navigate: [420, 560, 0.045],
  confirm: [520, 880, 0.09],
  back: [440, 245, 0.085],
}

/** Short synthesized cues, using the existing unlocked audio context. */
export function playMenuSound(kind: MenuSound) {
  const { masterVolume, menuVolume } = useSettingsStore.getState().audioSettings
  const volume = masterVolume * menuVolume
  if (volume <= 0) return
  const context = peekVehicleAudioContext()
  if (!context) return
  if (context.state === 'running') {
    synthesize(context, kind, volume)
  } else if (
    kind !== 'navigate' &&
    navigator.userActivation?.hasBeenActive &&
    context.state === 'suspended'
  ) {
    // The first click may be the gesture that unlocks playback. Do not queue hover sounds.
    void context
      .resume()
      .then(() => {
        if (context.state !== 'running') return
        const audio = useSettingsStore.getState().audioSettings
        const currentVolume = audio.masterVolume * audio.menuVolume
        if (currentVolume > 0) synthesize(context, kind, currentVolume)
      })
      .catch(() => undefined)
  }
}

function synthesize(context: AudioContext, kind: MenuSound, volume: number) {
  const [start, end, duration] = TONES[kind]
  const now = context.currentTime
  const oscillator = context.createOscillator()
  const gain = context.createGain()
  oscillator.type = 'sine'
  oscillator.frequency.setValueAtTime(start, now)
  oscillator.frequency.exponentialRampToValueAtTime(end, now + duration)
  gain.gain.setValueAtTime(0.0001, now)
  gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, volume * 0.09), now + 0.007)
  gain.gain.exponentialRampToValueAtTime(0.0001, now + duration)
  oscillator.connect(gain)
  gain.connect(context.destination)
  oscillator.onended = () => {
    oscillator.disconnect()
    gain.disconnect()
  }
  oscillator.start(now)
  oscillator.stop(now + duration + 0.005)
}
