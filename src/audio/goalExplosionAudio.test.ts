import { afterEach, describe, expect, it, vi } from 'vitest'
import { playGoalExplosion } from './goalExplosionAudio'
import { peekVehicleAudioContext } from './VehicleAudioContext'
import { useSettingsStore } from '@/state/settingsStore'

vi.mock('./VehicleAudioContext', () => ({ peekVehicleAudioContext: vi.fn() }))

describe('goal explosion audio', () => {
  const initial = useSettingsStore.getState().audioSettings
  afterEach(() => {
    vi.resetAllMocks()
    useSettingsStore.setState({ audioSettings: initial })
  })
  it('stays silent for a blocked context or muted movement effects', () => {
    expect(playGoalExplosion()).toBeUndefined()
    vi.mocked(peekVehicleAudioContext).mockReturnValue({ state: 'suspended' } as AudioContext)
    expect(playGoalExplosion()).toBeUndefined()
    vi.mocked(peekVehicleAudioContext).mockReturnValue({ state: 'running' } as AudioContext)
    useSettingsStore.getState().setAudioSetting('movementVolume', 0)
    expect(playGoalExplosion()).toBeUndefined()
  })
  it('reuses the sound and releases every voice once, including on skip', () => {
    const gain = { gain: { value: 0 }, connect: vi.fn(), disconnect: vi.fn() }
    const source = {
      connect: () => gain,
      start: vi.fn(),
      stop: vi.fn(),
      disconnect: vi.fn(),
      onended: null as null | (() => void),
    }
    const samples = new Float32Array(40800)
    const ctx = {
      state: 'running',
      sampleRate: 48000,
      createGain: () => gain,
      createBuffer: vi.fn(() => ({ getChannelData: () => samples })),
      createBufferSource: () => source,
    }
    vi.mocked(peekVehicleAudioContext).mockReturnValue(ctx as unknown as AudioContext)
    useSettingsStore.getState().setAudioSetting('masterVolume', 0.5)
    useSettingsStore.getState().setAudioSetting('movementVolume', 0.2)
    const stop = playGoalExplosion()
    expect(gain.gain.value).toBeCloseTo(0.055)
    expect(samples.some((v) => Math.abs(v) > 0.15)).toBe(true)
    expect(samples.every(Number.isFinite)).toBe(true)
    stop?.()
    stop?.()
    expect(source.stop).toHaveBeenCalledTimes(1)
    const second = playGoalExplosion()
    source.onended?.()
    second?.()
    expect(ctx.createBuffer).toHaveBeenCalledTimes(1)
    expect(source.start).toHaveBeenCalledTimes(2)
    expect(source.disconnect).toHaveBeenCalledTimes(2)
    expect(gain.disconnect).toHaveBeenCalledTimes(2)
  })
})
