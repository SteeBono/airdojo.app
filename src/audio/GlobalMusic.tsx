import { useEffect, useRef, useState } from 'react'
import { useSettingsStore } from '@/state/settingsStore'
import { onAudioActivate } from './AudioActivation'
import { MusicManager } from './MusicManager'
import { MUSIC_PLAYLIST, type MusicTrack } from './MusicPlaylist'
import { NowPlayingToast } from './NowPlayingToast'

/** Mount once above the route outlet, never inside a Canvas or a practice page. */
export function GlobalMusic() {
  const [notice, setNotice] = useState<{ track: MusicTrack; sequence: number } | null>(null)
  const sequence = useRef(0)

  useEffect(() => {
    const manager = new MusicManager(MUSIC_PLAYLIST, (track) => {
      setNotice({ track, sequence: ++sequence.current })
    })
    const sync = () => {
      const audio = useSettingsStore.getState().audioSettings
      if (!audio.musicEnabled || audio.masterVolume * audio.musicVolume <= 0) setNotice(null)
      manager.configure({
        volume: audio.masterVolume * audio.musicVolume,
        enabled: audio.musicEnabled,
        shuffle: audio.shuffleMusic,
      })
    }
    const unlock = () => manager.unlock()
    const visibility = () => {
      manager.setHidden(document.hidden)
      if (document.hidden) setNotice(null)
    }
    sync()
    visibility()
    const unsubscribe = useSettingsStore.subscribe((state, previous) => {
      if (state.audioSettings !== previous.audioSettings) sync()
    })
    const unsubscribeActivate = onAudioActivate(unlock)
    document.addEventListener('visibilitychange', visibility)
    return () => {
      unsubscribe()
      unsubscribeActivate()
      document.removeEventListener('visibilitychange', visibility)
      manager.dispose()
    }
  }, [])
  return notice ? (
    <NowPlayingToast key={notice.sequence} track={notice.track} onDismiss={() => setNotice(null)} />
  ) : null
}
