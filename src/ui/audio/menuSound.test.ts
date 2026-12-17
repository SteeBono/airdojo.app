import { beforeEach, describe, expect, it, vi } from 'vitest'
import { peekVehicleAudioContext } from '@/audio/VehicleAudioContext'
import { useSettingsStore } from '@/state/settingsStore'
import { playMenuSound } from './menuSound'

vi.mock('@/audio/VehicleAudioContext', () => ({ peekVehicleAudioContext: vi.fn() }))

function mockContext() {
  const oscillator = {
    frequency: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
    connect: vi.fn(),
    disconnect: vi.fn(),
    start: vi.fn(),
    stop: vi.fn(),
    onended: null as (() => void) | null,
  }
  const gain = {
    gain: { setValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() },
    connect: vi.fn(),
    disconnect: vi.fn(),
  }
  const context = {
    state: 'running',
    currentTime: 1,
    createOscillator: vi.fn(() => oscillator),
    createGain: vi.fn(() => gain),
    destination: {},
  }
  vi.mocked(peekVehicleAudioContext).mockReturnValue(context as unknown as AudioContext)
  return { context, oscillator, gain }
}

describe('menu audio', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useSettingsStore.getState().resetAudioSettings()
  })
  it('does not open a playback context during startup', () => {
    vi.mocked(peekVehicleAudioContext).mockReturnValue(undefined)
    expect(() => playMenuSound('navigate')).not.toThrow()
  })
  it('uses the shared context, stops the tone and disconnects the nodes', () => {
    const { oscillator, gain } = mockContext()
    playMenuSound('confirm')
    expect(oscillator.start).toHaveBeenCalledOnce()
    expect(oscillator.stop).toHaveBeenCalledOnce()
    oscillator.onended?.()
    expect(oscillator.disconnect).toHaveBeenCalledOnce()
    expect(gain.disconnect).toHaveBeenCalledOnce()
  })
  it('respects both master and menu volume', () => {
    const { context } = mockContext()
    useSettingsStore.getState().setAudioSetting('menuVolume', 0)
    playMenuSound('navigate')
    useSettingsStore.getState().setAudioSetting('menuVolume', 1)
    useSettingsStore.getState().setAudioSetting('masterVolume', 0)
    playMenuSound('confirm')
    expect(context.createOscillator).not.toHaveBeenCalled()
  })
  it('does not enqueue navigation sounds in a suspended context', () => {
    const { context } = mockContext()
    context.state = 'suspended'
    playMenuSound('navigate')
    expect(context.createOscillator).not.toHaveBeenCalled()
  })
})
