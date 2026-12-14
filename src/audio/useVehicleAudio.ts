import type { AudioPosition } from './SpatialAudioEmitter'
import { useCallback, useEffect, useLayoutEffect, useRef } from 'react'
import { useSettingsStore } from '@/state/settingsStore'
import { EngineAudioManager } from './EngineAudioManager'
import type { EngineAudioProfile } from './EngineAudioProfiles'
import type { EngineInput } from './VirtualTransmission'

function applyVolumes(manager: EngineAudioManager, sceneVolume: number) {
  const audio = useSettingsStore.getState().audioSettings
  manager.setVolume(sceneVolume * audio.masterVolume * audio.engineVolume)
  manager.setBoostVolume(audio.masterVolume * audio.boostVolume)
  manager.setWindVolume(audio.masterVolume * audio.windVolume)
  manager.setMovementVolume(audio.masterVolume * audio.movementVolume)
}

export function useVehicleAudio(
  profile: EngineAudioProfile,
  volume = 1,
  paused = false,
  muted = false,
  // Fixed for the lifetime of this hook (graph topology is chosen at mount).
  spatial = false,
  focused = true,
) {
  const ref = useRef<EngineAudioManager | null>(null)
  const sceneVolume = useRef(volume)
  useLayoutEffect(() => {
    sceneVolume.current = volume
  }, [volume])

  useEffect(() => {
    const manager = new EngineAudioManager(spatial)
    ref.current = manager
    applyVolumes(manager, sceneVolume.current)
    const unsubscribe = useSettingsStore.subscribe((state, previous) => {
      if (state.audioSettings !== previous.audioSettings) applyVolumes(manager, sceneVolume.current)
    })
    return () => {
      unsubscribe()
      ref.current = null
      void manager.dispose()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- spatial is fixed for the hook's lifetime, not resynced
  }, [])

  useEffect(() => {
    if (ref.current) applyVolumes(ref.current, volume)
  }, [volume])
  useEffect(() => {
    ref.current?.setPaused(paused)
  }, [paused])
  useEffect(() => {
    ref.current?.setMuted(muted)
  }, [muted])

  useEffect(() => {
    ref.current?.setFocused(focused)
  }, [focused])

  const start = useCallback(async () => {
    const manager = ref.current
    if (!manager) return
    applyVolumes(manager, volume)
    manager.setPaused(paused)
    manager.setMuted(muted)
    manager.setFocused(focused)
    await manager.start(profile)
  }, [profile, volume, paused, muted, focused])
  const update = useCallback((input: EngineInput, dt: number) => ref.current?.update(input, dt), [])
  const reset = useCallback(() => ref.current?.reset(), [])
  const updateSpatialPosition = useCallback(
    (position: AudioPosition, snap = false) => ref.current?.updateSpatialPosition(position, snap),
    [],
  )
  const invalidateSpatialPosition = useCallback(() => ref.current?.invalidateSpatialPosition(), [])
  return {
    start,
    update,
    reset,
    updateSpatialPosition,
    invalidateSpatialPosition,
  }
}
